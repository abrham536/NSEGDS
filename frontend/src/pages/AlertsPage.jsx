import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import api from '../api/client';
import {
  Bell,
  AlertTriangle,
  RefreshCw,
  CheckCircle,
  Clock,
  Layers,
  Sliders,
  X
} from 'lucide-react';

export const AlertsPage = () => {
  const { user, hasRole, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const { t } = useTranslation();

  const isOfficer = hasRole('zone_officer', 'woreda_officer', 'kebele_officer');
  const userLocationId = (user?.location?._id || user?.locationId?._id || user?.locationId || '').toString();

  const [alerts, setAlerts] = useState([]);
  const [goodsList, setGoodsList] = useState([]);
  const [stockLevels, setStockLevels] = useState([]);
  const [filterType, setFilterType] = useState('');
  const [showDismissed, setShowDismissed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [showThresholdModal, setShowThresholdModal] = useState(false);
  const [thresholdForm, setThresholdForm] = useState({ goodsId: '', minLevel: '' });
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const fetchAlerts = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const params = {};
      if (filterType) params.type = filterType;
      params.isDismissed = showDismissed;

      const [res, lvlRes, gRes] = await Promise.all([
        api.get('/alerts', { params }),
        api.get('/inventory/levels').catch(() => ({ data: { success: false } })),
        api.get('/goods').catch(() => ({ data: { success: false } }))
      ]);
      if (res.data.success) {
        setAlerts(res.data.data || []);
      }
      if (lvlRes.data.success) {
        setStockLevels(lvlRes.data.data || []);
      }
      if (gRes.data.success) {
        setGoodsList(gRes.data.data || []);
      }
    } catch {
      setErrorMsg(isAm ? 'ማንቂያዎችን መጫን አልተቻለም' : 'Failed to load system alerts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
  }, [filterType, showDismissed]);

  const handleDismiss = async (id) => {
    try {
      setErrorMsg('');
      await api.patch(`/alerts/${id}/dismiss`);
      setAlerts(prev => prev.filter(a => a._id !== id));
    } catch {
      setErrorMsg(isAm ? 'ማንቂያውን ማሰናበት አልተቻለም' : 'Failed to dismiss alert');
    }
  };

  const handleTriggerScan = async () => {
    try {
      setScanning(true);
      setMessage('');
      setErrorMsg('');
      const res = await api.post('/alerts/scan');
      if (res.data.success) {
        setMessage(
          isAm
            ? `ፍተሻ ተጠናቅቋል። ${res.data.data.newAlertsGenerated} አዲስ ማንቂያ(ዎች) ተገኝተዋል።`
            : `Scan completed. ${res.data.data.newAlertsGenerated} new alert(s) generated.`
        );
        fetchAlerts();
      }
    } catch {
      setErrorMsg(isAm ? 'ፍተሻውን ማስኬድ አልተቻለም' : 'Failed to run alert scan');
    } finally {
      setScanning(false);
    }
  };

  const handleSaveThreshold = async (e) => {
    e.preventDefault();
    setMessage('');
    setErrorMsg('');
    const minVal = Number(thresholdForm.minLevel);
    if (!thresholdForm.goodsId || !Number.isFinite(minVal) || minVal < 0) {
      setErrorMsg(isAm ? 'እባክዎ እቃ እና ትክክለኛ ዝቅተኛ ገደብ ያስገቡ።' : 'Please select an item and enter a valid minimum limit.');
      return;
    }
    try {
      const res = await api.post('/inventory/levels', {
        locationId: userLocationId,
        goodsId: thresholdForm.goodsId,
        minLevel: minVal
      });
      if (res.data.success) {
        setMessage(isAm ? 'ዝቅተኛ የክምችት ገደብ ተቀምጧል።' : 'Low stock limit saved.');
        setShowThresholdModal(false);
        setThresholdForm({ goodsId: '', minLevel: '' });
        fetchAlerts();
      }
    } catch {
      setErrorMsg(isAm ? 'ዝቅተኛ የክምችት ገደብ ማስቀመጥ አልተቻለም።' : 'Failed to save low stock limit.');
    }
  };

  const getAlertIcon = (type) => {
    switch (type) {
      case 'low_stock': return <Layers size={18} color="var(--danger)" />;
      case 'expiring': return <Clock size={18} color="#d97706" />;
      default: return <Bell size={18} color="var(--primary)" />;
    }
  };

  const getAlertBadgeClass = (type) => (type === 'expiring' ? 'badge-warning' : 'badge-danger');

  const getAlertLabel = (type) => {
    if (type === 'expiring') return isAm ? 'የማብቂያ ቀን' : 'EXPIRY DATE';
    if (type === 'low_stock') return isAm ? 'ዝቅተኛ ክምችት' : 'LOW STOCK';
    return type?.replace(/_/g, ' ').toUpperCase();
  };

  const ownLevels = stockLevels.filter(
    sl => (sl.locationId?._id || sl.locationId)?.toString() === userLocationId
  );

  return (
    <div>
      <div className="page-header-banner">
        <div>
          <h2 style={{ fontSize: '1.3rem', fontWeight: 700 }}>
            {t('alerts.title', isAm ? 'ማንቂያዎች' : 'Alerts')}
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            {isAm
              ? 'የእቃዎች የማብቂያ ቀን እና በመጋዘን ውስጥ ያለው ዝቅተኛ የክምችት እጥረት ማንቂያዎች'
              : 'Alerts for goods expiry dates and low stock shortages in store (using your configured thresholds)'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {isOfficer && (
            <button
              type="button"
              onClick={() => setShowThresholdModal(true)}
              className="btn btn-secondary"
            >
              <Sliders size={16} />
              {isAm ? 'ዝቅተኛ የክምችት ገደብ' : 'Set Low Stock Limit'}
            </button>
          )}
          {hasRole('zone_officer') && (
            <button
              onClick={handleTriggerScan}
              disabled={scanning}
              className="btn btn-primary"
            >
              <RefreshCw size={16} className={scanning ? 'animate-spin' : ''} />
              {scanning ? t('alerts.scanning', isAm ? 'በመፈተሽ ላይ...' : 'Scanning...') : t('alerts.triggerScan', isAm ? 'ፍተሻ አሁን አሂድ' : 'Scan Now')}
            </button>
          )}
        </div>
      </div>

      {message && (
        <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}>
          <CheckCircle size={18} />
          <span>{message}</span>
        </div>
      )}
      {errorMsg && (
        <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
          <AlertTriangle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter bar */}
      <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: '8px', padding: '1rem', marginBottom: '1.25rem', display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <select
          className="form-control"
          style={{ width: 'auto', minWidth: '200px' }}
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
        >
          <option value="">{isAm ? 'ሁሉም ማንቂያዎች' : 'All Alerts'}</option>
          <option value="expiring">{isAm ? 'የእቃዎች የማብቂያ ቀን' : 'Expiry Date of Goods'}</option>
          <option value="low_stock">{isAm ? 'ዝቅተኛ ክምችት (የመጋዘን እጥረት)' : 'Low Stock (Store Shortage)'}</option>
        </select>

        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={showDismissed}
            onChange={(e) => setShowDismissed(e.target.checked)}
          />
          {t('alerts.showDismissed', isAm ? 'የተሰናበቱ ማንቂያዎችን አሳይ' : 'Show Dismissed Alerts')}
        </label>
      </div>

      {ownLevels.length > 0 && (
        <div className="card" style={{ marginBottom: '1.25rem', padding: '0.85rem 1rem' }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.45rem', color: 'var(--text-main)' }}>
            {isAm ? 'የተቀመጡ ዝቅተኛ የክምችት ገደቦች' : 'Configured Low Stock Limits'}
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            {ownLevels.map(sl => (
              <span
                key={sl._id}
                style={{
                  fontSize: '0.8rem',
                  padding: '0.3rem 0.65rem',
                  background: '#f8fafc',
                  border: '1px solid var(--border)',
                  borderRadius: '6px'
                }}
              >
                <strong>{isAm ? (sl.goodsId?.nameAm || sl.goodsId?.name) : sl.goodsId?.name}:</strong>{' '}
                {sl.minLevel} {sl.goodsId?.unit}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Alerts Table */}
      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th style={{ width: '50px' }}></th>
              <th>{t('alerts.category', 'Category')}</th>
              <th>{t('alerts.office', 'Office')}</th>
              <th>{t('alerts.description', 'Description / Details')}</th>
              <th>{t('alerts.date', 'Date')}</th>
              <th>{t('alerts.action', 'Action')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="6" style={{ textAlign: 'center', padding: '2rem' }}>{t('alerts.loading', 'Loading alerts...')}</td></tr>
            ) : alerts.length === 0 ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                  <CheckCircle size={32} color="var(--success)" style={{ margin: '0 auto 0.5rem', display: 'block' }} />
                  {t('alerts.empty', 'No active warnings! All stocks, transfers, and quotas are within healthy operational thresholds.')}
                </td>
              </tr>
            ) : (
              alerts.map(a => (
                <tr key={a._id}>
                  <td>{getAlertIcon(a.type)}</td>
                  <td>
                    <span className={`badge ${getAlertBadgeClass(a.type)}`}>
                      {getAlertLabel(a.type)}
                    </span>
                  </td>
                  <td><strong>{a.locationId?.name || 'System-Wide'}</strong></td>
                  <td style={{ maxWidth: '450px' }}>{a.message}</td>
                  <td>{new Date(a.alertDate || a.createdAt).toLocaleDateString()}</td>
                  <td>
                    {!a.isDismissed && (
                      <button
                        onClick={() => handleDismiss(a._id)}
                        className="btn btn-secondary btn-sm"
                      >
                        {t('alerts.dismiss', 'Dismiss')}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {showThresholdModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <h3>{isAm ? 'ዝቅተኛ የክምችት ገደብ ያዘጋጁ' : 'Set Low Stock Limit'}</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowThresholdModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveThreshold}>
              <div className="form-group">
                <label>{isAm ? 'እቃ' : 'Item'}</label>
                <select
                  className="form-control"
                  required
                  value={thresholdForm.goodsId}
                  onChange={e => setThresholdForm({ ...thresholdForm, goodsId: e.target.value })}
                >
                  <option value="">{isAm ? 'እቃ ይምረጡ...' : 'Select Item...'}</option>
                  {goodsList.map(g => (
                    <option key={g._id} value={g._id}>
                      {isAm ? (g.nameAm || g.name) : g.name} ({g.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>{isAm ? 'ዝቅተኛ ማንቂያ ገደብ' : 'Minimum Stock Threshold'}</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="form-control"
                  required
                  value={thresholdForm.minLevel}
                  onChange={e => setThresholdForm({ ...thresholdForm, minLevel: e.target.value })}
                  placeholder={isAm ? 'ለምሳሌ፡ 100' : 'e.g. 100'}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowThresholdModal(false)}>
                  {isAm ? 'ሰርዝ' : 'Cancel'}
                </button>
                <button type="submit" className="btn btn-primary">
                  {isAm ? 'ገደብ አስቀምጥ' : 'Save Limit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
