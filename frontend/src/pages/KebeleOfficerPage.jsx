import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { extractApiErrorMessage, sanitizeDigitsOnly } from '../utils/formValidators';
import { validatePassword } from '../utils/passwordValidator';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { PasswordInput } from '../components/PasswordInput';
import {
  UserCheck,
  Users,
  UserPlus,
  ArrowRightLeft,
  RotateCcw,
  CheckCircle,
  AlertTriangle,
  FileText,
  X,
  Trash2,
  Key,
  Pencil
} from 'lucide-react';
import { CollectionLetterModal } from '../components/CollectionLetterModal';
import { ResetPasswordModal } from '../components/ResetPasswordModal';

export const KebeleOfficerPage = () => {
  const { user, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const currentUserId = (user?._id || user?.id)?.toString() || '';
  const kebeleId = user?.location?._id || user?.locationId?._id || user?.locationId || '';
  const [activeTab, setActiveTab] = useState('reversals'); // 'reversals' | 'allocations' | 'returned' | 'staff'
  const [reversalRequests, setReversalRequests] = useState([]);
  const [returnedHouseholds, setReturnedHouseholds] = useState([]);
  const [kebeleUsers, setKebeleUsers] = useState([]);
  const [approvedPickupOrders, setApprovedPickupOrders] = useState([]);
  const [allocationsData, setAllocationsData] = useState({ incoming: [] });
  const [selectedLetter, setSelectedLetter] = useState(null);
  const [issueLetterModal, setIssueLetterModal] = useState({ open: false, allocation: null, assignedDistributerId: '', letterNote: '', error: '' });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [modalError, setModalError] = useState('');

  const [showDistModal, setShowDistModal] = useState(false);
  const [distForm, setDistForm] = useState({ fullName: '', username: '', email: '', password: '', phone: '', assignedGots: [] });
  const [resetTargetUser, setResetTargetUser] = useState(null);
  const [kebeleGots, setKebeleGots] = useState([
    'Got 01 (መሀል ሰፈር)',
    'Got 02 (አባይ ማዶ)',
    'Got 03 (ወይራ ሰፈር)',
    'Got 04 (ብርሃን ሰፈር)'
  ]);
  const [newGotName, setNewGotName] = useState('');
  const [savingGots, setSavingGots] = useState(false);
  const [gotEditModal, setGotEditModal] = useState({ open: false, user: null, assignedGots: [], error: '' });
  const [reversalModal, setReversalModal] = useState({ open: false, dist: null, decision: 'approve', note: '', error: '' });
  const [fpOverrideModal, setFpOverrideModal] = useState({
    open: false,
    beneficiaryId: '',
    distributerId: '',
    collectorType: 'HEAD',
    reason: '',
    submitting: false,
    error: ''
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      const [revRes, retRes, uRes, apprRes, locRes, allocRes] = await Promise.all([
        api.get('/distributions?status=Reversal%20requested'),
        api.get('/beneficiaries?status=returned'),
        api.get('/users'),
        api.get('/supply-orders?status=approved'),
        api.get('/locations?type=kebele'),
        api.get('/allocations').catch(() => ({ data: { success: false } }))
      ]);

      if (revRes.data.success) setReversalRequests(revRes.data.data || []);
      if (retRes.data.success) setReturnedHouseholds(retRes.data.data || []);
      if (uRes.data.success) setKebeleUsers(uRes.data.data || []);
      if (apprRes.data.success) {
        const mine = (apprRes.data.data || []).filter(
          o => (o.fromLocationId?._id || o.fromLocationId)?.toString() === kebeleId?.toString()
        );
        setApprovedPickupOrders(mine);
      }
      if (locRes.data.success) {
        const myLoc = (locRes.data.data || []).find(l => l._id === kebeleId) || (locRes.data.data || [])[0];
        if (myLoc && Array.isArray(myLoc.gots)) setKebeleGots(myLoc.gots);
      }
      if (allocRes.data.success) {
        setAllocationsData(allocRes.data.data || { incoming: [] });
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to load Kebele Officer workstation'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleDecideReversal = (dist, decision) => {
    setReversalModal({
      open: true,
      dist,
      decision,
      note: decision === 'approve' ? 'Approved by Kebele Officer' : '',
      error: ''
    });
  };

  const handleSubmitReversalDecision = async (e) => {
    e.preventDefault();
    const { dist, decision, note } = reversalModal;
    if (!dist) return;
    if (decision === 'reject' && (!note || note.trim().length < 3)) {
      setReversalModal(prev => ({ ...prev, error: 'Rejection reason must be at least 3 characters.' }));
      return;
    }

    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.post(`/distributions/${dist._id}/decide-reversal`, {
        decision,
        decisionNote: note.trim()
      });
      if (res.data.success) {
        setMsg(res.data.message);
        setReversalModal({ open: false, dist: null, decision: 'approve', note: '', error: '' });
        fetchData();
      }
    } catch (err) {
      setReversalModal(prev => ({ ...prev, error: extractApiErrorMessage(err, 'Failed to decide reversal') }));
    }
  };

  const handleCreateKebeleDistributer = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    const cleanUsername = distForm.username.trim().toLowerCase();
    const pwCheck = validatePassword(distForm.password, cleanUsername);
    if (!pwCheck.isValid) {
      setModalError(pwCheck.message);
      return;
    }

    try {
      const res = await api.post('/users', {
        fullName: distForm.fullName.trim(),
        username: cleanUsername,
        password: distForm.password,
        phone: distForm.phone.trim() || undefined,
        email: distForm.email.trim() || undefined,
        role: 'distributer',
        assignedGots: distForm.assignedGots || [],
        mustChangePassword: false
      });
      if (res.data.success) {
        setMsg(`Kebele Distributer '${res.data.data.fullName}' (${res.data.data.username}) created successfully.`);
        setShowDistModal(false);
        setDistForm({ fullName: '', username: '', email: '', password: '', phone: '', assignedGots: [] });
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to create Kebele Distributer'));
    }
  };

  const toggleDistFormGot = (gotName) => {
    setDistForm(prev => {
      const exists = prev.assignedGots.includes(gotName);
      return {
        ...prev,
        assignedGots: exists
          ? prev.assignedGots.filter(g => g !== gotName)
          : [...prev.assignedGots, gotName]
      };
    });
  };

  const handleSaveUserGots = async (e) => {
    e.preventDefault();
    if (!gotEditModal.user) return;
    try {
      setMsg('');
      const res = await api.put(`/users/${gotEditModal.user._id}`, {
        assignedGots: gotEditModal.assignedGots
      });
      if (res.data.success) {
        setMsg(`Updated Got assignment for ${gotEditModal.user.fullName}.`);
        setGotEditModal({ open: false, user: null, assignedGots: [], error: '' });
        fetchData();
      }
    } catch (err) {
      setGotEditModal(prev => ({ ...prev, error: extractApiErrorMessage(err, 'Failed to update Got assignment') }));
    }
  };

  const handleToggleUserStatus = async (u) => {
    const nextStatus = u.status === 'active' ? 'inactive' : 'active';
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.patch(`/users/${u._id}/status`, { status: nextStatus });
      if (res.data.success) {
        setMsg(`Account '${u.username}' set to ${nextStatus}.`);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to update status'));
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Permanently delete account '${u.fullName}' (${u.username})?`)) return;
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.delete(`/users/${u._id}`);
      if (res.data.success) {
        setMsg(res.data.message || `Account '${u.username}' deleted successfully.`);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to delete account'));
    }
  };

  const handleDeleteAllAdded = async (count) => {
    if (count === 0) return;
    if (!window.confirm(`Permanently delete ALL ${count} Kebele Distributer account(s) added by you?`)) return;
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.delete('/users/my-added?role=distributer');
      if (res.data.success) {
        setMsg(res.data.message);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to delete accounts'));
    }
  };

  const handleAddKebeleGot = async (e) => {
    e.preventDefault();
    const trimmed = newGotName.trim();
    if (!trimmed) return;
    if (kebeleGots.some(g => g.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMsg(`Got '${trimmed}' already exists in this Kebele.`);
      return;
    }
    if (!kebeleId) {
      setErrorMsg('Kebele office ID not found.');
      return;
    }
    const updated = [...kebeleGots, trimmed];
    try {
      setSavingGots(true);
      setMsg('');
      setErrorMsg('');
      const res = await api.patch(`/locations/${kebeleId}/gots`, { gots: updated });
      if (res.data.success) {
        setKebeleGots(res.data.data?.gots || updated);
        setNewGotName('');
        setMsg(`Got '${trimmed}' added to your Kebele. Households can now select it during registration.`);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to add Got'));
    } finally {
      setSavingGots(false);
    }
  };

  const handleRemoveKebeleGot = async (gotToRemove) => {
    if (!window.confirm(`Remove '${gotToRemove}' from this Kebele?`)) return;
    const updated = kebeleGots.filter(g => g !== gotToRemove);
    try {
      setSavingGots(true);
      setMsg('');
      setErrorMsg('');
      const res = await api.patch(`/locations/${kebeleId}/gots`, { gots: updated });
      if (res.data.success) {
        setKebeleGots(res.data.data?.gots ?? updated);
        setMsg(`Got '${gotToRemove}' removed.`);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to remove Got'));
    } finally {
      setSavingGots(false);
    }
  };

  const handleDeleteAllGots = async () => {
    if (kebeleGots.length === 0) return;
    if (!window.confirm(`Delete ALL ${kebeleGots.length} Got(s) from this Kebele?`)) return;
    try {
      setSavingGots(true);
      setMsg('');
      setErrorMsg('');
      const res = await api.patch(`/locations/${kebeleId}/gots`, { gots: [] });
      if (res.data.success) {
        setKebeleGots([]);
        setMsg('All Gots deleted from this Kebele.');
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to delete all Gots'));
    } finally {
      setSavingGots(false);
    }
  };

  const kebeleDistributers = kebeleUsers.filter(
    u => ['distributer', 'STOREKEEPER', 'store_manager'].includes(u.role) && u.status === 'active'
  );

  const myAddedDistributers = kebeleUsers.filter(u => {
    const uid = (u._id || u.id)?.toString() || '';
    const creatorId = (u.createdBy?._id || u.createdBy)?.toString() || '';
    return (
      uid !== currentUserId &&
      creatorId === currentUserId &&
      ['distributer', 'STOREKEEPER', 'store_manager'].includes(u.role)
    );
  });

  const openIssueLetterModal = (alloc) => {
    setIssueLetterModal({
      open: true,
      allocation: alloc,
      assignedDistributerId: kebeleDistributers[0]?._id || '',
      letterNote: '',
      error: ''
    });
  };

  const handleIssueLetter = async (e) => {
    e.preventDefault();
    if (!issueLetterModal.allocation || !issueLetterModal.assignedDistributerId) {
      setIssueLetterModal(prev => ({ ...prev, error: 'Please select a registered Kebele Distributer.' }));
      return;
    }
    try {
      setMsg('');
      const res = await api.post(`/allocations/${issueLetterModal.allocation._id}/issue-letter`, {
        assignedDistributerId: issueLetterModal.assignedDistributerId,
        letterNote: issueLetterModal.letterNote.trim()
      });
      if (res.data.success) {
        setMsg(res.data.message);
        setIssueLetterModal({ open: false, allocation: null, assignedDistributerId: '', letterNote: '', error: '' });
        setSelectedLetter(res.data.data);
        fetchData();
      }
    } catch (err) {
      setIssueLetterModal(prev => ({ ...prev, error: extractApiErrorMessage(err, 'Failed to issue collection letter') }));
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <UserCheck size={22} color="#16a34a" />
            {isAm ? 'የቀበሌ ኃላፊ የስራ ገጽ' : 'Kebele Officer Workstation'}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? 'አባወራዎችን ይመዝግቡና ያስተዳድሩ፣ ለወረዳ ትዕዛዝ ያቅርቡ፣ የቀበሌ አከፋፋዮችን ይፍጠሩ እና የስርጭት ተመላሾችን ያጽድቁ (W8)።'
              : 'Register & maintain households, submit supply orders to Woreda, create Kebele Distributers, and approve distribution reversals (W8).'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setFpOverrideModal({
                open: true,
                beneficiaryId: beneficiaries[0]?._id || '',
                distributerId: kebeleDistributers[0]?._id || '',
                collectorType: 'HEAD',
                reason: '',
                submitting: false,
                error: ''
              })
            }
          >
            Fingerprint Override (Simulation)
          </button>
          <Link to="/beneficiaries" className="btn btn-primary btn-sm">
            <Users size={15} /> {isAm ? 'የአባወራዎች መዝገብ' : 'Households Registry'}
          </Link>
          <Link to="/requests" className="btn btn-secondary btn-sm">
            <ArrowRightLeft size={15} /> {isAm ? 'ከወረዳ ይዘዙ' : 'Order from Woreda'}
          </Link>
        </div>
      </div>

      {msg && <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}><CheckCircle size={16} /> {msg}</div>}
      {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}><AlertTriangle size={16} /> {errorMsg}</div>}
      {approvedPickupOrders.length > 0 && (
        <div className="alert-banner alert-success" style={{ marginBottom: '1rem', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle size={16} />
            <span>
              <strong>{approvedPickupOrders.length}</strong> supply order(s) approved by Woreda! Print the Approval Document for your Kebele Distributer to collect goods from Woreda Store.
            </span>
          </div>
          <Link to="/requests?status=approved" className="btn btn-primary btn-sm">
            Print Approval Document &rarr;
          </Link>
        </div>
      )}

      {allocationsData.incoming?.some(a => a.status === 'allocated') && (
        <div className="alert-banner alert-info" style={{ marginBottom: '1rem', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', background: '#eff6ff', borderColor: '#bfdbfe', color: '#1e40af' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={16} />
            <span>
              <strong>{allocationsData.incoming.filter(a => a.status === 'allocated').length}</strong> monthly Woreda allocation(s) ready! Issue a Collection Letter to your Kebele Distributer.
            </span>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('allocations')}>
            Issue Collection Letter &rarr;
          </button>
        </div>
      )}

      <div className="tabs" style={{ marginBottom: '1rem' }}>
        <button className={`tab-btn ${activeTab === 'reversals' ? 'active' : ''}`} onClick={() => setActiveTab('reversals')}>
          <RotateCcw size={15} /> {isAm ? `በመጠባበቅ ላይ ያሉ ተመላሾች (${reversalRequests.length})` : `Pending Reversals (${reversalRequests.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'allocations' ? 'active' : ''}`} onClick={() => setActiveTab('allocations')}>
          <FileText size={15} /> {isAm ? `ወርሃዊ ድልድልና ደብዳቤዎች (${allocationsData.incoming?.length || 0})` : `Monthly Allocations & Letters (${allocationsData.incoming?.length || 0})`}
        </button>
        <button className={`tab-btn ${activeTab === 'returned' ? 'active' : ''}`} onClick={() => setActiveTab('returned')}>
          {isAm ? `የተመለሱ አባወራዎች (${returnedHouseholds.length})` : `Returned Households (${returnedHouseholds.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'staff' ? 'active' : ''}`} onClick={() => setActiveTab('staff')}>
          <UserPlus size={15} /> {isAm ? 'የቀበሌ አከፋፋዮች' : 'Kebele Distributers'}
        </button>
        <button className={`tab-btn ${activeTab === 'gots' ? 'active' : ''}`} onClick={() => setActiveTab('gots')}>
          {isAm ? `የቀበሌ ጎጦች (${kebeleGots.length})` : `Kebele Gots (${kebeleGots.length})`}
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>{isAm ? 'የቀበሌ የስራ ገጽ በመጫን ላይ...' : 'Loading Kebele workstation...'}</div>
      ) : activeTab === 'allocations' ? (
        <div className="card">
          <h3 style={{ marginBottom: '0.5rem' }}>Monthly Goods Allocated by Woreda Officer</h3>
          <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
            Issue a one-time Collection Letter to your Kebele Distributer to collect from the Woreda Distributer.
          </p>
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Commodity</th>
                <th>Allocated Qty</th>
                <th>Price / Family Quota</th>
                <th>Authorized Distributer</th>
                <th>Status</th>
                <th>Collection Letter</th>
              </tr>
            </thead>
            <tbody>
              {(allocationsData.incoming || []).length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No monthly Woreda allocations published for this Kebele yet.</td></tr>
              ) : (
                (allocationsData.incoming || []).map(a => (
                  <tr key={a._id}>
                    <td><code>{a.periodKey}</code></td>
                    <td><strong>{a.goodsId?.name}</strong></td>
                    <td><strong>{a.allocatedQuantity}</strong> {a.goodsId?.unit}</td>
                    <td style={{ fontSize: '0.8rem' }}>{a.unitPrice} ETB • {a.quotaPerPerson}/person (max {a.maxPerHousehold})</td>
                    <td>{a.assignedDistributerId?.fullName || '—'}</td>
                    <td><span className="badge badge-info">{a.status.replace(/_/g, ' ')}</span></td>
                    <td>
                      {a.status === 'allocated' ? (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openIssueLetterModal(a)}>
                          <FileText size={13} /> Issue Letter
                        </button>
                      ) : (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => setSelectedLetter(a)}>
                          <FileText size={13} /> Print {a.letterNo}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'reversals' ? (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Receipt No</th>
                <th>Household</th>
                <th>Items</th>
                <th>Reason</th>
                <th>Decision (BR-21 / W8)</th>
              </tr>
            </thead>
            <tbody>
              {reversalRequests.length === 0 ? (
                <tr><td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No distribution reversal requests awaiting approval.</td></tr>
              ) : (
                reversalRequests.map(d => (
                  <tr key={d._id}>
                    <td><code>{d.receiptNo}</code></td>
                    <td><strong>{d.beneficiaryId?.headName}</strong></td>
                    <td style={{ fontSize: '0.82rem' }}>
                      {d.items.map((it, idx) => <div key={idx}>{it.goodsId?.name}: {it.quantity} ({it.batchNumber})</div>)}
                    </td>
                    <td>{d.reversalReason}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button className="btn btn-primary btn-sm" onClick={() => handleDecideReversal(d, 'approve')}>Approve Reversal</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => handleDecideReversal(d, 'reject')}>Reject</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'returned' ? (
        <div className="card">
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
            Households returned by the Woreda Officer for correction. Open the <Link to="/beneficiaries">Households Registry</Link> to fix &amp; resubmit.
          </p>
          <table>
            <thead>
              <tr><th>Ration ID</th><th>Household Head</th><th>Phone</th><th>Return Reason</th></tr>
            </thead>
            <tbody>
              {returnedHouseholds.length === 0 ? (
                <tr><td colSpan="4" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No returned registrations.</td></tr>
              ) : (
                returnedHouseholds.map(b => (
                  <tr key={b._id}>
                    <td><code>{b.rationCardId}</code></td>
                    <td><strong>{b.headName}</strong></td>
                    <td>{b.phone}</td>
                    <td style={{ color: 'var(--danger)' }}>{b.returnReason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'gots' ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h3>{isAm ? 'የቀበሌ ጎጦች / ሰፈሮች' : 'Kebele Gots / Sub-Villages'}</h3>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', margin: 0 }}>
                {isAm
                  ? 'በዚህ ቀበሌ ውስጥ የሚገኙ ጎጦችን ይጨምሩ። አባወራዎች በምዝገባ ወቅት የራሳቸውን ጎጥ ይመርጣሉ።'
                  : 'Manage the Gots in this Kebele. Households can choose their Got during registration.'}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={savingGots || kebeleGots.length === 0}
              onClick={handleDeleteAllGots}
            >
              <Trash2 size={15} /> {isAm ? `ሁሉንም አስወግድ (${kebeleGots.length})` : `Remove All (${kebeleGots.length})`}
            </button>
          </div>

          <form onSubmit={handleAddKebeleGot} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="form-control"
              style={{ flex: 1, minWidth: '220px' }}
              placeholder={isAm ? 'አዲስ የጎጥ ስም ያስገቡ (ለምሳሌ Got 05 (አዲስ ሰፈር))' : 'Enter new Got name (e.g. Got 05 (አዲስ ሰፈር))'}
              value={newGotName}
              onChange={(e) => setNewGotName(e.target.value)}
              required
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={savingGots || !newGotName.trim()}>
              {savingGots ? (isAm ? 'በማስቀመጥ ላይ...' : 'Saving...') : (isAm ? '+ ጎጥ ጨምር' : '+ Add Got')}
            </button>
          </form>

          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{isAm ? 'የጎጥ ስም' : 'Got Name'}</th>
                <th>{isAm ? 'ተግባር' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {kebeleGots.length === 0 ? (
                <tr>
                  <td colSpan="3" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {isAm ? 'ምንም ጎጥ አልተጨመረም።' : 'No Gots added yet.'}
                  </td>
                </tr>
              ) : (
                kebeleGots.map((g, idx) => (
                  <tr key={g}>
                    <td>{idx + 1}</td>
                    <td><strong>{g}</strong></td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={savingGots}
                        onClick={() => handleRemoveKebeleGot(g)}
                      >
                        <Trash2 size={13} /> {isAm ? 'አስወግድ' : 'Remove'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3>Kebele Distributers</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {(() => {
                const myAddedDistCount = myAddedDistributers.length;
                return (
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={myAddedDistCount === 0}
                    title={myAddedDistCount > 0 ? 'Remove all Kebele Distributers you added' : 'No accounts added by you'}
                    onClick={() => handleDeleteAllAdded(myAddedDistCount)}
                  >
                    <Trash2 size={15} /> Remove All ({myAddedDistCount})
                  </button>
                );
              })()}
              <button className="btn btn-primary btn-sm" onClick={() => { setModalError(''); setShowDistModal(true); }}>
                <UserPlus size={15} /> Add Kebele Distributer
              </button>
            </div>
          </div>
          <table>
            <thead>
              <tr><th>Full Name</th><th>Username</th><th>Role</th><th>Assigned To</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {myAddedDistributers.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No Kebele Distributers added by you yet.
                  </td>
                </tr>
              ) : (
              myAddedDistributers.map(u => (
                <tr key={u._id}>
                  <td><strong>{u.fullName}</strong></td>
                  <td><code>{u.username}</code></td>
                  <td><span className="badge badge-info">{u.role}</span></td>
                  <td>
                    {u.assignedGots && u.assignedGots.length > 0 ? (
                      <span className="badge badge-info">{u.assignedGots.join(', ')}</span>
                    ) : (
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>All Gots</span>
                    )}
                  </td>
                  <td><span className={`badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}`}>{u.status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => setGotEditModal({ open: true, user: u, assignedGots: u.assignedGots || [], error: '' })}
                      >
                        <Pencil size={13} /> Edit
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => setResetTargetUser(u)}
                      >
                        <Key size={13} /> Reset Password
                      </button>
                      <button className="btn btn-secondary btn-sm" onClick={() => handleToggleUserStatus(u)}>
                        {u.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                      {(() => {
                        const canDelete = (u.createdBy?._id || u.createdBy)?.toString() === currentUserId;
                        return (
                          <button
                            className="btn btn-danger btn-sm"
                            disabled={!canDelete}
                            title={canDelete ? 'Remove account you added' : 'Only the officer who added this account can remove it'}
                            onClick={() => handleDeleteUser(u)}
                          >
                            <Trash2 size={13} /> Remove
                          </button>
                        );
                      })()}
                    </div>
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {reversalModal.open && reversalModal.dist && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>{reversalModal.decision === 'approve' ? 'Approve Distribution Reversal' : 'Reject Distribution Reversal'}</h3>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setReversalModal({ open: false, dist: null, decision: 'approve', note: '', error: '' })}
              >
                <X size={16} />
              </button>
            </div>
            {reversalModal.error && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{reversalModal.error}</span>
              </div>
            )}
            <form onSubmit={handleSubmitReversalDecision}>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
                Receipt <code>{reversalModal.dist.receiptNo}</code> • Household: <strong>{reversalModal.dist.beneficiaryId?.headName}</strong>
              </p>
              <div className="form-group">
                <label>{reversalModal.decision === 'reject' ? 'Mandatory Rejection Reason' : 'Approval Note (Optional)'}</label>
                <textarea
                  className="form-control"
                  rows={3}
                  required={reversalModal.decision === 'reject'}
                  value={reversalModal.note}
                  onChange={e => setReversalModal(prev => ({ ...prev, note: e.target.value }))}
                  placeholder={reversalModal.decision === 'reject' ? 'Explain why this reversal is rejected...' : 'Optional approval note'}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReversalModal({ open: false, dist: null, decision: 'approve', note: '', error: '' })}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`btn ${reversalModal.decision === 'approve' ? 'btn-primary' : 'btn-danger'}`}
                >
                  {reversalModal.decision === 'approve' ? 'Confirm Approval' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDistModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>Add Kebele Distributer</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowDistModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateKebeleDistributer}>
              <div className="form-group">
                <label>Target Got</label>
                <select
                  className="form-control"
                  value={distForm.assignedGots[0] || ''}
                  onChange={e => setDistForm({ ...distForm, assignedGots: e.target.value ? [e.target.value] : [] })}
                >
                  <option value="">All Gots in Kebele</option>
                  {kebeleGots.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div className="form-group"><label>Full Name</label><input className="form-control" required value={distForm.fullName} onChange={e => setDistForm({ ...distForm, fullName: e.target.value })} /></div>
              <div className="form-group"><label>Username</label><input className="form-control" required value={distForm.username} onChange={e => setDistForm({ ...distForm, username: e.target.value })} /></div>
              <div className="form-group"><label>Phone (Optional)</label><input type="text" inputMode="numeric" maxLength={10} className="form-control" value={distForm.phone} onChange={e => setDistForm({ ...distForm, phone: sanitizeDigitsOnly(e.target.value, 10) })} placeholder="0911223344" /></div>
              <div className="form-group"><label>Email (Optional)</label><input type="email" className="form-control" value={distForm.email} onChange={e => setDistForm({ ...distForm, email: e.target.value })} placeholder="distributer@gmail.com" /></div>
              <div className="form-group">
                <label>Password</label>
                <PasswordInput required value={distForm.password} onChange={e => setDistForm({ ...distForm, password: e.target.value })} />
                <PasswordRequirements password={distForm.password} username={distForm.username} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setModalError(''); setShowDistModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Kebele Distributer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {gotEditModal.open && gotEditModal.user && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>Assign Gots — {gotEditModal.user.fullName}</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setGotEditModal({ open: false, user: null, assignedGots: [], error: '' })}
              >
                <X size={16} />
              </button>
            </div>
            {gotEditModal.error && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{gotEditModal.error}</span>
              </div>
            )}
            <form onSubmit={handleSaveUserGots}>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                Strict Option B: Checked Gots restrict this distributer to serving only households registered in those Gots. Leave all unchecked for unrestricted Kebele access.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '1rem' }}>
                {kebeleGots.map(g => (
                  <label key={g} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem', fontWeight: 500 }}>
                    <input
                      type="checkbox"
                      checked={gotEditModal.assignedGots.includes(g)}
                      onChange={() => {
                        setGotEditModal(prev => ({
                          ...prev,
                          assignedGots: prev.assignedGots.includes(g)
                            ? prev.assignedGots.filter(x => x !== g)
                            : [...prev.assignedGots, g]
                        }));
                      }}
                    />
                    {g}
                  </label>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setGotEditModal({ open: false, user: null, assignedGots: [], error: '' })}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">Save Got Assignment</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {issueLetterModal.open && issueLetterModal.allocation && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>Issue Collection Letter</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIssueLetterModal({ open: false, allocation: null, assignedDistributerId: '', letterNote: '', error: '' })}><X size={16} /></button>
            </div>
            {issueLetterModal.error && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{issueLetterModal.error}</div>}
            <form onSubmit={handleIssueLetter}>
              <div style={{ padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', marginBottom: '0.85rem', fontSize: '0.85rem' }}>
                <div><strong>Commodity:</strong> {issueLetterModal.allocation.goodsId?.name} ({issueLetterModal.allocation.allocatedQuantity} {issueLetterModal.allocation.goodsId?.unit})</div>
                <div><strong>Period:</strong> {issueLetterModal.allocation.periodKey} • <strong>Price:</strong> {issueLetterModal.allocation.unitPrice} ETB</div>
              </div>
              <div className="form-group">
                <label>Select Valid Kebele Distributer *</label>
                <select className="form-control" required value={issueLetterModal.assignedDistributerId} onChange={e => setIssueLetterModal(prev => ({ ...prev, assignedDistributerId: e.target.value }))}>
                  <option value="">Select Kebele Distributer...</option>
                  {kebeleDistributers.map(d => (
                    <option key={d._id} value={d._id}>{d.fullName} ({d.username})</option>
                  ))}
                </select>
                {kebeleDistributers.length === 0 && (
                  <small style={{ color: 'var(--danger)' }}>No active Kebele Distributer registered yet. Add one in the Kebele Distributers tab first.</small>
                )}
              </div>
              <div className="form-group">
                <label>Letter Note (Optional)</label>
                <input className="form-control" value={issueLetterModal.letterNote} onChange={e => setIssueLetterModal(prev => ({ ...prev, letterNote: e.target.value }))} placeholder="Authorize collection from Woreda store..." />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIssueLetterModal({ open: false, allocation: null, assignedDistributerId: '', letterNote: '', error: '' })}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={kebeleDistributers.length === 0}>Issue One-Time Letter</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CollectionLetterModal allocation={selectedLetter} onClose={() => setSelectedLetter(null)} />
      {fpOverrideModal.open && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>Fingerprint Override (Simulation)</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFpOverrideModal(prev => ({ ...prev, open: false }))}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
              Simulation only: Approve a one-time 5-minute override when a fingerprint scan fails or is locked out. Only the Kebele Officer can grant this.
            </p>
            {fpOverrideModal.error && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '0.75rem' }}>{fpOverrideModal.error}</div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setFpOverrideModal(prev => ({ ...prev, submitting: true, error: '' }));
                try {
                  const res = await api.post('/fingerprints/override', {
                    beneficiaryId: fpOverrideModal.beneficiaryId,
                    distributerId: fpOverrideModal.distributerId,
                    collectorType: fpOverrideModal.collectorType,
                    reason: fpOverrideModal.reason
                  });
                  if (res.data.success) {
                    setMsg('Fingerprint override (Simulation) approved for 5 minutes.');
                    setFpOverrideModal(prev => ({ ...prev, open: false, submitting: false }));
                  }
                } catch (err) {
                  setFpOverrideModal(prev => ({
                    ...prev,
                    submitting: false,
                    error: extractApiErrorMessage(err, 'Failed to approve fingerprint override')
                  }));
                }
              }}
            >
              <div className="form-group">
                <label>Verified Household *</label>
                <select
                  className="form-control"
                  required
                  value={fpOverrideModal.beneficiaryId}
                  onChange={e => setFpOverrideModal(prev => ({ ...prev, beneficiaryId: e.target.value }))}
                >
                  <option value="">Select household...</option>
                  {beneficiaries.filter(b => b.status === 'verified').map(b => (
                    <option key={b._id} value={b._id}>{b.headName} ({b.idNumber})</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Kebele Distributer *</label>
                <select
                  className="form-control"
                  required
                  value={fpOverrideModal.distributerId}
                  onChange={e => setFpOverrideModal(prev => ({ ...prev, distributerId: e.target.value }))}
                >
                  <option value="">Select distributer...</option>
                  {kebeleDistributers.map(d => (
                    <option key={d._id} value={d._id}>{d.fullName} ({d.username})</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Collector Type *</label>
                <select
                  className="form-control"
                  value={fpOverrideModal.collectorType}
                  onChange={e => setFpOverrideModal(prev => ({ ...prev, collectorType: e.target.value }))}
                >
                  <option value="HEAD">Household Head</option>
                  <option value="PROXY">Authorized Proxy</option>
                </select>
              </div>
              <div className="form-group">
                <label>Override Reason (Required) *</label>
                <textarea
                  className="form-control"
                  rows={3}
                  required
                  minLength={3}
                  value={fpOverrideModal.reason}
                  onChange={e => setFpOverrideModal(prev => ({ ...prev, reason: e.target.value }))}
                  placeholder="Explain why an officer override is needed (e.g. worn fingerprint / temporary exception)..."
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setFpOverrideModal(prev => ({ ...prev, open: false }))}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={fpOverrideModal.submitting}>
                  {fpOverrideModal.submitting ? 'Approving...' : 'Approve Override'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ResetPasswordModal
        user={resetTargetUser}
        onClose={() => setResetTargetUser(null)}
        onSuccess={(message) => {
          setMsg(message);
          fetchData();
        }}
      />
    </div>
  );
};
