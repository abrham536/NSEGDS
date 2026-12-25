import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import api from '../api/client';
import { extractApiErrorMessage } from '../utils/formValidators';
import {
  Send,
  Printer,
  CheckCircle,
  AlertTriangle,
  UserCheck,
  Search,
  ShieldCheck,
  RotateCcw,
  X,
  CreditCard
} from 'lucide-react';
import { formatEthiopianDate } from '../utils/ethiopianDate';
import { SamplePaymentModal, PaymentMethodBadge } from '../components/SamplePaymentModal';

export const DistributionPage = () => {
  const { user, hasRole } = useAuth();
  const { i18n } = useTranslation();
  const currentLang = i18n.language || 'en';
  const userLocationId = user?.location?._id || user?.locationId?._id || user?.locationId || '';
  const userLocationType = user?.location?.type || user?.locationId?.type || '';

  const isKebeleDistributer = hasRole('distributer') && userLocationType === 'kebele';
  const isKebeleOfficer = hasRole('kebele_officer');

  const [activeTab, setActiveTab] = useState(isKebeleDistributer ? 'new' : 'history'); // 'new' | 'history' | 'verify'
  const [beneficiaries, setBeneficiaries] = useState([]);
  const [distributions, setDistributions] = useState([]);
  const [zoneQuotaRules, setZoneQuotaRules] = useState([]);
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState('');
  const [quotaInfo, setQuotaInfo] = useState(null);
  const [distQuantities, setDistQuantities] = useState({});

  // BR-20 Proxy Collector state
  const [collectorType, setCollectorType] = useState('HEAD'); // 'HEAD' | 'PROXY'
  const [collectorName, setCollectorName] = useState('');
  const [collectorId, setCollectorId] = useState('');

  // Sample Electronic Payment Gateway state
  const [sampleProviders, setSampleProviders] = useState([
    { code: 'TELEBIRR_SAMPLE', name: 'Telebirr (Sample Gateway)', accountLabel: 'Telebirr Mobile Number (09... / 07...)' },
    { code: 'CBE_BIRR_SAMPLE', name: 'CBE Birr (Sample Gateway)', accountLabel: 'CBE Birr Phone / Account' },
    { code: 'CHAPA_SAMPLE', name: 'Chapa Checkout (Sample Gateway)', accountLabel: 'Payer Phone / Wallet ID' }
  ]);
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [payerAccount, setPayerAccount] = useState('');
  const [pendingPaymentTx, setPendingPaymentTx] = useState(null);
  const [authorizedPayment, setAuthorizedPayment] = useState(null);
  const [initiatingPayment, setInitiatingPayment] = useState(false);

  // BR-21 Reversal modals
  const [showReversalReqModal, setShowReversalReqModal] = useState(false);
  const [showReversalDecideModal, setShowReversalDecideModal] = useState(false);
  const [selectedDistForReversal, setSelectedDistForReversal] = useState(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalDecision, setReversalDecision] = useState('approve');
  const [reversalDecisionNote, setReversalDecisionNote] = useState('');

  // Receipt verification
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);
  const [verifying, setVerifying] = useState(false);

  const [currentReceipt, setCurrentReceipt] = useState(null);
  const [householdSearch, setHouseholdSearch] = useState('');
  const [gotFilter, setGotFilter] = useState('');
  const [allocationPlan, setAllocationPlan] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const assignedGots = Array.isArray(user?.assignedGots) ? user.assignedGots.filter(Boolean) : [];

  const fetchInitialData = async () => {
    try {
      const [benRes, distRes, planRes, qrRes, gwRes] = await Promise.all([
        api.get('/beneficiaries?status=verified'),
        api.get('/distributions'),
        api.get('/supply-orders/allocation-plan').catch(() => ({ data: { success: false } })),
        api.get('/quota-rules').catch(() => ({ data: { success: false } })),
        api.get('/payment-gateway/providers').catch(() => ({ data: { success: false } }))
      ]);
      if (benRes.data.success) setBeneficiaries(benRes.data.data || []);
      if (distRes.data.success) setDistributions(distRes.data.data || []);
      if (planRes.data.success) setAllocationPlan(planRes.data.data);
      if (qrRes.data.success) setZoneQuotaRules((qrRes.data.data || []).filter(r => r.active !== false));
      if (gwRes.data.success && Array.isArray(gwRes.data.data?.providers)) {
        setSampleProviders(gwRes.data.data.providers);
      }
    } catch {
      setErrorMsg('Failed to initialize distribution module');
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  const handleSelectBeneficiary = async (benId) => {
    setSelectedBeneficiaryId(benId);
    setDistQuantities({});
    setQuotaInfo(null);
    setCollectorType('HEAD');
    setCollectorName('');
    setCollectorId('');
    setPaymentMethod('CASH');
    setPayerAccount('');
    setPendingPaymentTx(null);
    setAuthorizedPayment(null);
    setErrorMsg('');

    if (!benId) return;

    try {
      setLoading(true);
      const res = await api.get(`/quota-rules/beneficiary/${benId}`);
      if (res.data.success) {
        setQuotaInfo(res.data.data);
        const initial = {};
        res.data.data.quotas.forEach(q => {
          initial[q.goods._id] = q.remaining > 0 ? q.remaining : 0;
        });
        setDistQuantities(initial);
        setPayerAccount(res.data.data.beneficiary?.phone || '');
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to calculate quota status'));
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteDistribution = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!selectedBeneficiaryId || !quotaInfo) {
      setErrorMsg('Please select a verified household');
      return;
    }

    const itemsToDistribute = [];
    for (const q of quotaInfo.quotas) {
      const qty = Number(distQuantities[q.goods._id] || 0);
      if (qty > 0) {
        itemsToDistribute.push({ goodsId: q.goods._id, quantity: qty });
      }
    }

    if (itemsToDistribute.length === 0) {
      setErrorMsg('Enter a positive quantity for at least one commodity');
      return;
    }

    if (collectorType === 'PROXY' && (!collectorName.trim() || !collectorId.trim())) {
      setErrorMsg('Proxy collector name and ID number are required (BR-20)');
      return;
    }

    const totalPayable = quotaInfo.quotas.reduce(
      (sum, q) => sum + Number(distQuantities[q.goods._id] || 0) * Number(q.goods.priceCeiling || 0),
      0
    );

    if (paymentMethod !== 'CASH' && totalPayable > 0) {
      if (!authorizedPayment || authorizedPayment.provider !== paymentMethod) {
        setErrorMsg('Please complete and authorize the sample electronic payment before issuing the receipt.');
        return;
      }
    }

    try {
      setLoading(true);
      const res = await api.post('/distributions', {
        beneficiaryId: selectedBeneficiaryId,
        kebeleId: userLocationId || quotaInfo.beneficiary.kebeleId,
        items: itemsToDistribute,
        collectedBy: collectorType === 'PROXY'
          ? { collectorType: 'PROXY', collectorName: collectorName.trim(), collectorId: collectorId.trim() }
          : { collectorType: 'HEAD' },
        payment:
          paymentMethod !== 'CASH' && totalPayable > 0
            ? { method: paymentMethod, paymentReference: authorizedPayment.reference }
            : { method: 'CASH' }
      });

      if (res.data.success) {
        setSuccessMsg(`Distribution saved! Receipt #${res.data.data.receiptNo} issued.`);
        setCurrentReceipt(res.data.data);
        setAuthorizedPayment(null);
        setPendingPaymentTx(null);
        fetchInitialData();
        handleSelectBeneficiary(selectedBeneficiaryId);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Distribution blocked'));
    } finally {
      setLoading(false);
    }
  };

  const handleInitiateSamplePayment = async () => {
    setErrorMsg('');
    setSuccessMsg('');

    if (!selectedBeneficiaryId || !quotaInfo) {
      setErrorMsg('Please select a verified household first');
      return;
    }

    const itemsToPay = [];
    for (const q of quotaInfo.quotas) {
      const qty = Number(distQuantities[q.goods._id] || 0);
      if (qty > 0) {
        itemsToPay.push({ goodsId: q.goods._id, quantity: qty });
      }
    }

    if (itemsToPay.length === 0) {
      setErrorMsg('Enter a positive quantity for at least one commodity before paying');
      return;
    }
    if (!payerAccount.trim() || payerAccount.trim().length < 8) {
      setErrorMsg('Enter a valid payer phone number or wallet account (min 8 characters)');
      return;
    }

    try {
      setInitiatingPayment(true);
      const res = await api.post('/payment-gateway/initiate', {
        beneficiaryId: selectedBeneficiaryId,
        kebeleId: userLocationId || quotaInfo.beneficiary.kebeleId,
        provider: paymentMethod,
        payerAccount: payerAccount.trim(),
        items: itemsToPay
      });
      if (res.data.success) {
        setAuthorizedPayment(null);
        setPendingPaymentTx(res.data.data);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to initiate sample electronic payment'));
    } finally {
      setInitiatingPayment(false);
    }
  };

  const handleRequestReversal = async (e) => {
    e.preventDefault();
    if (!selectedDistForReversal) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await api.post(`/distributions/${selectedDistForReversal._id}/request-reversal`, {
        reason: reversalReason
      });
      if (res.data.success) {
        setSuccessMsg(`Reversal requested for ${selectedDistForReversal.receiptNo}. Sent to Kebele Officer for approval.`);
        setShowReversalReqModal(false);
        setSelectedDistForReversal(null);
        setReversalReason('');
        fetchInitialData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to request reversal'));
    }
  };

  const handleDecideReversal = async (e) => {
    e.preventDefault();
    if (!selectedDistForReversal) return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await api.post(`/distributions/${selectedDistForReversal._id}/decide-reversal`, {
        decision: reversalDecision,
        decisionNote: reversalDecisionNote
      });
      if (res.data.success) {
        setSuccessMsg(res.data.message);
        setShowReversalDecideModal(false);
        setSelectedDistForReversal(null);
        setReversalDecisionNote('');
        fetchInitialData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to decide reversal'));
    }
  };

  const handleVerifyReceipt = async (e) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    setVerifying(true);
    setErrorMsg('');
    setVerifyResult(null);
    try {
      const res = await api.get(`/distributions/verify/${encodeURIComponent(verifyCode.trim())}`);
      if (res.data.success) setVerifyResult(res.data.data);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Receipt not found'));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Send size={22} color="var(--primary)" />
            Kebele Distribution, Proxy Collector &amp; Reversals
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            W4 &amp; W8: Only Kebele Distributer hands out goods (multiple visits per Ethiopian month up to quota). Reversals within 7 days require Kebele Officer approval.
          </p>
        </div>
      </div>

      {successMsg && <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}><CheckCircle size={16} /> {successMsg}</div>}
      {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}><AlertTriangle size={16} /> {errorMsg}</div>}

      <div className="tabs" style={{ marginBottom: '1rem' }}>
        {isKebeleDistributer && (
          <button className={`tab-btn ${activeTab === 'new' ? 'active' : ''}`} onClick={() => setActiveTab('new')}>
            <Send size={15} /> Counter Distribution (W4)
          </button>
        )}
        <button className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`} onClick={() => setActiveTab('history')}>
          <RotateCcw size={15} /> Receipts &amp; Reversals ({distributions.length})
        </button>
        <button className={`tab-btn ${activeTab === 'verify' ? 'active' : ''}`} onClick={() => setActiveTab('verify')}>
          <ShieldCheck size={15} /> Verify Receipt
        </button>
      </div>

      {activeTab === 'new' && isKebeleDistributer && (
        <div style={{ display: 'grid', gridTemplateColumns: currentReceipt ? '1.3fr 1fr' : '1fr', gap: '1.25rem' }}>
          <form className="card" onSubmit={handleExecuteDistribution}>
            {assignedGots.length > 0 && (
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', padding: '0.65rem 0.85rem', borderRadius: '6px', marginBottom: '0.9rem', fontSize: '0.84rem' }}>
                <strong>Strict Got Scope (Option B):</strong> Assigned exclusively to <strong>{assignedGots.join(', ')}</strong>.
              </div>
            )}

            {allocationPlan && allocationPlan.commodities && allocationPlan.commodities.length > 0 && (
              <div style={{ background: '#f8fafc', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.75rem 0.9rem', marginBottom: '1rem', fontSize: '0.8rem' }}>
                <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '0.35rem' }}>
                  Fair-Balanced Quota Allocation ({allocationPlan.periodKey})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                  {allocationPlan.commodities.filter(c => c.remainingQuotaDemand > 0 || c.currentStock > 0).map(c => {
                    const gotSummary = assignedGots.length > 0
                      ? (c.byGot || []).filter(g => assignedGots.some(ag => ag.toLowerCase() === g.got.toLowerCase()))
                      : (c.byGot || []);
                    const gotAlloc = gotSummary.reduce((s, g) => s + (g.fairAllocated || 0), 0);
                    const gotDemand = gotSummary.reduce((s, g) => s + (g.remainingDemand || 0), 0);
                    return (
                      <div key={c.goodsId} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '0.4rem 0.65rem' }}>
                        <strong>{c.goodsName}:</strong>{' '}
                        <span>Allocated <strong>{gotAlloc}</strong> / {gotDemand} {c.unit}</span>{' '}
                        <span style={{ color: c.isBalancedWithoutShortage ? 'var(--success)' : '#d97706', fontWeight: 600 }}>
                          ({c.isBalancedWithoutShortage ? '100% covered' : 'Balanced share'})
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(() => {
              const scopeGots = assignedGots.length > 0
                ? assignedGots
                : Array.from(new Set(beneficiaries.map(b => b.got).filter(Boolean)));
              const q = householdSearch.trim().toLowerCase();
              const scopedBeneficiaries = beneficiaries.filter(b => {
                if (assignedGots.length > 0) {
                  const bGot = String(b.got || '').trim().toLowerCase();
                  if (!assignedGots.some(ag => ag.toLowerCase() === bGot)) return false;
                }
                if (gotFilter && b.got !== gotFilter) return false;
                if (!q) return true;
                return (
                  (b.headName || '').toLowerCase().includes(q) ||
                  (b.faydaId || b.idNumber || '').toLowerCase().includes(q) ||
                  (b.rationCardId || '').toLowerCase().includes(q) ||
                  (b.phone || '').toLowerCase().includes(q)
                );
              });
              return (
                <div className="form-group">
                  <label>1. Search &amp; Select Verified Household ({scopedBeneficiaries.length} matching)</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <div style={{ position: 'relative' }}>
                      <Search size={15} style={{ position: 'absolute', left: '10px', top: '11px', color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        className="form-control"
                        style={{ paddingLeft: '2rem' }}
                        placeholder="Search by Name, 16-digit Fayda ID, Ration ID, or Phone..."
                        value={householdSearch}
                        onChange={e => setHouseholdSearch(e.target.value)}
                      />
                    </div>
                    <select
                      className="form-control"
                      style={{ width: 'auto', minWidth: '150px' }}
                      value={gotFilter}
                      onChange={e => setGotFilter(e.target.value)}
                    >
                      <option value="">All Assigned Gots</option>
                      {scopeGots.map(g => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  </div>
                  <select className="form-control" value={selectedBeneficiaryId} onChange={e => handleSelectBeneficiary(e.target.value)}>
                    <option value="">Choose Verified Household ({scopedBeneficiaries.length})...</option>
                    {scopedBeneficiaries.slice(0, 200).map(b => {
                      const fSize = Math.max(1, Number(b.familySize || 1));
                      const autoQuotaSummary = zoneQuotaRules
                        .map(r => {
                          const base = Number(r.quantityPerPerson || 0) * fSize;
                          const floored = Number(r.minPerHousehold || 0) > 0 ? Math.max(Number(r.minPerHousehold), base) : base;
                          const allowed = Math.min(floored, Number(r.maxPerHousehold || floored));
                          return `${r.goodsId?.name}: ${allowed} ${r.goodsId?.unit}`;
                        })
                        .join(', ');
                      return (
                        <option key={b._id} value={b._id}>
                          {b.headName} — [{b.got || 'Got 01'}] • ID: {b.faydaId || b.idNumber} • Family: {b.familySize}
                          {autoQuotaSummary ? ` • Zone Quota: ${autoQuotaSummary}` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              );
            })()}

            {quotaInfo && (
              <>
                <div style={{ padding: '0.75rem', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', marginBottom: '1rem', fontSize: '0.84rem' }}>
                  <div>
                    <strong><UserCheck size={14} /> {quotaInfo.beneficiary.headName}</strong> &bull; Family Size: <strong>{quotaInfo.beneficiary.familySize}</strong> &bull; EC Period: <strong>{quotaInfo.periodKey}</strong>
                  </div>
                  <div style={{ marginTop: '0.35rem', color: '#166534', fontSize: '0.8rem' }}>
                    <strong>Auto-Assigned Monthly Quota from Zone:</strong>{' '}
                    {quotaInfo.quotas.map(q => `${q.goods?.name}: ${q.allowed} ${q.goods?.unit}`).join(' • ')}
                  </div>
                </div>

                {/* BR-20 Collector Selection */}
                <div className="card" style={{ background: '#f8fafc', padding: '0.85rem', marginBottom: '1rem' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem', marginBottom: '0.5rem' }}>2. Who is collecting? (BR-20)</div>
                  <div style={{ display: 'flex', gap: '1rem', marginBottom: '0.5rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.84rem' }}>
                      <input type="radio" checked={collectorType === 'HEAD'} onChange={() => setCollectorType('HEAD')} />
                      Household Head ({quotaInfo.beneficiary.headName})
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.84rem' }}>
                      <input type="radio" checked={collectorType === 'PROXY'} onChange={() => setCollectorType('PROXY')} />
                      Authorized Proxy Collector
                    </label>
                  </div>
                  {collectorType === 'PROXY' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                      <input
                        className="form-control"
                        required
                        placeholder="Collector Full Name"
                        value={collectorName}
                        onChange={e => setCollectorName(e.target.value)}
                      />
                      <input
                        className="form-control"
                        required
                        placeholder="Collector ID Number"
                        value={collectorId}
                        onChange={e => setCollectorId(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {/* Quota & Quantities */}
                <div style={{ marginBottom: '1rem' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem', marginBottom: '0.5rem' }}>3. Enter Quantities (Zone-Assigned Monthly Family Quota)</div>
                  {quotaInfo.quotas.map(q => {
                    const enteredQty = Number(distQuantities[q.goods._id] || 0);
                    const price = Number(q.goods.priceCeiling || 0);
                    return (
                      <div key={q.goods._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.6rem', border: '1px solid var(--border)', borderRadius: '6px', marginBottom: '0.5rem' }}>
                        <div>
                          <strong>{q.goods.name}</strong> ({q.goods.unit})
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            Zone Assigned Quota: <strong>{q.allowed} {q.goods.unit}</strong> &bull; Used: {q.used} &bull; <strong>Remaining: {q.remaining}</strong>
                            {price > 0 ? ` • Official Price: ${price} ETB/${q.goods.unit}` : ''}
                            {price > 0 && enteredQty > 0 ? ` • Payable: ${(enteredQty * price).toFixed(2)} ETB` : ''}
                          </div>
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="form-control"
                          style={{ width: '110px' }}
                          value={distQuantities[q.goods._id] ?? 0}
                          onChange={e => {
                            setDistQuantities({ ...distQuantities, [q.goods._id]: e.target.value });
                            if (authorizedPayment) setAuthorizedPayment(null);
                          }}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* 4. Payment Settlement (Cash vs Default Sample Electronic Gateway) */}
                {(() => {
                  const totalPayable = Number(
                    quotaInfo.quotas
                      .reduce(
                        (sum, q) => sum + Number(distQuantities[q.goods._id] || 0) * Number(q.goods.priceCeiling || 0),
                        0
                      )
                      .toFixed(2)
                  );
                  const activeProvider = sampleProviders.find(p => p.code === paymentMethod);

                  return (
                    <div className="card" style={{ background: '#f8fafc', padding: '0.85rem', marginBottom: '1rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <CreditCard size={15} color="var(--primary)" /> 4. Payment Settlement (Sample Gateway Supported)
                        </span>
                        <strong style={{ color: 'var(--primary)', fontSize: '0.92rem' }}>
                          Total Payable: {totalPayable.toFixed(2)} ETB
                        </strong>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '0.6rem', fontSize: '0.84rem' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <input
                            type="radio"
                            checked={paymentMethod === 'CASH'}
                            onChange={() => {
                              setPaymentMethod('CASH');
                              setAuthorizedPayment(null);
                            }}
                          />
                          Cash at Counter
                        </label>
                        {sampleProviders.map(p => (
                          <label key={p.code} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <input
                              type="radio"
                              checked={paymentMethod === p.code}
                              onChange={() => {
                                setPaymentMethod(p.code);
                                setAuthorizedPayment(null);
                              }}
                            />
                            {p.name}
                          </label>
                        ))}
                      </div>

                      {paymentMethod !== 'CASH' && totalPayable > 0 && (
                        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.65rem' }}>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.5rem', alignItems: 'center' }}>
                            <input
                              type="text"
                              className="form-control"
                              placeholder={activeProvider?.accountLabel || 'Payer Phone / Wallet Account'}
                              value={payerAccount}
                              onChange={e => {
                                setPayerAccount(e.target.value);
                                if (authorizedPayment) setAuthorizedPayment(null);
                              }}
                            />
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={initiatingPayment}
                              onClick={handleInitiateSamplePayment}
                            >
                              <CreditCard size={14} /> {initiatingPayment ? 'Opening...' : 'Pay via Sample Gateway'}
                            </button>
                          </div>

                          {authorizedPayment && (
                            <div
                              style={{
                                marginTop: '0.6rem',
                                padding: '0.55rem 0.75rem',
                                background: '#dcfce7',
                                border: '1px solid #86efac',
                                borderRadius: '6px',
                                color: '#166534',
                                fontSize: '0.82rem',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                              }}
                            >
                              <span>
                                <CheckCircle size={14} style={{ verticalAlign: 'middle', marginRight: '0.35rem' }} />
                                Authorized via <strong>{activeProvider?.name || paymentMethod}</strong> ({authorizedPayment.payerAccountMasked})
                              </span>
                              <code>{authorizedPayment.gatewayTransactionId}</code>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={
                    loading ||
                    (paymentMethod !== 'CASH' &&
                      quotaInfo.quotas.reduce(
                        (sum, q) => sum + Number(distQuantities[q.goods._id] || 0) * Number(q.goods.priceCeiling || 0),
                        0
                      ) > 0 &&
                      (!authorizedPayment || authorizedPayment.provider !== paymentMethod))
                  }
                >
                  {loading ? 'Processing Atomic Transaction...' : 'Confirm Distribution & Issue Receipt'}
                </button>
              </>
            )}
          </form>

          {currentReceipt && (
            <div className="card" style={{ borderTop: '4px solid var(--success)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <h3>Official Receipt</h3>
                <button className="btn btn-secondary btn-sm" onClick={() => window.print()}><Printer size={14} /> Print</button>
              </div>
              <div style={{ fontSize: '0.85rem', lineHeight: 1.7 }}>
                <div><strong>Receipt No:</strong> <code>{currentReceipt.receiptNo}</code></div>
                <div><strong>Household:</strong> {currentReceipt.beneficiaryId?.headName}</div>
                <div><strong>Collector:</strong> {currentReceipt.collectorName} ({currentReceipt.collectorType}) — ID: {currentReceipt.collectorId}</div>
                <div><strong>Date:</strong> {formatEthiopianDate(currentReceipt.distributedAt, currentLang)}</div>
                <hr style={{ margin: '0.6rem 0' }} />
                {currentReceipt.items?.map((it, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{it.goodsId?.name} (Batch {it.batchNumber})</span>
                    <strong>{it.quantity} {it.goodsId?.unit}</strong>
                  </div>
                ))}
                {currentReceipt.totalCash > 0 && (
                  <div style={{ marginTop: '0.5rem', fontWeight: 700 }}>Total Subsidized Amount: {currentReceipt.totalCash} ETB</div>
                )}
                <div style={{ marginTop: '0.45rem' }}>
                  <PaymentMethodBadge
                    method={currentReceipt.paymentMethod}
                    status={currentReceipt.paymentStatus}
                    gatewayRef={currentReceipt.paymentGatewayRef || currentReceipt.paymentReference}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Receipt No</th>
                <th>Household</th>
                <th>Collector (BR-20)</th>
                <th>Items &amp; Batches</th>
                <th>Payment</th>
                <th>EC Period</th>
                <th>Status</th>
                <th>Actions (W8)</th>
              </tr>
            </thead>
            <tbody>
              {distributions.length === 0 ? (
                <tr><td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No distribution records found.</td></tr>
              ) : (
                distributions.map(d => {
                  const isOriginalCompleted = d.status === 'Completed' && !d.isReversalRecord && !d.reversalDecidedAt;
                  const canRequestReversal = isKebeleDistributer && isOriginalCompleted;
                  const canDecideReversal = isKebeleOfficer && d.status === 'Reversal requested';

                  return (
                    <tr key={d._id}>
                      <td>
                        <strong>{d.receiptNo}</strong>
                        {d.reversalOf && <div style={{ fontSize: '0.74rem', color: 'var(--danger)' }}>Reversal of {d.reversalOf.receiptNo}</div>}
                      </td>
                      <td>{d.beneficiaryId?.headName || '—'}</td>
                      <td style={{ fontSize: '0.82rem' }}>
                        {d.collectorName || d.beneficiaryId?.headName}
                        <div><span className={`badge ${d.collectorType === 'PROXY' ? 'badge-warning' : 'badge-secondary'}`}>{d.collectorType || 'HEAD'}</span> {d.collectorId}</div>
                      </td>
                      <td style={{ fontSize: '0.82rem' }}>
                        {d.items.map((it, idx) => (
                          <div key={idx}>{it.goodsId?.name}: {it.quantity} {it.goodsId?.unit} ({it.batchNumber})</div>
                        ))}
                      </td>
                      <td>
                        {d.totalCash > 0 && <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.15rem' }}>{d.totalCash} ETB</div>}
                        <PaymentMethodBadge
                          method={d.paymentMethod}
                          status={d.paymentStatus}
                          gatewayRef={d.paymentGatewayRef || d.paymentRefundRef}
                        />
                      </td>
                      <td>{d.periodKey}</td>
                      <td>
                        <span className={`badge ${d.status === 'Completed' ? 'badge-success' : d.status === 'Reversal requested' ? 'badge-warning' : 'badge-danger'}`}>
                          {d.status}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {canRequestReversal && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setSelectedDistForReversal(d);
                                setReversalReason('');
                                setShowReversalReqModal(true);
                              }}
                            >
                              <RotateCcw size={13} /> Request Reversal
                            </button>
                          )}
                          {canDecideReversal && (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setSelectedDistForReversal(d);
                                setReversalDecision('approve');
                                setReversalDecisionNote('');
                                setShowReversalDecideModal(true);
                              }}
                            >
                              Approve / Reject Reversal
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'verify' && (
        <div className="card" style={{ maxWidth: '560px' }}>
          <form onSubmit={handleVerifyReceipt} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
            <input
              className="form-control"
              placeholder="Enter Receipt No (e.g. RC-NSZW01K04-2019-03-0001)"
              value={verifyCode}
              onChange={e => setVerifyCode(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={verifying}>
              <Search size={15} /> Verify
            </button>
          </form>
          {verifyResult && (
            <div style={{ padding: '1rem', background: '#f0fdf4', borderRadius: '8px', border: '1px solid #bbf7d0', fontSize: '0.86rem' }}>
              <div><strong>Valid Ledger Receipt:</strong> {verifyResult.receiptNo}</div>
              <div><strong>Status:</strong> {verifyResult.status}</div>
              <div><strong>Household:</strong> {verifyResult.beneficiary?.headName}</div>
              <div><strong>Collector:</strong> {verifyResult.collectorName} ({verifyResult.collectorType}) — {verifyResult.collectorId}</div>
              <div style={{ marginTop: '0.35rem' }}>
                <strong>Settlement:</strong> {verifyResult.totalCash || 0} ETB
                <div style={{ marginTop: '0.2rem' }}>
                  <PaymentMethodBadge
                    method={verifyResult.paymentMethod}
                    status={verifyResult.paymentStatus}
                    gatewayRef={verifyResult.paymentGatewayRef || verifyResult.paymentReference}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Request Distribution Reversal (W8 Step 1) */}
      {showReversalReqModal && selectedDistForReversal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>W8: Request Reversal — {selectedDistForReversal.receiptNo}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowReversalReqModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleRequestReversal}>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                BR-21: A distribution can be reversed once within 7 days. Requires Kebele Officer approval.
              </p>
              <div className="form-group">
                <label>Mandatory Reason</label>
                <textarea className="form-control" required rows={3} value={reversalReason} onChange={e => setReversalReason(e.target.value)} placeholder="e.g. Entered 6 kg instead of 3 kg at counter" />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowReversalReqModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Submit Reversal Request</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Kebele Officer Approves/Rejects Reversal (W8 Step 2) */}
      {showReversalDecideModal && selectedDistForReversal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>Review Reversal — {selectedDistForReversal.receiptNo}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowReversalDecideModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleDecideReversal}>
              <div style={{ padding: '0.65rem', background: '#fffbeb', borderRadius: '6px', marginBottom: '0.75rem', fontSize: '0.84rem' }}>
                <strong>Requested Reason:</strong> {selectedDistForReversal.reversalReason}
              </div>
              <div style={{ display: 'flex', gap: '1rem', marginBottom: '0.75rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                  <input type="radio" checked={reversalDecision === 'approve'} onChange={() => setReversalDecision('approve')} />
                  Approve (Atomically restore batch &amp; quota)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                  <input type="radio" checked={reversalDecision === 'reject'} onChange={() => setReversalDecision('reject')} />
                  Reject
                </label>
              </div>
              <div className="form-group">
                <label>{reversalDecision === 'reject' ? 'Rejection Reason (Mandatory)' : 'Approval Note (Optional)'}</label>
                <textarea className="form-control" rows={2} required={reversalDecision === 'reject'} value={reversalDecisionNote} onChange={e => setReversalDecisionNote(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowReversalDecideModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Confirm Decision</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal: Sample Electronic Payment Gateway Checkout */}
      {pendingPaymentTx && (
        <SamplePaymentModal
          paymentTx={pendingPaymentTx}
          providerMeta={sampleProviders.find(p => p.code === pendingPaymentTx.provider)}
          onAuthorized={(tx) => {
            setAuthorizedPayment(tx);
            setPendingPaymentTx(null);
            setSuccessMsg(`Sample payment ${tx.reference} authorized (${tx.gatewayTransactionId}). Click "Confirm Distribution & Issue Receipt" to finalize.`);
          }}
          onFailed={(tx) => {
            setAuthorizedPayment(null);
            setPendingPaymentTx(null);
            setErrorMsg(`Sample payment ${tx.reference} failed: ${tx.failureReason || 'Declined'}`);
          }}
          onClose={() => setPendingPaymentTx(null)}
        />
      )}
    </div>
  );
};
