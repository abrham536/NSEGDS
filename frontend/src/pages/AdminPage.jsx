import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import api from '../api/client';
import {
  ShieldCheck,
  UserPlus,
  MapPin,
  Lock,
  Unlock,
  Key,
  X,
  CheckCircle,
  AlertTriangle,
  History
} from 'lucide-react';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { validatePassword } from '../utils/passwordValidator';
import { extractApiErrorMessage } from '../utils/formValidators';

export const AdminPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(urlTab === 'users' ? 'users' : 'zone');

  const [zones, setZones] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Bootstrap Zone + first Zone Officer Modal
  const [showZoneModal, setShowZoneModal] = useState(false);
  const [zoneForm, setZoneForm] = useState({
    name: '',
    nameAm: '',
    code: 'NSZ-01',
    officerFullName: '',
    officerUsername: '',
    officerPhone: '',
    officerEmail: '',
    officerPassword: ''
  });

  // Create additional Zone Officer Modal
  const [showUserModal, setShowUserModal] = useState(false);
  const [userForm, setUserForm] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    locationId: ''
  });

  // Reset Zone Officer password modal
  const [showResetModal, setShowResetModal] = useState(false);
  const [selectedUserForReset, setSelectedUserForReset] = useState(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  useEffect(() => {
    if (urlTab && ['zone', 'users'].includes(urlTab)) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const fetchData = async () => {
    try {
      setLoading(true);
      const [locRes, userRes] = await Promise.all([
        api.get('/locations?type=zone'),
        api.get('/users')
      ]);
      if (locRes.data.success) setZones(locRes.data.data || []);
      if (userRes.data.success) setUsers(userRes.data.data || []);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to load Admin governance data'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleBootstrapZone = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');

    const pwCheck = validatePassword(zoneForm.officerPassword, zoneForm.officerUsername);
    if (!pwCheck.isValid) {
      setErrorMsg(pwCheck.message);
      return;
    }

    try {
      const res = await api.post('/locations/zone-with-officer', {
        name: zoneForm.name,
        nameAm: zoneForm.nameAm,
        code: zoneForm.code,
        officer: {
          fullName: zoneForm.officerFullName,
          username: zoneForm.officerUsername,
          password: zoneForm.officerPassword,
          phone: zoneForm.officerPhone || undefined,
          email: zoneForm.officerEmail || undefined
        }
      });
      if (res.data.success) {
        setMsg(res.data.message);
        setShowZoneModal(false);
        setZoneForm({
          name: '',
          nameAm: '',
          code: 'NSZ-01',
          officerFullName: '',
          officerUsername: '',
          officerPhone: '',
          officerEmail: '',
          officerPassword: ''
        });
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to bootstrap Zone and Zone Officer'));
    }
  };

  const handleCreateZoneOfficer = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');

    const pwCheck = validatePassword(userForm.password, userForm.username);
    if (!pwCheck.isValid) {
      setErrorMsg(pwCheck.message);
      return;
    }

    const targetZoneId = userForm.locationId || (zones[0]?._id || '');
    if (!targetZoneId) {
      setErrorMsg('Please create a Zone office first before adding a Zone Officer.');
      return;
    }

    try {
      const res = await api.post('/users', {
        fullName: userForm.fullName,
        username: userForm.username,
        email: userForm.email || undefined,
        phone: userForm.phone || undefined,
        password: userForm.password,
        role: 'zone_officer',
        locationId: targetZoneId,
        mustChangePassword: true
      });
      if (res.data.success) {
        setMsg(`Zone Officer '${res.data.data.username}' created with mandatory first-login password change.`);
        setShowUserModal(false);
        setUserForm({ fullName: '', username: '', email: '', phone: '', password: '', locationId: '' });
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to create Zone Officer'));
    }
  };

  const handleToggleStatus = async (u) => {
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

  const handleUnlockUser = async (u) => {
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.patch(`/users/${u._id}/status`, { unlock: true });
      if (res.data.success) {
        setMsg(`Account '${u.username}' unlocked.`);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to unlock account'));
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUserForReset) return;
    setMsg('');
    setErrorMsg('');

    const pwCheck = validatePassword(resetPasswordValue, selectedUserForReset.username);
    if (!pwCheck.isValid) {
      setErrorMsg(pwCheck.message);
      return;
    }

    try {
      const res = await api.post(`/users/${selectedUserForReset._id}/reset-password`, {
        newPassword: resetPasswordValue,
        mustChangePassword: true
      });
      if (res.data.success) {
        setMsg(res.data.message);
        setShowResetModal(false);
        setSelectedUserForReset(null);
        setResetPasswordValue('');
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to reset password'));
    }
  };

  const zoneOfficers = users.filter(u => ['zone_officer', 'ZONE_EXPERT'].includes(u.role));

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ShieldCheck size={22} color="#0284c7" />
            Admin Console — Zone Bootstrap & Audit Accountability
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Strict Separation of Duties (Section 4.1): Admin creates the Zone office &amp; Zone Officer, recovers locked Zone Officer accounts, and reads the immutable Audit Log.
          </p>
        </div>
        <Link to="/admin/audit-logs" className="btn btn-secondary">
          <History size={16} /> View Audit Log
        </Link>
      </div>

      {/* Separation of Duties Rule Banner */}
      <div
        className="card"
        style={{
          marginBottom: '1.25rem',
          background: '#f8fafc',
          borderLeft: '4px solid #0284c7',
          fontSize: '0.84rem',
          color: '#334155'
        }}
      >
        <strong>Governance Boundary:</strong> Admin cannot touch stock, goods, quota rules, supply orders, households, or distributions, and does not create Woredas, Kebeles, or Distributers (each office level manages the level directly below it).
      </div>

      {msg && (
        <div className="alert-banner alert-success" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle size={16} /> <span>{msg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="alert-banner alert-danger" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertTriangle size={16} /> <span>{errorMsg}</span>
        </div>
      )}

      <div className="tabs" style={{ marginBottom: '1.25rem' }}>
        <button className={`tab-btn ${activeTab === 'zone' ? 'active' : ''}`} onClick={() => handleTabChange('zone')}>
          <MapPin size={15} /> Zone Office ({zones.length})
        </button>
        <button className={`tab-btn ${activeTab === 'users' ? 'active' : ''}`} onClick={() => handleTabChange('users')}>
          <Lock size={15} /> Zone Officers &amp; Recovery ({zoneOfficers.length})
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>Loading...</div>
      ) : activeTab === 'zone' ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Zone Administrative Office</h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Zone Officers create all Woredas, Woreda Officers, and Zone Distributers beneath this office.
              </p>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setShowZoneModal(true)}>
              <MapPin size={15} /> Bootstrap Zone + First Zone Officer
            </button>
          </div>

          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Zone Name</th>
                <th>Amharic Name</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {zones.map(z => (
                <tr key={z._id}>
                  <td><strong>{z.code}</strong></td>
                  <td>{z.name}</td>
                  <td>{z.nameAm || '—'}</td>
                  <td><span className="badge badge-success">{z.status}</span></td>
                </tr>
              ))}
              {zones.length === 0 && (
                <tr>
                  <td colSpan="4" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No Zone office bootstrapped yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Zone Officer Accounts</h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Recover locked Zone Officer accounts, reset temporary passwords, or provision a Zone Officer. At least one active Zone Officer is always required.
              </p>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setShowUserModal(true)}>
              <UserPlus size={15} /> Add Zone Officer
            </button>
          </div>

          <table>
            <thead>
              <tr>
                <th>Full Name</th>
                <th>Username</th>
                <th>Zone Office</th>
                <th>Status</th>
                <th>Lockout</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {zoneOfficers.map(u => {
                const isLocked = u.lockedUntil && new Date(u.lockedUntil) > new Date();
                return (
                  <tr key={u._id}>
                    <td><strong>{u.fullName}</strong></td>
                    <td><code>{u.username}</code></td>
                    <td>{u.locationId?.name || 'North Shewa Zone'}</td>
                    <td>
                      <span className={`badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}`}>
                        {u.status}
                      </span>
                    </td>
                    <td>
                      {isLocked ? (
                        <span className="badge badge-danger">Locked</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>OK</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {isLocked && (
                          <button className="btn btn-secondary btn-sm" onClick={() => handleUnlockUser(u)}>
                            <Unlock size={13} /> Unlock
                          </button>
                        )}
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setSelectedUserForReset(u);
                            setResetPasswordValue('');
                            setShowResetModal(true);
                          }}
                        >
                          <Key size={13} /> Reset Password
                        </button>
                        <button className="btn btn-secondary btn-sm" onClick={() => handleToggleStatus(u)}>
                          {u.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {zoneOfficers.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No Zone Officers found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Bootstrap Zone + First Zone Officer */}
      {showZoneModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h3>Bootstrap Zone &amp; First Zone Officer</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowZoneModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleBootstrapZone}>
              <div className="form-group">
                <label>Zone Name (English)</label>
                <input className="form-control" required value={zoneForm.name} onChange={e => setZoneForm({ ...zoneForm, name: e.target.value })} placeholder="North Shewa Zone Administration" />
              </div>
              <div className="form-group">
                <label>Zone Name (Amharic)</label>
                <input className="form-control" value={zoneForm.nameAm} onChange={e => setZoneForm({ ...zoneForm, nameAm: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Zone Code</label>
                <input className="form-control" required value={zoneForm.code} onChange={e => setZoneForm({ ...zoneForm, code: e.target.value })} />
              </div>
              <hr style={{ margin: '0.75rem 0' }} />
              <div className="form-group">
                <label>First Zone Officer Full Name</label>
                <input className="form-control" required value={zoneForm.officerFullName} onChange={e => setZoneForm({ ...zoneForm, officerFullName: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Username</label>
                <input className="form-control" required value={zoneForm.officerUsername} onChange={e => setZoneForm({ ...zoneForm, officerUsername: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Temporary Password</label>
                <input type="password" className="form-control" required value={zoneForm.officerPassword} onChange={e => setZoneForm({ ...zoneForm, officerPassword: e.target.value })} />
                <PasswordRequirements password={zoneForm.officerPassword} username={zoneForm.officerUsername} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowZoneModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Zone &amp; Officer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Zone Officer */}
      {showUserModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>Add Zone Officer</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowUserModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleCreateZoneOfficer}>
              <div className="form-group">
                <label>Zone Office</label>
                <select className="form-control" value={userForm.locationId || zones[0]?._id || ''} onChange={e => setUserForm({ ...userForm, locationId: e.target.value })}>
                  {zones.map(z => <option key={z._id} value={z._id}>{z.name} ({z.code})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Full Name</label>
                <input className="form-control" required value={userForm.fullName} onChange={e => setUserForm({ ...userForm, fullName: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Username</label>
                <input className="form-control" required value={userForm.username} onChange={e => setUserForm({ ...userForm, username: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Phone (Ethiopian)</label>
                <input className="form-control" value={userForm.phone} onChange={e => setUserForm({ ...userForm, phone: e.target.value })} placeholder="0911223344" />
              </div>
              <div className="form-group">
                <label>Temporary Password</label>
                <input type="password" className="form-control" required value={userForm.password} onChange={e => setUserForm({ ...userForm, password: e.target.value })} />
                <PasswordRequirements password={userForm.password} username={userForm.username} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowUserModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Zone Officer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reset Zone Officer Password */}
      {showResetModal && selectedUserForReset && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3>Recover / Reset Password: {selectedUserForReset.username}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowResetModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleResetPasswordSubmit}>
              <div className="form-group">
                <label>New Temporary Password</label>
                <input
                  type="password"
                  className="form-control"
                  required
                  value={resetPasswordValue}
                  onChange={e => setResetPasswordValue(e.target.value)}
                />
                <PasswordRequirements password={resetPasswordValue} username={selectedUserForReset.username} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowResetModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Reset &amp; Unlock</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
