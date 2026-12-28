import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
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
  History,
  Trash2
} from 'lucide-react';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { validatePassword } from '../utils/passwordValidator';
import { extractApiErrorMessage } from '../utils/formValidators';

export const AdminPage = () => {
  const { user: currentUser, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const currentUserId = (currentUser?._id || currentUser?.id)?.toString() || '';
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(urlTab === 'users' ? 'users' : 'zone');

  const [zones, setZones] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [modalError, setModalError] = useState('');

  // Bootstrap Zone + first Zone Officer Modal
  const [showZoneModal, setShowZoneModal] = useState(false);
  const [zoneForm, setZoneForm] = useState({
    name: '',
    nameAm: '',
    code: 'NSZ-01',
    officerFullName: '',
    officerUsername: '',
    officerPhone: '',
    officerPassword: ''
  });

  // Create additional Zone Officer Modal
  const [showUserModal, setShowUserModal] = useState(false);
  const [userForm, setUserForm] = useState({
    fullName: '',
    username: '',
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
    setModalError('');

    const cleanUsername = zoneForm.officerUsername.trim().toLowerCase();
    const pwCheck = validatePassword(zoneForm.officerPassword, cleanUsername);
    if (!pwCheck.isValid) {
      setModalError(pwCheck.message);
      return;
    }

    try {
      const res = await api.post('/locations/zone-with-officer', {
        name: zoneForm.name.trim(),
        nameAm: zoneForm.nameAm.trim(),
        code: zoneForm.code.trim(),
        officer: {
          fullName: zoneForm.officerFullName.trim(),
          username: cleanUsername,
          password: zoneForm.officerPassword,
          phone: zoneForm.officerPhone.trim() || undefined
        }
      });
      if (res.data.success) {
        setMsg(res.data.message || `Zone '${zoneForm.name}' and Zone Officer '${cleanUsername}' created successfully.`);
        setShowZoneModal(false);
        setZoneForm({
          name: '',
          nameAm: '',
          code: 'NSZ-01',
          officerFullName: '',
          officerUsername: '',
          officerPhone: '',
          officerPassword: ''
        });
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to bootstrap Zone and Zone Officer'));
    }
  };

  const handleCreateZoneOfficer = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');

    const cleanUsername = userForm.username.trim().toLowerCase();
    const pwCheck = validatePassword(userForm.password, cleanUsername);
    if (!pwCheck.isValid) {
      setModalError(pwCheck.message);
      return;
    }

    const targetZoneId = userForm.locationId || (zones[0]?._id || '');
    if (!targetZoneId) {
      setModalError('Please create a Zone office first before adding a Zone Officer.');
      return;
    }

    try {
      const res = await api.post('/users', {
        fullName: userForm.fullName.trim(),
        username: cleanUsername,
        phone: userForm.phone.trim() || undefined,
        password: userForm.password,
        role: 'zone_officer',
        locationId: targetZoneId,
        mustChangePassword: false
      });
      if (res.data.success) {
        setMsg(`User '${res.data.data.fullName}' (${res.data.data.username}) created successfully as Zone Officer.`);
        setShowUserModal(false);
        setUserForm({ fullName: '', username: '', phone: '', password: '', locationId: '' });
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to create Zone Officer'));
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
    if (!window.confirm(`Permanently delete ALL ${count} Zone Officer account(s) added by you?`)) return;
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.delete('/users/my-added?role=zone_officer');
      if (res.data.success) {
        setMsg(res.data.message);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to delete accounts'));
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
    setModalError('');

    const pwCheck = validatePassword(resetPasswordValue, selectedUserForReset.username);
    if (!pwCheck.isValid) {
      setModalError(pwCheck.message);
      return;
    }

    try {
      const res = await api.post(`/users/${selectedUserForReset._id}/reset-password`, {
        newPassword: resetPasswordValue,
        mustChangePassword: false
      });
      if (res.data.success) {
        setMsg(res.data.message || `Password for '${selectedUserForReset.username}' reset successfully.`);
        setShowResetModal(false);
        setSelectedUserForReset(null);
        setResetPasswordValue('');
        fetchData();
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to reset password'));
    }
  };

  const zoneOfficers = users.filter(u => ['zone_officer', 'ZONE_EXPERT'].includes(u.role));
  const myAddedZoneOfficersCount = zoneOfficers.filter(u => (u.createdBy?._id || u.createdBy)?.toString() === currentUserId).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ShieldCheck size={22} color="#0284c7" />
            {isAm ? 'የአስተዳዳሪ ኮንሶል — የዞን ማስጀመሪያና የኦዲት ተጠያቂነት' : 'Admin Console — Zone Bootstrap & Audit Accountability'}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? 'ጥብቅ የሥራ ክፍፍል፡ አስተዳዳሪው የዞን ቢሮውንና የዞን ኃላፊውን ብቻ ይፈጥራል፣ የተቆለፉ መለያዎችን ይመልሳል፣ የማይቀየር የኦዲት መዝገብ ያነባል።'
              : 'Strict Separation of Duties: Admin creates the Zone office & Zone Officer, recovers locked Zone Officer accounts, and reads the immutable Audit Log.'}
          </p>
        </div>
        <Link to="/admin/audit-logs" className="btn btn-secondary">
          <History size={16} /> {isAm ? 'የኦዲት መዝገብ ይመልከቱ' : 'View Audit Log'}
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
        {isAm ? (
          <>
            <strong>የአስተዳደር ወሰን፡</strong> አስተዳዳሪው ክምችት፣ ሸቀጦች፣ የኮታ ደንቦች፣ የአቅርቦት ትዕዛዞች፣ አባወራዎች ወይም ስርጭትን መንካት አይችልም፤ እንዲሁም ወረዳዎችን፣ ቀበሌዎችን ወይም አከፋፋዮችን አይፈጥርም።
          </>
        ) : (
          <>
            <strong>Governance Boundary:</strong> Admin cannot touch stock, goods, quota rules, supply orders, households, or distributions, and does not create Woredas, Kebeles, or Distributers (each office level manages the level directly below it).
          </>
        )}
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
          <MapPin size={15} /> {isAm ? `የዞን ቢሮ (${zones.length})` : `Zone Office (${zones.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'users' ? 'active' : ''}`} onClick={() => handleTabChange('users')}>
          <Lock size={15} /> {isAm ? `የዞን ኃላፊዎችና መልሶ ማግኛ (${zoneOfficers.length})` : `Zone Officers & Recovery (${zoneOfficers.length})`}
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>{isAm ? 'በመጫን ላይ...' : 'Loading...'}</div>
      ) : activeTab === 'zone' ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{isAm ? 'የዞን አስተዳደር ቢሮ' : 'Zone Administrative Office'}</h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {isAm
                  ? 'የዞን ኃላፊዎች ከዚህ ቢሮ በታች ያሉትን ወረዳዎች፣ የወረዳ ኃላፊዎችና የዞን አከፋፋዮች ይፈጥራሉ።'
                  : 'Zone Officers create all Woredas, Woreda Officers, and Zone Distributers beneath this office.'}
              </p>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => { setModalError(''); setShowZoneModal(true); }}>
              <MapPin size={15} /> {isAm ? 'ዞን እና የመጀመሪያ የዞን ኃላፊ ፍጠር' : 'Bootstrap Zone + First Zone Officer'}
            </button>
          </div>

          <table>
            <thead>
              <tr>
                <th>{isAm ? 'ኮድ' : 'Code'}</th>
                <th>{isAm ? 'የዞን ስም' : 'Zone Name'}</th>
                <th>{isAm ? 'የአማርኛ ስም' : 'Amharic Name'}</th>
                <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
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
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{isAm ? 'የዞን ኃላፊ መለያዎች' : 'Zone Officer Accounts'}</h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {isAm
                  ? 'የተቆለፉ የዞን ኃላፊ መለያዎችን ይመልሱ፣ የይለፍ ቃል ዳግም ያስጀምሩ፣ ያቦዝኑ ወይም ያስወግዱ።'
                  : 'Recover locked Zone Officer accounts, reset passwords, deactivate, or remove Zone Officers you added.'}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                className="btn btn-danger btn-sm"
                disabled={myAddedZoneOfficersCount === 0}
                title={myAddedZoneOfficersCount > 0 ? (isAm ? 'እርስዎ የጨመሯቸውን ሁሉንም የዞን ኃላፊዎች ሰርዝ' : 'Delete all Zone Officers you added') : (isAm ? 'እርስዎ የጨመሩት መለያ የለም' : 'No accounts added by you')}
                onClick={() => handleDeleteAllAdded(myAddedZoneOfficersCount)}
              >
                <Trash2 size={15} /> {isAm ? `ሁሉንም ሰርዝ (${myAddedZoneOfficersCount})` : `Delete All (${myAddedZoneOfficersCount})`}
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => { setModalError(''); setShowUserModal(true); }}>
                <UserPlus size={15} /> {isAm ? 'የዞን ኃላፊ ጨምር' : 'Add Zone Officer'}
              </button>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>{isAm ? 'ሙሉ ስም' : 'Full Name'}</th>
                <th>{isAm ? 'የተጠቃሚ ስም' : 'Username'}</th>
                <th>{isAm ? 'የዞን ቢሮ' : 'Zone Office'}</th>
                <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
                <th>{isAm ? 'መቆለፍ' : 'Lockout'}</th>
                <th>{isAm ? 'ተግባራት' : 'Actions'}</th>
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
                        {isAm ? (u.status === 'active' ? 'ንቁ' : 'ቦዘኔ') : u.status}
                      </span>
                    </td>
                    <td>
                      {isLocked ? (
                        <span className="badge badge-danger">{isAm ? 'ተቆልፏል' : 'Locked'}</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{isAm ? 'ጥሩ' : 'OK'}</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {isLocked && (
                          <button className="btn btn-secondary btn-sm" onClick={() => handleUnlockUser(u)}>
                            <Unlock size={13} /> {isAm ? 'ክፈት' : 'Unlock'}
                          </button>
                        )}
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setModalError('');
                            setSelectedUserForReset(u);
                            setResetPasswordValue('');
                            setShowResetModal(true);
                          }}
                        >
                          <Key size={13} /> {isAm ? 'የይለፍ ቃል ቀይር' : 'Reset Password'}
                        </button>
                        <button className="btn btn-secondary btn-sm" onClick={() => handleToggleStatus(u)}>
                          {u.status === 'active' ? (isAm ? 'አቦዝን' : 'Deactivate') : (isAm ? 'አንቃ' : 'Activate')}
                        </button>
                        {(() => {
                          const canDelete = (u.createdBy?._id || u.createdBy)?.toString() === currentUserId;
                          return (
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={!canDelete}
                              title={canDelete ? (isAm ? 'እርስዎ የጨመሩትን መለያ ሰርዝ' : 'Delete account you added') : (isAm ? 'መለያውን የፈጠረው ኃላፊ ብቻ መሰረዝ ይችላል' : 'Only the officer who added this account can delete it')}
                              onClick={() => handleDeleteUser(u)}
                            >
                              <Trash2 size={13} /> {isAm ? 'ሰርዝ' : 'Delete'}
                            </button>
                          );
                        })()}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {zoneOfficers.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {isAm ? 'ምንም የዞን ኃላፊ አልተገኘም።' : 'No Zone Officers found.'}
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
              <h3>{isAm ? 'ዞን እና የመጀመሪያ የዞን ኃላፊ ፍጠር' : 'Bootstrap Zone & First Zone Officer'}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowZoneModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleBootstrapZone}>
              <div className="form-group">
                <label>{isAm ? 'የዞን ስም (እንግሊዝኛ)' : 'Zone Name (English)'}</label>
                <input className="form-control" required value={zoneForm.name} onChange={e => setZoneForm({ ...zoneForm, name: e.target.value })} placeholder="North Shewa Zone Administration" />
              </div>
              <div className="form-group">
                <label>{isAm ? 'የዞን ስም (አማርኛ)' : 'Zone Name (Amharic)'}</label>
                <input className="form-control" value={zoneForm.nameAm} onChange={e => setZoneForm({ ...zoneForm, nameAm: e.target.value })} />
              </div>
              <div className="form-group">
                <label>{isAm ? 'የዞን ኮድ' : 'Zone Code'}</label>
                <input className="form-control" required value={zoneForm.code} onChange={e => setZoneForm({ ...zoneForm, code: e.target.value })} />
              </div>
              <hr style={{ margin: '0.75rem 0' }} />
              <div className="form-group">
                <label>{isAm ? 'የመጀመሪያው የዞን ኃላፊ ሙሉ ስም' : 'First Zone Officer Full Name'}</label>
                <input className="form-control" required value={zoneForm.officerFullName} onChange={e => setZoneForm({ ...zoneForm, officerFullName: e.target.value })} />
              </div>
              <div className="form-group">
                <label>{isAm ? 'የተጠቃሚ ስም' : 'Username'}</label>
                <input className="form-control" required value={zoneForm.officerUsername} onChange={e => setZoneForm({ ...zoneForm, officerUsername: e.target.value })} />
              </div>
              <div className="form-group">
                <label>{isAm ? 'የይለፍ ቃል' : 'Password'}</label>
                <input type="password" className="form-control" required value={zoneForm.officerPassword} onChange={e => setZoneForm({ ...zoneForm, officerPassword: e.target.value })} />
                <PasswordRequirements password={zoneForm.officerPassword} username={zoneForm.officerUsername} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowZoneModal(false)}>{isAm ? 'ሰርዝ' : 'Cancel'}</button>
                <button type="submit" className="btn btn-primary">{isAm ? 'ዞን እና ኃላፊ ፍጠር' : 'Create Zone & Officer'}</button>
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
              <h3>{isAm ? 'የዞን ኃላፊ ጨምር' : 'Add Zone Officer'}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowUserModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateZoneOfficer}>
              <div className="form-group">
                <label>{isAm ? 'የዞን ቢሮ' : 'Zone Office'}</label>
                <select className="form-control" value={userForm.locationId || zones[0]?._id || ''} onChange={e => setUserForm({ ...userForm, locationId: e.target.value })}>
                  {zones.length === 0 ? (
                    <option value="">{isAm ? 'እስካሁን የዞን ቢሮ አልተፈጠረም' : 'No Zone office bootstrapped yet'}</option>
                  ) : (
                    zones.map(z => <option key={z._id} value={z._id}>{z.name} ({z.code})</option>)
                  )}
                </select>
              </div>
              <div className="form-group">
                <label>{isAm ? 'ሙሉ ስም' : 'Full Name'}</label>
                <input className="form-control" required value={userForm.fullName} onChange={e => setUserForm({ ...userForm, fullName: e.target.value })} />
              </div>
              <div className="form-group">
                <label>{isAm ? 'የተጠቃሚ ስም' : 'Username'}</label>
                <input className="form-control" required value={userForm.username} onChange={e => setUserForm({ ...userForm, username: e.target.value })} placeholder="e.g. zone_officer_2" />
              </div>
              <div className="form-group">
                <label>{isAm ? 'ስልክ (ኢትዮጵያ፣ አማራጭ)' : 'Phone (Ethiopian, Optional)'}</label>
                <input className="form-control" value={userForm.phone} onChange={e => setUserForm({ ...userForm, phone: e.target.value })} placeholder="0911223344" />
              </div>
              <div className="form-group">
                <label>{isAm ? 'የይለፍ ቃል' : 'Password'}</label>
                <input type="password" className="form-control" required value={userForm.password} onChange={e => setUserForm({ ...userForm, password: e.target.value })} />
                <PasswordRequirements password={userForm.password} username={userForm.username} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setModalError(''); setShowUserModal(false); }}>{isAm ? 'ሰርዝ' : 'Cancel'}</button>
                <button type="submit" className="btn btn-primary">{isAm ? 'የዞን ኃላፊ ፍጠር' : 'Create Zone Officer'}</button>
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
              <h3>{isAm ? `የይለፍ ቃል መልስ / ዳግም አስጀምር: ${selectedUserForReset.username}` : `Recover / Reset Password: ${selectedUserForReset.username}`}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowResetModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleResetPasswordSubmit}>
              <div className="form-group">
                <label>{isAm ? 'አዲስ የይለፍ ቃል' : 'New Password'}</label>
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
                <button type="button" className="btn btn-secondary" onClick={() => setShowResetModal(false)}>{isAm ? 'ሰርዝ' : 'Cancel'}</button>
                <button type="submit" className="btn btn-primary">{isAm ? 'ዳግም አስጀምር እና ክፈት' : 'Reset & Unlock'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
