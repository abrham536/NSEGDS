import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { extractApiErrorMessage } from '../utils/formValidators';
import { validatePassword } from '../utils/passwordValidator';
import { PasswordRequirements } from '../components/PasswordRequirements';
import {
  TrendingUp,
  MapPin,
  Package,
  Layers,
  UserPlus,
  CheckCircle,
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  X
} from 'lucide-react';

export const ZoneExpertPage = () => {
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'woredas' | 'catalog' | 'staff'
  const [summary, setSummary] = useState(null);
  const [woredas, setWoredas] = useState([]);
  const [goods, setGoods] = useState([]);
  const [quotaRules, setQuotaRules] = useState([]);
  const [users, setUsers] = useState([]);
  const [pendingOrders, setPendingOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [modalError, setModalError] = useState('');

  // Modals
  const [showWoredaModal, setShowWoredaModal] = useState(false);
  const [woredaForm, setWoredaForm] = useState({
    name: '',
    nameAm: '',
    code: '',
    adminType: 'RURAL_WOREDA',
    officerFullName: '',
    officerUsername: '',
    officerPassword: '',
    officerPhone: ''
  });

  const [showDistModal, setShowDistModal] = useState(false);
  const [distForm, setDistForm] = useState({ role: 'distributer', locationId: '', fullName: '', username: '', password: '', phone: '' });

  const [showGoodModal, setShowGoodModal] = useState(false);
  const [goodForm, setGoodForm] = useState({ name: '', nameAm: '', category: 'Subsidized Essential', unit: 'kg', priceCeiling: 0 });

  const [showQuotaModal, setShowQuotaModal] = useState(false);
  const [quotaForm, setQuotaForm] = useState({ goodsId: '', quantityPerPerson: 3, maxPerHousehold: 10 });

  const fetchData = async () => {
    try {
      setLoading(true);
      const [sumRes, worRes, gRes, qRes, uRes, ordRes] = await Promise.all([
        api.get('/dashboard/summary'),
        api.get('/locations?type=woreda'),
        api.get('/goods'),
        api.get('/quota-rules'),
        api.get('/users'),
        api.get('/supply-orders?status=pending')
      ]);

      if (sumRes.data.success) setSummary(sumRes.data.data);
      if (worRes.data.success) setWoredas(worRes.data.data || []);
      if (gRes.data.success) setGoods(gRes.data.data || []);
      if (qRes.data.success) setQuotaRules(qRes.data.data || []);
      if (uRes.data.success) setUsers(uRes.data.data || []);
      if (ordRes.data.success) setPendingOrders(ordRes.data.data || []);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to load Zone Officer workstation'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openWoredaModal = async () => {
    setErrorMsg('');
    setModalError('');
    try {
      const res = await api.get('/locations/next-code?type=woreda');
      setWoredaForm(prev => ({ ...prev, code: res.data.data?.nextCode || 'NSZ-W29' }));
    } catch {
      // ignore
    }
    setShowWoredaModal(true);
  };

  const handleCreateWoreda = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    const cleanUsername = woredaForm.officerUsername.trim().toLowerCase();
    const pwCheck = validatePassword(woredaForm.officerPassword, cleanUsername);
    if (!pwCheck.isValid) {
      setModalError(pwCheck.message);
      return;
    }

    try {
      const res = await api.post('/locations/woreda-with-officer', {
        name: woredaForm.name.trim(),
        nameAm: woredaForm.nameAm.trim(),
        code: woredaForm.code.trim(),
        adminType: woredaForm.adminType,
        officer: {
          fullName: woredaForm.officerFullName.trim(),
          username: cleanUsername,
          password: woredaForm.officerPassword,
          phone: woredaForm.officerPhone.trim() || undefined
        }
      });
      if (res.data.success) {
        setMsg(res.data.message || `Woreda '${woredaForm.name}' and Officer '${cleanUsername}' created successfully.`);
        setShowWoredaModal(false);
        setWoredaForm({ name: '', nameAm: '', code: '', adminType: 'RURAL_WOREDA', officerFullName: '', officerUsername: '', officerPassword: '', officerPhone: '' });
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to create Woreda and Officer'));
    }
  };

  const handleCreateZoneDistributer = async (e) => {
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

    if (distForm.role === 'woreda_officer' && !distForm.locationId) {
      setModalError('Please select a target Woreda for the Woreda Officer.');
      return;
    }

    try {
      const payload = {
        fullName: distForm.fullName.trim(),
        username: cleanUsername,
        password: distForm.password,
        phone: distForm.phone.trim() || undefined,
        role: distForm.role || 'distributer',
        mustChangePassword: true
      };
      if (distForm.role === 'woreda_officer') {
        payload.locationId = distForm.locationId;
      }

      const res = await api.post('/users', payload);
      if (res.data.success) {
        const roleLabel = distForm.role === 'woreda_officer' ? 'Woreda Officer' : 'Zone Distributer';
        setMsg(`${roleLabel} '${res.data.data.fullName}' (${res.data.data.username}) created successfully.`);
        setShowDistModal(false);
        setDistForm({ role: 'distributer', locationId: '', fullName: '', username: '', password: '', phone: '' });
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to create user'));
    }
  };

  const handleCreateGood = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    try {
      const res = await api.post('/goods', {
        ...goodForm,
        priceCeiling: Number(goodForm.priceCeiling || 0)
      });
      if (res.data.success) {
        setMsg(`Commodity '${res.data.data.name}' added to catalog successfully.`);
        setShowGoodModal(false);
        setGoodForm({ name: '', nameAm: '', category: 'Subsidized Essential', unit: 'kg', priceCeiling: 0 });
        fetchData();
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to create commodity'));
    }
  };

  const handleSaveQuotaRule = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    try {
      const res = await api.post('/quota-rules', {
        goodsId: quotaForm.goodsId,
        quantityPerPerson: Number(quotaForm.quantityPerPerson),
        maxPerHousehold: Number(quotaForm.maxPerHousehold),
        active: true
      });
      if (res.data.success) {
        setMsg('Monthly quota rule updated successfully (applies to future distributions).');
        setShowQuotaModal(false);
        fetchData();
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to save quota rule'));
    }
  };

  const handleTriggerAlertScan = async () => {
    try {
      setMsg('');
      const res = await api.post('/alerts/scan');
      if (res.data.success) {
        setMsg(`Daily alert scan executed: ${res.data.data.newAlertsGenerated} new notification(s).`);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Alert scan failed'));
    }
  };

  const handleToggleUserStatus = async (u) => {
    const nextStatus = u.status === 'active' ? 'inactive' : 'active';
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.patch(`/users/${u._id}/status`, { status: nextStatus });
      if (res.data.success) {
        setMsg(`Account '${u.username}' updated to ${nextStatus}.`);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to update user status'));
    }
  };

  const metrics = summary?.metrics || {};

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <TrendingUp size={22} color="#2563eb" />
            Zone Officer Workstation (Section 4.2)
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Manage Woredas &amp; Zone Distributers, Goods &amp; Quota Rules, approve Woreda supply orders, and monitor Zone-wide live stock.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link to="/requests" className="btn btn-primary btn-sm">
            <ArrowRightLeft size={15} /> Review Woreda Orders ({pendingOrders.length})
          </Link>
          <button className="btn btn-secondary btn-sm" onClick={handleTriggerAlertScan}>
            <Bell size={15} /> Run Daily Alert Scan
          </button>
        </div>
      </div>

      {msg && <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}><CheckCircle size={16} /> {msg}</div>}
      {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}><AlertTriangle size={16} /> {errorMsg}</div>}

      <div className="tabs" style={{ marginBottom: '1rem' }}>
        <button className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}>
          Zone Overview
        </button>
        <button className={`tab-btn ${activeTab === 'woredas' ? 'active' : ''}`} onClick={() => setActiveTab('woredas')}>
          Woredas ({woredas.length})
        </button>
        <button className={`tab-btn ${activeTab === 'catalog' ? 'active' : ''}`} onClick={() => setActiveTab('catalog')}>
          Goods &amp; Quota Rules ({goods.length})
        </button>
        <button className={`tab-btn ${activeTab === 'staff' ? 'active' : ''}`} onClick={() => setActiveTab('staff')}>
          Woreda Officers &amp; Zone Distributers ({users.length})
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>Loading Zone data...</div>
      ) : activeTab === 'overview' ? (
        <div className="grid-cards">
          <div className="card">
            <div className="card-title">Woredas in Zone</div>
            <div className="card-value">{woredas.length}</div>
          </div>
          <div className="card">
            <div className="card-title">Pending Supply Orders</div>
            <div className="card-value">{metrics.ordersByStatus?.pending || 0}</div>
          </div>
          <div className="card">
            <div className="card-title">Shortage Orders</div>
            <div className="card-value" style={{ color: 'var(--danger)' }}>{metrics.shortagesCount || 0}</div>
          </div>
          <div className="card">
            <div className="card-title">Expiring (&le; 30 Days)</div>
            <div className="card-value" style={{ color: '#d97706' }}>{metrics.expiringSoonCount || 0}</div>
          </div>
        </div>
      ) : activeTab === 'woredas' ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3>North Shewa Woredas</h3>
            <button className="btn btn-primary btn-sm" onClick={openWoredaModal}>
              <MapPin size={15} /> Add Woreda + Woreda Officer
            </button>
          </div>
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Woreda Name</th>
                <th>Amharic</th>
                <th>Type</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {woredas.map(w => (
                <tr key={w._id}>
                  <td><strong>{w.code}</strong></td>
                  <td>{w.name}</td>
                  <td>{w.nameAm || '—'}</td>
                  <td>{w.adminType}</td>
                  <td><span className="badge badge-success">{w.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'catalog' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3><Package size={16} /> Goods Catalog</h3>
              <button className="btn btn-primary btn-sm" onClick={() => setShowGoodModal(true)}>+ Add Commodity</button>
            </div>
            <table>
              <thead>
                <tr><th>Name</th><th>Amharic</th><th>Unit</th><th>Ceiling (ETB)</th></tr>
              </thead>
              <tbody>
                {goods.map(g => (
                  <tr key={g._id}>
                    <td><strong>{g.name}</strong></td>
                    <td>{g.nameAm || '—'}</td>
                    <td>{g.unit}</td>
                    <td>{g.priceCeiling || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3><Layers size={16} /> Monthly Quota Rules</h3>
              <button className="btn btn-primary btn-sm" onClick={() => setShowQuotaModal(true)}>Set Quota Rule</button>
            </div>
            <table>
              <thead>
                <tr><th>Commodity</th><th>Per Person</th><th>Max Household</th></tr>
              </thead>
              <tbody>
                {quotaRules.map(q => (
                  <tr key={q._id}>
                    <td><strong>{q.goodsId?.name}</strong></td>
                    <td>{q.quantityPerPerson} {q.goodsId?.unit}</td>
                    <td>{q.maxPerHousehold} {q.goodsId?.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3>Hierarchical Staff Under Zone</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setModalError('');
                  setDistForm({ role: 'woreda_officer', locationId: woredas[0]?._id || '', fullName: '', username: '', password: '', phone: '' });
                  setShowDistModal(true);
                }}
              >
                <UserPlus size={15} /> Add Woreda Officer
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setModalError('');
                  setDistForm({ role: 'distributer', locationId: '', fullName: '', username: '', password: '', phone: '' });
                  setShowDistModal(true);
                }}
              >
                <UserPlus size={15} /> Add Zone Distributer
              </button>
            </div>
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

      {/* Modal: Create Woreda + Officer */}
      {showWoredaModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3>Create Woreda &amp; Woreda Officer</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowWoredaModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateWoreda}>
              <div className="form-group"><label>Woreda Name</label><input className="form-control" required value={woredaForm.name} onChange={e => setWoredaForm({ ...woredaForm, name: e.target.value })} /></div>
              <div className="form-group"><label>Woreda Code</label><input className="form-control" required value={woredaForm.code} onChange={e => setWoredaForm({ ...woredaForm, code: e.target.value })} /></div>
              <div className="form-group"><label>Officer Full Name</label><input className="form-control" required value={woredaForm.officerFullName} onChange={e => setWoredaForm({ ...woredaForm, officerFullName: e.target.value })} /></div>
              <div className="form-group"><label>Officer Username</label><input className="form-control" required value={woredaForm.officerUsername} onChange={e => setWoredaForm({ ...woredaForm, officerUsername: e.target.value })} /></div>
              <div className="form-group"><label>Officer Phone (Optional)</label><input className="form-control" value={woredaForm.officerPhone} onChange={e => setWoredaForm({ ...woredaForm, officerPhone: e.target.value })} placeholder="0911223344" /></div>
              <div className="form-group">
                <label>Temporary Password</label>
                <input type="password" className="form-control" required value={woredaForm.officerPassword} onChange={e => setWoredaForm({ ...woredaForm, officerPassword: e.target.value })} />
                <PasswordRequirements password={woredaForm.officerPassword} username={woredaForm.officerUsername} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setModalError(''); setShowWoredaModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Woreda &amp; Officer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Zone Distributer or Woreda Officer */}
      {showDistModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>{distForm.role === 'woreda_officer' ? 'Add Woreda Officer' : 'Add Zone Distributer'}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowDistModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateZoneDistributer}>
              {distForm.role === 'woreda_officer' && (
                <div className="form-group">
                  <label>Target Woreda</label>
                  <select className="form-control" required value={distForm.locationId} onChange={e => setDistForm({ ...distForm, locationId: e.target.value })}>
                    <option value="">Select Woreda...</option>
                    {woredas.map(w => <option key={w._id} value={w._id}>{w.name} ({w.code})</option>)}
                  </select>
                </div>
              )}
              <div className="form-group"><label>Full Name</label><input className="form-control" required value={distForm.fullName} onChange={e => setDistForm({ ...distForm, fullName: e.target.value })} /></div>
              <div className="form-group"><label>Username</label><input className="form-control" required value={distForm.username} onChange={e => setDistForm({ ...distForm, username: e.target.value })} /></div>
              <div className="form-group"><label>Phone (Optional)</label><input className="form-control" value={distForm.phone} onChange={e => setDistForm({ ...distForm, phone: e.target.value })} placeholder="0911223344" /></div>
              <div className="form-group">
                <label>Temporary Password</label>
                <input type="password" className="form-control" required value={distForm.password} onChange={e => setDistForm({ ...distForm, password: e.target.value })} />
                <PasswordRequirements password={distForm.password} username={distForm.username} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setModalError(''); setShowDistModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">{distForm.role === 'woreda_officer' ? 'Create Woreda Officer' : 'Create Zone Distributer'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Commodity */}
      {showGoodModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3>Add Essential Commodity</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowGoodModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateGood}>
              <div className="form-group"><label>Commodity Name</label><input className="form-control" required value={goodForm.name} onChange={e => setGoodForm({ ...goodForm, name: e.target.value })} /></div>
              <div className="form-group"><label>Amharic Name</label><input className="form-control" value={goodForm.nameAm} onChange={e => setGoodForm({ ...goodForm, nameAm: e.target.value })} /></div>
              <div className="form-group">
                <label>Unit</label>
                <select className="form-control" value={goodForm.unit} onChange={e => setGoodForm({ ...goodForm, unit: e.target.value })}>
                  <option value="kg">kg</option>
                  <option value="liter">liter</option>
                  <option value="piece">piece</option>
                  <option value="quintal">quintal</option>
                </select>
              </div>
              <div className="form-group"><label>Optional Price Ceiling (ETB)</label><input type="number" min="0" className="form-control" value={goodForm.priceCeiling} onChange={e => setGoodForm({ ...goodForm, priceCeiling: e.target.value })} /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowGoodModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Commodity</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Set Quota Rule */}
      {showQuotaModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3>Set Monthly Quota Rule</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowQuotaModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleSaveQuotaRule}>
              <div className="form-group">
                <label>Commodity</label>
                <select className="form-control" required value={quotaForm.goodsId} onChange={e => setQuotaForm({ ...quotaForm, goodsId: e.target.value })}>
                  <option value="">Select Commodity...</option>
                  {goods.map(g => <option key={g._id} value={g._id}>{g.name} ({g.unit})</option>)}
                </select>
              </div>
              <div className="form-group"><label>Quantity Per Person (Monthly)</label><input type="number" min="0.1" step="0.1" className="form-control" required value={quotaForm.quantityPerPerson} onChange={e => setQuotaForm({ ...quotaForm, quantityPerPerson: e.target.value })} /></div>
              <div className="form-group"><label>Maximum Per Household (Monthly)</label><input type="number" min="0.1" step="0.1" className="form-control" required value={quotaForm.maxPerHousehold} onChange={e => setQuotaForm({ ...quotaForm, maxPerHousehold: e.target.value })} /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowQuotaModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Quota Rule</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
