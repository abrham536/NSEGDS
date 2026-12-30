import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { validateFutureDate, extractApiErrorMessage } from '../utils/formValidators';
import { StoreSummaryTable } from '../components/StoreSummaryTable';
import {
  Package,
  PlusCircle,
  AlertTriangle,
  RotateCcw,
  CheckCircle,
  X,
  History,
  ClipboardCheck,
  Sliders
} from 'lucide-react';

export const InventoryPage = () => {
  const { user, hasRole, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const [searchParams, setSearchParams] = useSearchParams();
  const userLocationId = user?.location?._id || user?.locationId?._id || user?.locationId || '';
  const userLocationType = user?.location?.type || user?.locationId?.type || '';

  const isDistributer = hasRole('distributer');
  const isZoneDistributer = isDistributer && userLocationType === 'zone';
  const isOfficer = hasRole('zone_officer', 'woreda_officer', 'kebele_officer');

  const [activeTab, setActiveTab] = useState('batches'); // 'batches' | 'counts' | 'movements' | 'approvals'
  const [inventory, setInventory] = useState([]);
  const [storeSummary, setStoreSummary] = useState({ items: [], totals: { received: 0, givenOut: 0, availableNow: 0 } });
  const [stockCounts, setStockCounts] = useState([]);
  const [adjustmentRequests, setAdjustmentRequests] = useState([]);
  const [movements, setMovements] = useState([]);
  const [stockLevels, setStockLevels] = useState([]);
  const [goodsList, setGoodsList] = useState([]);
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedGood, setSelectedGood] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('');
  const [movementType, setMovementType] = useState('');

  // Modals
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [showCountModal, setShowCountModal] = useState(false);
  const [showLevelModal, setShowLevelModal] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [linkedStockCountId, setLinkedStockCountId] = useState(null);

  const [receiveForm, setReceiveForm] = useState({ goodsId: '', batchNumber: '', quantity: '', expiryDate: '' });
  const [adjustForm, setAdjustForm] = useState({ newQuantity: '', reason: '' });
  const [countForm, setCountForm] = useState({ goodsId: '', batchNumber: '', countedQuantity: '', notes: '' });
  const [levelForm, setLevelForm] = useState({ goodsId: '', minLevel: '' });

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [actionModal, setActionModal] = useState({
    open: false,
    mode: '', // 'writeOff' | 'rejectAdjustment'
    target: null,
    reason: '',
    error: ''
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      const params = {};
      if (selectedGood) params.goodsId = selectedGood;
      if (selectedLocation) params.locationId = selectedLocation;

      const movParams = { ...params };
      if (movementType) movParams.type = movementType;

      const summaryParams = {};
      if (selectedLocation) summaryParams.locationId = selectedLocation;

      const [invRes, sumRes, cntRes, movRes, lvlRes, goodsRes, locRes, adjReqRes] = await Promise.all([
        api.get('/inventory', { params }),
        api.get('/inventory/store-summary', { params: summaryParams }).catch(() => ({ data: { success: false } })),
        api.get('/inventory/stock-counts', { params }),
        api.get('/inventory/movements', { params: movParams }),
        api.get('/inventory/levels'),
        api.get('/goods'),
        api.get('/locations'),
        api.get('/inventory/adjustment-requests?status=all').catch(() => ({ data: { success: false } }))
      ]);

      if (invRes.data.success) setInventory(invRes.data.data || []);
      if (sumRes.data.success) setStoreSummary(sumRes.data.data || { items: [], totals: { received: 0, givenOut: 0, availableNow: 0 } });
      if (cntRes.data.success) setStockCounts(cntRes.data.data || []);
      if (movRes.data.success) setMovements(movRes.data.data || []);
      if (lvlRes.data.success) setStockLevels(lvlRes.data.data || []);
      if (goodsRes.data.success) setGoodsList(goodsRes.data.data || []);
      if (locRes.data.success) setLocations(locRes.data.data || []);
      if (adjReqRes.data.success) setAdjustmentRequests(adjReqRes.data.data || []);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, isAm ? 'የመጋዘን መረጃ መጫን አልተቻለም' : 'Failed to load store management data'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedGood, selectedLocation, movementType]);

  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'receive' && isZoneDistributer) {
      setShowReceiveModal(true);
      setSearchParams({}, { replace: true });
    } else if (action === 'count' && isDistributer) {
      setShowCountModal(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isZoneDistributer, isDistributer]);

  const handleReceiveStock = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const qtyNum = Number(receiveForm.quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setErrorMsg('Quantity must be greater than zero');
      return;
    }

    const expiryCheck = validateFutureDate(receiveForm.expiryDate, 'Expiry date');
    if (!expiryCheck.isValid) {
      setErrorMsg(expiryCheck.message);
      return;
    }

    try {
      const res = await api.post('/inventory/receive', {
        locationId: userLocationId,
        goodsId: receiveForm.goodsId,
        batchNumber: receiveForm.batchNumber,
        quantity: qtyNum,
        expiryDate: receiveForm.expiryDate
      });
      if (res.data.success) {
        setSuccessMsg(`Supplier delivery received into Zone inventory (Batch ${receiveForm.batchNumber.toUpperCase()}).`);
        setShowReceiveModal(false);
        setReceiveForm({ goodsId: '', batchNumber: '', quantity: '', expiryDate: '' });
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to receive supplier stock'));
    }
  };

  const handleAdjustStock = async (e) => {
    e.preventDefault();
    if (!selectedBatch) return;
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const res = await api.post('/inventory/adjust', {
        locationId: selectedBatch.locationId?._id || selectedBatch.locationId || userLocationId,
        goodsId: selectedBatch.goodsId?._id || selectedBatch.goodsId,
        batchNumber: selectedBatch.batchNumber,
        newQuantity: Number(adjustForm.newQuantity),
        reason: adjustForm.reason,
        stockCountId: linkedStockCountId || undefined
      });
      if (res.data.success) {
        if (res.data.data?.pendingApproval) {
          setSuccessMsg(
            `Adjustment request for ${selectedBatch.batchNumber} exceeds approval threshold and was sent to your office Officer for approval.`
          );
        } else {
          setSuccessMsg(`Batch ${selectedBatch.batchNumber} adjusted and recorded in permanent ledger.`);
        }
        setShowAdjustModal(false);
        setSelectedBatch(null);
        setLinkedStockCountId(null);
        setAdjustForm({ newQuantity: '', reason: '' });
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to adjust stock'));
    }
  };

  const handleWriteOff = (batch) => {
    setActionModal({
      open: true,
      mode: 'writeOff',
      target: batch,
      reason: '',
      error: ''
    });
  };

  const handleDecideAdjustmentRequest = async (reqItem, decision) => {
    setErrorMsg('');
    setSuccessMsg('');
    if (decision === 'reject') {
      setActionModal({
        open: true,
        mode: 'rejectAdjustment',
        target: reqItem,
        reason: '',
        error: ''
      });
      return;
    }
    try {
      const res = await api.post(`/inventory/adjustment-requests/${reqItem._id}/decide`, {
        decision
      });
      if (res.data.success) {
        setSuccessMsg(res.data.message);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to decide adjustment request'));
    }
  };

  const handleActionModalSubmit = async (e) => {
    e.preventDefault();
    const { mode, target, reason } = actionModal;
    const trimmed = reason.trim();

    if (mode === 'writeOff') {
      if (trimmed.length < 3) {
        setActionModal(prev => ({ ...prev, error: 'Write-off reason must be at least 3 characters.' }));
        return;
      }
      try {
        const res = await api.post('/inventory/write-off', {
          locationId: target.locationId?._id || target.locationId,
          goodsId: target.goodsId?._id || target.goodsId,
          batchNumber: target.batchNumber,
          reason: trimmed
        });
        if (res.data.success) {
          if (res.data.data?.pendingApproval) {
            setSuccessMsg(
              `Write-off request for batch ${target.batchNumber} submitted to your office Officer for approval.`
            );
          } else {
            setSuccessMsg(`Batch ${target.batchNumber} written off permanently.`);
          }
          setActionModal({ open: false, mode: '', target: null, reason: '', error: '' });
          fetchData();
        }
      } catch (err) {
        setActionModal(prev => ({ ...prev, error: extractApiErrorMessage(err, 'Failed to write off batch') }));
      }
    } else if (mode === 'rejectAdjustment') {
      if (trimmed.length < 10) {
        setActionModal(prev => ({ ...prev, error: 'Rejection reason must be at least 10 characters.' }));
        return;
      }
      try {
        const res = await api.post(`/inventory/adjustment-requests/${target._id}/decide`, {
          decision: 'reject',
          decisionReason: trimmed
        });
        if (res.data.success) {
          setSuccessMsg(res.data.message);
          setActionModal({ open: false, mode: '', target: null, reason: '', error: '' });
          fetchData();
        }
      } catch (err) {
        setActionModal(prev => ({ ...prev, error: extractApiErrorMessage(err, 'Failed to reject adjustment request') }));
      }
    }
  };

  const handleRecordStockCount = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const res = await api.post('/inventory/stock-counts', {
        locationId: userLocationId,
        goodsId: countForm.goodsId,
        batchNumber: countForm.batchNumber,
        countedQuantity: Number(countForm.countedQuantity),
        notes: countForm.notes
      });
      if (res.data.success) {
        const c = res.data.data;
        setSuccessMsg(
          `Physical count recorded for ${c.batchNumber}: Book=${c.bookQuantity}, Counted=${c.countedQuantity}, Diff=${c.difference}${c.isAboveThreshold ? ' (Officer notified: >5% variance)' : ''}.`
        );
        setShowCountModal(false);
        setCountForm({ goodsId: '', batchNumber: '', countedQuantity: '', notes: '' });
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to record physical stock count'));
    }
  };

  const handleSetMinLevel = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await api.post('/inventory/levels', {
        locationId: userLocationId,
        goodsId: levelForm.goodsId,
        minLevel: Number(levelForm.minLevel)
      });
      if (res.data.success) {
        setSuccessMsg('Minimum stock alert threshold updated for your office.');
        setShowLevelModal(false);
        setLevelForm({ goodsId: '', minLevel: '' });
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to set minimum stock level'));
    }
  };

  const openAdjustFromCount = (count) => {
    const batch = inventory.find(
      b =>
        (b.locationId?._id || b.locationId)?.toString() === (count.locationId?._id || count.locationId)?.toString() &&
        (b.goodsId?._id || b.goodsId)?.toString() === (count.goodsId?._id || count.goodsId)?.toString() &&
        b.batchNumber === count.batchNumber
    );
    if (!batch) {
      setErrorMsg(`Batch ${count.batchNumber} not found in current inventory list.`);
      return;
    }
    setSelectedBatch(batch);
    setLinkedStockCountId(count._id);
    setAdjustForm({
      newQuantity: String(count.countedQuantity),
      reason: `Reconcile physical count (${count.difference >= 0 ? '+' : ''}${count.difference})`
    });
    setShowAdjustModal(true);
  };

  const ownBatches = inventory.filter(b => (b.locationId?._id || b.locationId)?.toString() === userLocationId?.toString());

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Package size={22} color="var(--primary)" />
            {isAm ? 'የመጋዘን አስተዳደር' : 'Store Management'}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? 'በመጋዘን ውስጥ ያሉ እቃዎችን፣ የተቀበሉትን፣ የወጡትን እና የማብቂያ ቀኖችን ይመልከቱ። ባቾችን ለማየት እቃውን ይጫኑ።'
              : 'View items in store, received totals, given out totals, usable available stock, and expiry dates. Click any item to view its batches.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {isZoneDistributer && (
            <button className="btn btn-primary" onClick={() => setShowReceiveModal(true)}>
              <PlusCircle size={16} /> {isAm ? 'ከአቅራቢ ይቀበሉ' : 'Receive from Supplier'}
            </button>
          )}
          {isDistributer && (
            <button className="btn btn-secondary" onClick={() => setShowCountModal(true)}>
              <ClipboardCheck size={16} /> {isAm ? 'ክምችት ይቁጠሩ' : 'Count Stock'}
            </button>
          )}
          {isOfficer && (
            <button className="btn btn-secondary" onClick={() => setShowLevelModal(true)}>
              <Sliders size={16} /> {isAm ? 'ዝቅተኛ የክምችት ገደብ' : 'Low Stock Limit'}
            </button>
          )}
        </div>
      </div>

      {successMsg && <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}><CheckCircle size={16} /> {successMsg}</div>}
      {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}><AlertTriangle size={16} /> {errorMsg}</div>}

      {/* Tabs (hidden for Distributers to keep Store Management simple) */}
      {!isDistributer && (() => {
        const pendingAdjustmentsCount = adjustmentRequests.filter(r => r.status === 'pending').length;
        return (
          <div className="tabs" style={{ marginBottom: '1rem' }}>
            <button className={`tab-btn ${activeTab === 'batches' ? 'active' : ''}`} onClick={() => setActiveTab('batches')}>
              <Package size={15} /> {isAm ? 'ክምችት' : 'Stock'} ({storeSummary.items?.length || 0})
            </button>
            {pendingAdjustmentsCount > 0 && (
              <button className={`tab-btn ${activeTab === 'approvals' ? 'active' : ''}`} onClick={() => setActiveTab('approvals')}>
                <CheckCircle size={15} /> {isAm ? 'የማስተካከያ ማጽደቂያዎች' : 'Adjustment Approvals'} ({pendingAdjustmentsCount} {isAm ? 'በመጠባበቅ' : 'pending'})
              </button>
            )}
          </div>
        );
      })()}

      {/* Filters (only for Officers or non-summary tabs) */}
      {!isDistributer && (
        <div className="card" style={{ marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <select className="form-control" style={{ maxWidth: '220px' }} value={selectedGood} onChange={e => setSelectedGood(e.target.value)}>
            <option value="">{isAm ? 'ሁሉም እቃዎች' : 'All Commodities'}</option>
            {goodsList.map(g => <option key={g._id} value={g._id}>{isAm ? g.nameAm || g.name : g.name}</option>)}
          </select>
          <select className="form-control" style={{ maxWidth: '240px' }} value={selectedLocation} onChange={e => setSelectedLocation(e.target.value)}>
            <option value="">{isAm ? 'ሁሉም ተደራሽ ቢሮዎች' : 'All Accessible Offices'}</option>
            {locations.map(l => <option key={l._id} value={l._id}>{l.name} ({l.type})</option>)}
          </select>
          {activeTab === 'movements' && (
            <select className="form-control" style={{ maxWidth: '200px' }} value={movementType} onChange={e => setMovementType(e.target.value)}>
              <option value="">All Movement Types</option>
              <option value="receipt">Supplier Receipt</option>
              <option value="transfer_out">Transfer Out</option>
              <option value="transfer_in">Transfer In</option>
              <option value="distribution">Distribution</option>
              <option value="reversal">Reversal</option>
              <option value="adjustment">Adjustment</option>
              <option value="write_off">Write-Off</option>
            </select>
          )}
        </div>
      )}

      {(isDistributer || activeTab === 'batches') && (
        <>
          <StoreSummaryTable
            items={(storeSummary.items || []).filter(it => !selectedGood || it.goodsId === selectedGood)}
            loading={loading}
            isAm={isAm}
            canManageBatches={isDistributer}
            onAdjustBatch={(b) => {
              setSelectedBatch({ ...b, locationId: userLocationId });
              setLinkedStockCountId(null);
              setAdjustForm({ newQuantity: String(b.quantity), reason: '' });
              setShowAdjustModal(true);
            }}
            onWriteOffBatch={(b) => handleWriteOff({ ...b, locationId: userLocationId })}
          />
          {!isDistributer && (
            <div className="table-container" style={{ marginBottom: '1.25rem' }}>
              <table>
              <thead>
                <tr>
                  <th>Office</th>
                  <th>Commodity</th>
                  <th>Batch</th>
                  <th>Quantity</th>
                  <th>Expiry Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="7" style={{ textAlign: 'center' }}>Loading...</td></tr>
                ) : inventory.length === 0 ? (
                  <tr><td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No inventory batches found.</td></tr>
                ) : (
                  inventory.map(b => {
                    const isExpired = new Date(b.expiryDate) <= new Date();
                    const isOwnOffice = (b.locationId?._id || b.locationId)?.toString() === userLocationId?.toString();
                    return (
                      <tr key={b._id}>
                        <td>{b.locationId?.name || '—'}</td>
                        <td><strong>{b.goodsId?.name}</strong></td>
                        <td><code>{b.batchNumber}</code></td>
                        <td><strong>{b.quantity}</strong> {b.goodsId?.unit}</td>
                        <td style={{ color: isExpired ? 'var(--danger)' : 'inherit', fontWeight: isExpired ? 700 : 400 }}>
                          {new Date(b.expiryDate).toLocaleDateString()} {isExpired ? '(EXPIRED)' : ''}
                        </td>
                        <td>
                          <span className={`badge ${b.status === 'available' && !isExpired ? 'badge-success' : 'badge-danger'}`}>
                            {isExpired ? 'expired' : b.status}
                          </span>
                        </td>
                        <td>
                          {isDistributer && isOwnOffice ? (
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setSelectedBatch(b);
                                  setLinkedStockCountId(null);
                                  setAdjustForm({ newQuantity: String(b.quantity), reason: '' });
                                  setShowAdjustModal(true);
                                }}
                              >
                                <RotateCcw size={13} /> Adjust
                              </button>
                              {b.quantity > 0 && (
                                <button className="btn btn-secondary btn-sm" onClick={() => handleWriteOff(b)}>
                                  Write Off
                                </button>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Read-only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          )}

          {stockLevels.length > 0 && (
            <div className="card">
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.65rem' }}>Configured Office Minimum Stock Thresholds</h4>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                {stockLevels.map(sl => (
                  <div key={sl._id} style={{ padding: '0.5rem 0.75rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.82rem' }}>
                    <strong>{sl.locationId?.name}</strong> &bull; {sl.goodsId?.name}: min <strong>{sl.minLevel} {sl.goodsId?.unit}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {activeTab === 'counts' && (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Office</th>
                <th>Commodity / Batch</th>
                <th>Book</th>
                <th>Counted</th>
                <th>Diff</th>
                <th>Variance</th>
                <th>Reconciliation</th>
              </tr>
            </thead>
            <tbody>
              {stockCounts.length === 0 ? (
                <tr><td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No physical stock counts recorded yet.</td></tr>
              ) : (
                stockCounts.map(c => (
                  <tr key={c._id}>
                    <td style={{ fontSize: '0.8rem' }}>{new Date(c.countedAt).toLocaleString()}</td>
                    <td>{c.locationId?.name}</td>
                    <td><strong>{c.goodsId?.name}</strong> (<code>{c.batchNumber}</code>)</td>
                    <td>{c.bookQuantity}</td>
                    <td>{c.countedQuantity}</td>
                    <td style={{ color: c.difference === 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>
                      {c.difference >= 0 ? `+${c.difference}` : c.difference}
                    </td>
                    <td>
                      {c.variancePercentage}%
                      {c.isAboveThreshold && <span className="badge badge-danger" style={{ marginLeft: '0.35rem' }}>&gt; Limit</span>}
                    </td>
                    <td>
                      {c.difference === 0 ? (
                        <span className="badge badge-success">Matched</span>
                      ) : c.closedByAdjustmentId ? (
                        <span className="badge badge-info">Closed by Adjustment</span>
                      ) : isDistributer && (c.locationId?._id || c.locationId)?.toString() === userLocationId?.toString() ? (
                        <button className="btn btn-primary btn-sm" onClick={() => openAdjustFromCount(c)}>
                          Close via Adjustment
                        </button>
                      ) : (
                        <span className="badge badge-warning">Open Variance</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'movements' && (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Office</th>
                <th>Type</th>
                <th>Commodity / Batch</th>
                <th>Change</th>
                <th>Balance After</th>
                <th>Reason &amp; Actor</th>
              </tr>
            </thead>
            <tbody>
              {movements.length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No movements recorded.</td></tr>
              ) : (
                movements.map(m => (
                  <tr key={m._id}>
                    <td style={{ fontSize: '0.8rem' }}>{new Date(m.createdAt).toLocaleString()}</td>
                    <td>{m.locationId?.name}</td>
                    <td><span className="badge badge-info">{m.type}</span></td>
                    <td>{m.goodsId?.name} (<code>{m.batchNumber}</code>)</td>
                    <td style={{ color: m.quantityChange >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>
                      {m.quantityChange >= 0 ? `+${m.quantityChange}` : m.quantityChange}
                    </td>
                    <td><strong>{m.balanceAfter}</strong></td>
                    <td style={{ fontSize: '0.8rem' }}>{m.reason} — <em>{m.createdBy?.username}</em></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'approvals' && (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Commodity / Batch</th>
                <th>Qty Change</th>
                <th>Reason &amp; Requester</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {adjustmentRequests.length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No adjustment or write-off approval requests for your office.</td></tr>
              ) : (
                adjustmentRequests.map(r => (
                  <tr key={r._id}>
                    <td style={{ fontSize: '0.8rem' }}>{new Date(r.createdAt).toLocaleString()}</td>
                    <td><span className="badge badge-info">{r.type}</span></td>
                    <td>
                      <strong>{r.goodsId?.name}</strong> (<code>{r.inventoryBatchId?.batchNumber || 'N/A'}</code>)
                    </td>
                    <td style={{ color: r.quantityChange < 0 ? 'var(--danger)' : 'var(--success)', fontWeight: 700 }}>
                      {r.quantityChange >= 0 ? `+${r.quantityChange}` : r.quantityChange} {r.goodsId?.unit}
                    </td>
                    <td style={{ fontSize: '0.8rem' }}>
                      {r.reason} — <em>{r.requestedBy?.fullName || r.requestedBy?.username}</em>
                      {r.decisionReason && (
                        <div style={{ color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                          Decision note: {r.decisionReason}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${r.status === 'approved' ? 'badge-success' : r.status === 'rejected' ? 'badge-danger' : 'badge-warning'}`}>
                        {r.status}
                      </span>
                    </td>
                    <td>
                      {r.status === 'pending' && isOfficer ? (
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <button className="btn btn-primary btn-sm" onClick={() => handleDecideAdjustmentRequest(r, 'approve')}>
                            Approve
                          </button>
                          <button className="btn btn-secondary btn-sm" onClick={() => handleDecideAdjustmentRequest(r, 'reject')}>
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {r.decidedBy ? `By ${r.decidedBy.username}` : 'Pending'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Receive Supplier Stock (Zone Distributer Only) */}
      {showReceiveModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>W1: Receive Supplier Stock (Zone Only)</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowReceiveModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleReceiveStock}>
              <div className="form-group">
                <label>Commodity</label>
                <select className="form-control" required value={receiveForm.goodsId} onChange={e => setReceiveForm({ ...receiveForm, goodsId: e.target.value })}>
                  <option value="">Select Commodity...</option>
                  {goodsList.map(g => <option key={g._id} value={g._id}>{g.name} ({g.unit})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Batch Number</label>
                <input className="form-control" required value={receiveForm.batchNumber} onChange={e => setReceiveForm({ ...receiveForm, batchNumber: e.target.value })} placeholder="e.g. SUG-2026-09" />
              </div>
              <div className="form-group">
                <label>Quantity</label>
                <input type="number" min="0.01" step="0.01" className="form-control" required value={receiveForm.quantity} onChange={e => setReceiveForm({ ...receiveForm, quantity: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Expiry Date (Future)</label>
                <input type="date" className="form-control" required value={receiveForm.expiryDate} onChange={e => setReceiveForm({ ...receiveForm, expiryDate: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowReceiveModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Record Supplier Receipt</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Manual Adjustment (BR-07) */}
      {showAdjustModal && selectedBatch && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>Adjust Batch {selectedBatch.batchNumber}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowAdjustModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleAdjustStock}>
              <div className="form-group">
                <label>Current Book Quantity</label>
                <input className="form-control" disabled value={`${selectedBatch.quantity} ${selectedBatch.goodsId?.unit || ''}`} />
              </div>
              <div className="form-group">
                <label>New Quantity</label>
                <input type="number" min="0" step="0.01" className="form-control" required value={adjustForm.newQuantity} onChange={e => setAdjustForm({ ...adjustForm, newQuantity: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Mandatory Reason (BR-07)</label>
                <textarea className="form-control" required rows={2} value={adjustForm.reason} onChange={e => setAdjustForm({ ...adjustForm, reason: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdjustModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Ledger Adjustment</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Record Physical Stock Count (W7 / BR-19) */}
      {showCountModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>W7: Record Physical Stock Count</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowCountModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleRecordStockCount}>
              <div className="form-group">
                <label>Select Batch from Your Store</label>
                <select
                  className="form-control"
                  required
                  value={`${countForm.goodsId}|${countForm.batchNumber}`}
                  onChange={e => {
                    const [goodsId, batchNumber] = e.target.value.split('|');
                    setCountForm({ ...countForm, goodsId: goodsId || '', batchNumber: batchNumber || '' });
                  }}
                >
                  <option value="|">Select Batch...</option>
                  {ownBatches.map(b => (
                    <option key={b._id} value={`${b.goodsId?._id}|${b.batchNumber}`}>
                      {b.goodsId?.name} — Batch {b.batchNumber} (Book: {b.quantity} {b.goodsId?.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Counted Shelf Quantity</label>
                <input type="number" min="0" step="0.01" className="form-control" required value={countForm.countedQuantity} onChange={e => setCountForm({ ...countForm, countedQuantity: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Notes</label>
                <textarea className="form-control" rows={2} value={countForm.notes} onChange={e => setCountForm({ ...countForm, notes: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowCountModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Physical Count</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Set Minimum Stock Level (Officers) */}
      {showLevelModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3>Set Office Minimum Stock Level</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowLevelModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleSetMinLevel}>
              <div className="form-group">
                <label>Commodity</label>
                <select className="form-control" required value={levelForm.goodsId} onChange={e => setLevelForm({ ...levelForm, goodsId: e.target.value })}>
                  <option value="">Select Commodity...</option>
                  {goodsList.map(g => <option key={g._id} value={g._id}>{g.name} ({g.unit})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Minimum Alert Threshold</label>
                <input type="number" min="0" step="1" className="form-control" required value={levelForm.minLevel} onChange={e => setLevelForm({ ...levelForm, minLevel: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowLevelModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Threshold</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {actionModal.open && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>
                {actionModal.mode === 'writeOff'
                  ? `Write Off Batch ${actionModal.target?.batchNumber}`
                  : 'Reject Stock Adjustment Request'}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setActionModal({ open: false, mode: '', target: null, reason: '', error: '' })}
              >
                <X size={16} />
              </button>
            </div>
            {actionModal.error && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{actionModal.error}</div>
            )}
            <form onSubmit={handleActionModalSubmit}>
              <div className="form-group">
                <label>
                  {actionModal.mode === 'writeOff'
                    ? 'Mandatory Write-Off Reason (min 10 characters if Officer approval is required) *'
                    : 'Mandatory Rejection Reason (minimum 10 characters) *'}
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  required
                  value={actionModal.reason}
                  onChange={e => setActionModal(prev => ({ ...prev, reason: e.target.value }))}
                  placeholder={
                    actionModal.mode === 'writeOff'
                      ? 'Specify expiry, spoilage, or damage reason...'
                      : 'Explain why this stock adjustment request is rejected...'
                  }
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setActionModal({ open: false, mode: '', target: null, reason: '', error: '' })}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-danger">
                  {actionModal.mode === 'writeOff' ? 'Confirm Write-Off' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
