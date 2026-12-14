import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { extractApiErrorMessage } from '../utils/formValidators';
import { validatePassword } from '../utils/passwordValidator';
import { PasswordRequirements } from '../components/PasswordRequirements';
import {
  UserCheck,
  Users,
  UserPlus,
  ArrowRightLeft,
  RotateCcw,
  CheckCircle,
  AlertTriangle,
  X
} from 'lucide-react';

export const KebeleOfficerPage = () => {
  const { user } = useAuth();
  const kebeleId = user?.location?._id || user?.locationId?._id || user?.locationId || '';
  const [activeTab, setActiveTab] = useState('reversals'); // 'reversals' | 'returned' | 'staff'
  const [reversalRequests, setReversalRequests] = useState([]);
  const [returnedHouseholds, setReturnedHouseholds] = useState([]);
  const [kebeleUsers, setKebeleUsers] = useState([]);
  const [approvedPickupOrders, setApprovedPickupOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [modalError, setModalError] = useState('');

  const [showDistModal, setShowDistModal] = useState(false);
  const [distForm, setDistForm] = useState({ fullName: '', username: '', password: '', phone: '' });

  const fetchData = async () => {
    try {
      setLoading(true);
      const [revRes, retRes, uRes, apprRes] = await Promise.all([
        api.get('/distributions?status=Reversal%20requested'),
        api.get('/beneficiaries?status=returned'),
        api.get('/users'),
        api.get('/supply-orders?status=approved')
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
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to load Kebele Officer workstation'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleDecideReversal = async (dist, decision) => {
    const decisionNote =
      decision === 'reject'
        ? window.prompt('Enter mandatory reason for rejecting reversal:')
        : window.prompt('Optional approval note:', 'Approved by Kebele Officer');

    if (decision === 'reject' && (!decisionNote || decisionNote.trim().length < 3)) return;

    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.post(`/distributions/${dist._id}/decide-reversal`, {
        decision,
        decisionNote: decisionNote || ''
      });
      if (res.data.success) {
        setMsg(res.data.message);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to decide reversal'));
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
        role: 'distributer',
        mustChangePassword: false
      });
      if (res.data.success) {
        setMsg(`Kebele Distributer '${res.data.data.fullName}' (${res.data.data.username}) created successfully.`);
        setShowDistModal(false);
        setDistForm({ fullName: '', username: '', password: '', phone: '' });
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to create Kebele Distributer'));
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <UserCheck size={22} color="#16a34a" />
            Kebele Officer Workstation (Section 4.4)
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Register &amp; maintain households, submit supply orders to Woreda, create Kebele Distributers, and approve distribution reversals (W8).
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link to="/beneficiaries" className="btn btn-primary btn-sm">
            <Users size={15} /> Households Registry
          </Link>
          <Link to="/requests" className="btn btn-secondary btn-sm">
            <ArrowRightLeft size={15} /> Order from Woreda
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

      <div className="tabs" style={{ marginBottom: '1rem' }}>
        <button className={`tab-btn ${activeTab === 'reversals' ? 'active' : ''}`} onClick={() => setActiveTab('reversals')}>
          <RotateCcw size={15} /> Pending Reversals ({reversalRequests.length})
        </button>
        <button className={`tab-btn ${activeTab === 'returned' ? 'active' : ''}`} onClick={() => setActiveTab('returned')}>
          Returned Households ({returnedHouseholds.length})
        </button>
        <button className={`tab-btn ${activeTab === 'staff' ? 'active' : ''}`} onClick={() => setActiveTab('staff')}>
          <UserPlus size={15} /> Kebele Distributers
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>Loading Kebele workstation...</div>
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
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3>Kebele Distributers</h3>
            <button className="btn btn-primary btn-sm" onClick={() => { setModalError(''); setShowDistModal(true); }}>
              <UserPlus size={15} /> Add Kebele Distributer
            </button>
          </div>
          <table>
            <thead>
              <tr><th>Full Name</th><th>Username</th><th>Role</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {kebeleUsers.filter(u => ['distributer', 'STOREKEEPER', 'store_manager'].includes(u.role)).map(u => (
                <tr key={u._id}>
                  <td><strong>{u.fullName}</strong></td>
                  <td><code>{u.username}</code></td>
                  <td><span className="badge badge-info">{u.role}</span></td>
                  <td><span className={`badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}`}>{u.status}</span></td>
                  <td>
                    <button className="btn btn-secondary btn-sm" onClick={() => handleToggleUserStatus(u)}>
                      {u.status === 'active' ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
              <div className="form-group"><label>Full Name</label><input className="form-control" required value={distForm.fullName} onChange={e => setDistForm({ ...distForm, fullName: e.target.value })} /></div>
              <div className="form-group"><label>Username</label><input className="form-control" required value={distForm.username} onChange={e => setDistForm({ ...distForm, username: e.target.value })} /></div>
              <div className="form-group"><label>Phone (Optional)</label><input className="form-control" value={distForm.phone} onChange={e => setDistForm({ ...distForm, phone: e.target.value })} placeholder="0911223344" /></div>
              <div className="form-group">
                <label>Password</label>
                <input type="password" className="form-control" required value={distForm.password} onChange={e => setDistForm({ ...distForm, password: e.target.value })} />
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
    </div>
  );
};
