import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { extractApiErrorMessage } from '../utils/formValidators';
import { validatePassword } from '../utils/passwordValidator';
import { PasswordRequirements } from '../components/PasswordRequirements';
import {
  Building2,
  MapPin,
  UserPlus,
  ShieldCheck,
  ArrowRightLeft,
  CheckCircle,
  AlertTriangle,
  X
} from 'lucide-react';

export const WoredaOfficerPage = () => {
  const { user } = useAuth();
  const woredaId = user?.location?._id || user?.locationId?._id || user?.locationId || '';

  const [activeTab, setActiveTab] = useState('verify'); // 'verify' | 'kebeles' | 'staff'
  const [pendingHouseholds, setPendingHouseholds] = useState([]);
  const [kebeles, setKebeles] = useState([]);
  const [users, setUsers] = useState([]);
  const [pendingOrders, setPendingOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [showKebeleModal, setShowKebeleModal] = useState(false);
  const [kebeleForm, setKebeleForm] = useState({
    name: '',
    nameAm: '',
    code: '',
    officerFullName: '',
    officerUsername: '',
    officerPassword: '',
    officerPhone: ''
  });

  const [showDistModal, setShowDistModal] = useState(false);
  const [distForm, setDistForm] = useState({ fullName: '', username: '', password: '', phone: '' });

  const fetchData = async () => {
    try {
      setLoading(true);
      const [hhRes, kebRes, uRes, ordRes] = await Promise.all([
        api.get('/beneficiaries?status=registered'),
        api.get(`/locations?type=kebele${woredaId ? `&parentId=${woredaId}` : ''}`),
        api.get('/users'),
        api.get('/supply-orders?status=pending')
      ]);

      if (hhRes.data.success) setPendingHouseholds(hhRes.data.data || []);
      if (kebRes.data.success) setKebeles(kebRes.data.data || []);
      if (uRes.data.success) setUsers(uRes.data.data || []);
      if (ordRes.data.success) setPendingOrders(ordRes.data.data || []);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to load Woreda workstation'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleVerifyHousehold = async (id) => {
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.post(`/beneficiaries/${id}/verify`);
      if (res.data.success) {
        setMsg('Household verified and eligible for Kebele distribution.');
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to verify household'));
    }
  };

  const handleReturnHousehold = async (id) => {
    const reason = window.prompt('Return household to Kebele Officer. Enter mandatory reason:');
    if (!reason || reason.trim().length < 3) return;
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.post(`/beneficiaries/${id}/return`, { reason: reason.trim() });
      if (res.data.success) {
        setMsg('Household returned to Kebele Officer.');
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to return household'));
    }
  };

  const openKebeleModal = async () => {
    try {
      const res = await api.get(`/locations/next-code?type=kebele&parentId=${woredaId}`);
      setKebeleForm(prev => ({ ...prev, code: res.data.data?.nextCode || '' }));
    } catch {
      // ignore
    }
    setShowKebeleModal(true);
  };

  const handleCreateKebele = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    const pwCheck = validatePassword(kebeleForm.officerPassword, kebeleForm.officerUsername);
    if (!pwCheck.isValid) {
      setErrorMsg(pwCheck.message);
      return;
    }

    try {
      const res = await api.post('/locations/kebele-with-officer', {
        name: kebeleForm.name,
        nameAm: kebeleForm.nameAm,
        code: kebeleForm.code,
        woredaId,
        officer: {
          fullName: kebeleForm.officerFullName,
          username: kebeleForm.officerUsername,
          password: kebeleForm.officerPassword,
          phone: kebeleForm.officerPhone || undefined
        }
      });
      if (res.data.success) {
        setMsg(res.data.message);
        setShowKebeleModal(false);
        setKebeleForm({ name: '', nameAm: '', code: '', officerFullName: '', officerUsername: '', officerPassword: '', officerPhone: '' });
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to create Kebele and Officer'));
    }
  };

  const handleCreateWoredaDistributer = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    const pwCheck = validatePassword(distForm.password, distForm.username);
    if (!pwCheck.isValid) {
      setErrorMsg(pwCheck.message);
      return;
    }

    try {
      const res = await api.post('/users', {
        fullName: distForm.fullName,
        username: distForm.username,
        password: distForm.password,
        phone: distForm.phone || undefined,
        role: 'distributer',
        mustChangePassword: true
      });
      if (res.data.success) {
        setMsg(`Woreda Distributer '${res.data.data.username}' created.`);
        setShowDistModal(false);
        setDistForm({ fullName: '', username: '', password: '', phone: '' });
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to create Woreda Distributer'));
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
      setErrorMsg(extractApiErrorMessage(err, 'Failed to update account status'));
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Building2 size={22} color="#d97706" />
            Woreda Officer Workstation (Section 4.3)
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Order from Zone, approve Kebele orders, verify/return households (BR-11), and manage Kebeles &amp; Woreda Distributers.
          </p>
        </div>

        <Link to="/requests" className="btn btn-primary btn-sm">
          <ArrowRightLeft size={15} /> Supply Orders ({pendingOrders.length} pending)
        </Link>
      </div>

      {msg && <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}><CheckCircle size={16} /> {msg}</div>}
      {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}><AlertTriangle size={16} /> {errorMsg}</div>}

      <div className="tabs" style={{ marginBottom: '1rem' }}>
        <button className={`tab-btn ${activeTab === 'verify' ? 'active' : ''}`} onClick={() => setActiveTab('verify')}>
          <ShieldCheck size={15} /> Verify Households ({pendingHouseholds.length})
        </button>
        <button className={`tab-btn ${activeTab === 'kebeles' ? 'active' : ''}`} onClick={() => setActiveTab('kebeles')}>
          <MapPin size={15} /> Kebeles ({kebeles.length})
        </button>
        <button className={`tab-btn ${activeTab === 'staff' ? 'active' : ''}`} onClick={() => setActiveTab('staff')}>
          <UserPlus size={15} /> Woreda &amp; Kebele Staff ({users.length})
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>Loading Woreda workstation...</div>
      ) : activeTab === 'verify' ? (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Ration ID</th>
                <th>Household Head</th>
                <th>Fayda / Kebele ID</th>
                <th>Kebele</th>
                <th>Family Size</th>
                <th>Actions (W3 Step 2)</th>
              </tr>
            </thead>
            <tbody>
              {pendingHouseholds.length === 0 ? (
                <tr><td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No households awaiting Woreda verification.</td></tr>
              ) : (
                pendingHouseholds.map(b => (
                  <tr key={b._id}>
                    <td><code>{b.rationCardId}</code></td>
                    <td><strong>{b.headName}</strong></td>
                    <td><code>{b.faydaId || b.idNumber}</code></td>
                    <td>{b.kebeleId?.name}</td>
                    <td>{b.familySize}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button className="btn btn-success btn-sm" onClick={() => handleVerifyHousehold(b._id)}>Verify</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => handleReturnHousehold(b._id)}>Return with Reason</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'kebeles' ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3>Kebeles in Your Woreda</h3>
            <button className="btn btn-primary btn-sm" onClick={openKebeleModal}>
              <MapPin size={15} /> Add Kebele + Kebele Officer
            </button>
          </div>
          <table>
            <thead>
              <tr><th>Code</th><th>Kebele Name</th><th>Amharic</th><th>Status</th></tr>
            </thead>
            <tbody>
              {kebeles.map(k => (
                <tr key={k._id}>
                  <td><strong>{k.code}</strong></td>
                  <td>{k.name}</td>
                  <td>{k.nameAm || '—'}</td>
                  <td><span className="badge badge-success">{k.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3>Woreda Distributers &amp; Kebele Staff</h3>
            <button className="btn btn-primary btn-sm" onClick={() => setShowDistModal(true)}>
              <UserPlus size={15} /> Add Woreda Distributer
            </button>
          </div>
          <table>
            <thead>
              <tr><th>Full Name</th><th>Username</th><th>Role</th><th>Office</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u._id}>
                  <td><strong>{u.fullName}</strong></td>
                  <td><code>{u.username}</code></td>
                  <td><span className="badge badge-info">{u.role}</span></td>
                  <td>{u.locationId?.name || '—'}</td>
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

      {showKebeleModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3>Create Kebele &amp; Kebele Officer</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowKebeleModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleCreateKebele}>
              <div className="form-group"><label>Kebele Name</label><input className="form-control" required value={kebeleForm.name} onChange={e => setKebeleForm({ ...kebeleForm, name: e.target.value })} /></div>
              <div className="form-group"><label>Kebele Code</label><input className="form-control" required value={kebeleForm.code} onChange={e => setKebeleForm({ ...kebeleForm, code: e.target.value })} /></div>
              <div className="form-group"><label>Kebele Officer Name</label><input className="form-control" required value={kebeleForm.officerFullName} onChange={e => setKebeleForm({ ...kebeleForm, officerFullName: e.target.value })} /></div>
              <div className="form-group"><label>Officer Username</label><input className="form-control" required value={kebeleForm.officerUsername} onChange={e => setKebeleForm({ ...kebeleForm, officerUsername: e.target.value })} /></div>
              <div className="form-group">
                <label>Temporary Password</label>
                <input type="password" className="form-control" required value={kebeleForm.officerPassword} onChange={e => setKebeleForm({ ...kebeleForm, officerPassword: e.target.value })} />
                <PasswordRequirements password={kebeleForm.officerPassword} username={kebeleForm.officerUsername} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowKebeleModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Kebele &amp; Officer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDistModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>Add Woreda Distributer</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowDistModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleCreateWoredaDistributer}>
              <div className="form-group"><label>Full Name</label><input className="form-control" required value={distForm.fullName} onChange={e => setDistForm({ ...distForm, fullName: e.target.value })} /></div>
              <div className="form-group"><label>Username</label><input className="form-control" required value={distForm.username} onChange={e => setDistForm({ ...distForm, username: e.target.value })} /></div>
              <div className="form-group"><label>Phone</label><input className="form-control" value={distForm.phone} onChange={e => setDistForm({ ...distForm, phone: e.target.value })} placeholder="0911223344" /></div>
              <div className="form-group">
                <label>Temporary Password</label>
                <input type="password" className="form-control" required value={distForm.password} onChange={e => setDistForm({ ...distForm, password: e.target.value })} />
                <PasswordRequirements password={distForm.password} username={distForm.username} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowDistModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Woreda Distributer</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
