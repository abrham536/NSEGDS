import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import api from '../api/client';
import { Link } from 'react-router-dom';
import {
  Package,
  Users,
  ArrowRightLeft,
  AlertTriangle,
  CheckCircle,
  Clock,
  ArrowUpRight,
  TrendingUp,
  Building2,
  UserCheck,
  Store,
  FileText,
  Sparkles,
  Calendar
} from 'lucide-react';
import { HorizontalBarChart, DonutStatusChart } from '../components/AnalyticsCharts';

export const DashboardPage = () => {
  const { user, hasRole } = useAuth();
  const { t, i18n } = useTranslation();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchSummary = async () => {
    try {
      const res = await api.get('/dashboard/summary');
      if (res.data.success) {
        setSummary(res.data.data);
      }
    } catch {
      setError('Failed to load live dashboard metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const handleDismissAlert = async (id) => {
    try {
      await api.patch(`/alerts/${id}/dismiss`);
      fetchSummary();
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return <div style={{ padding: '2rem', textAlign: 'center' }}>Loading live ledger dashboard...</div>;
  }

  if (error) {
    return <div style={{ padding: '2rem', color: 'var(--danger)' }}>{error}</div>;
  }

  const metrics = summary?.metrics;
  const maxStock = Math.max(1, ...(metrics?.totalStockByGoods?.map(g => g.quantity) || [1]));
  const ethDate = summary?.ethiopianDate;
  const ordersByStatus = metrics?.ordersByStatus || {};

  const workstations = [
    {
      to: '/zone',
      show: hasRole('zone_officer'),
      step: '1. Zone Level',
      title: 'Zone Officer',
      desc: 'Woredas, goods & quota rules, approve Woreda orders, Zone min stock',
      bg: '#eff6ff',
      border: '#bfdbfe',
      color: '#1e3a8a',
      icon: TrendingUp
    },
    {
      to: '/woreda',
      show: hasRole('woreda_officer'),
      step: '2. Woreda Level',
      title: 'Woreda Officer',
      desc: 'Order from Zone, approve Kebele orders, verify/return households',
      bg: '#fffbeb',
      border: '#fde68a',
      color: '#92400e',
      icon: Building2
    },
    {
      to: '/kebele',
      show: hasRole('kebele_officer'),
      step: '3. Kebele Level',
      title: 'Kebele Officer',
      desc: 'Register households & members, order from Woreda, approve reversals',
      bg: '#f0fdf4',
      border: '#bbf7d0',
      color: '#166534',
      icon: UserCheck
    },
    {
      to: '/store',
      show: hasRole('distributer'),
      step: '4. Physical Store',
      title: 'Distributer Workstation',
      desc: 'FEFO dispatch & receipt, physical stock count, Kebele counter handover',
      bg: '#faf5ff',
      border: '#e9d5ff',
      color: '#6b21a8',
      icon: Store
    }
  ].filter(w => w.show);

  return (
    <div>
      {/* Hero Banner */}
      <div className="hero-banner">
        <div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
            <span className="hero-pill">
              <Sparkles size={13} /> {summary?.userOffice || 'North Shewa Zone'}
            </span>
            <span className="hero-pill">
              <Calendar size={13} /> EC Period: {summary?.currentPeriod}
              {ethDate ? ` (${i18n.language === 'am' ? ethDate.formattedAm : ethDate.formattedEn})` : ''}
            </span>
            <span className="hero-pill">Read-Only Live Ledger (BR-22)</span>
          </div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.25rem' }}>
            {t('dashboard.welcome', 'Welcome back')}, {user?.fullName}
          </h2>
          <p style={{ fontSize: '0.88rem', color: '#dbeafe' }}>
            {t('dashboard.subtitle', 'Essential Goods Distribution & Inventory Control • North Shewa Zone Administration')}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          <Link to="/requests" className="btn" style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.28)' }}>
            <ArrowRightLeft size={15} />
            Supply Orders
          </Link>
          <Link to="/reports" className="btn" style={{ background: '#ffffff', color: '#1e3a8a', fontWeight: 700 }}>
            <FileText size={15} />
            Reports
          </Link>
        </div>
      </div>

      {/* Role Workstation Cards */}
      {workstations.length > 0 && (
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.65rem' }}>
            Your Active Workstation
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.85rem' }}>
            {workstations.map(w => {
              const Icon = w.icon;
              return (
                <Link
                  key={w.to}
                  to={w.to}
                  className="card card-interactive"
                  style={{ padding: '1rem', background: w.bg, border: `1px solid ${w.border}`, textDecoration: 'none', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, color: w.color, textTransform: 'uppercase' }}>{w.step}</span>
                    <Icon size={17} color={w.color} />
                  </div>
                  <div style={{ fontWeight: 700, color: w.color, fontSize: '1rem' }}>{w.title}</div>
                  <span style={{ fontSize: '0.78rem', color: '#475569', lineHeight: 1.35 }}>{w.desc}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* BR-22 KPI Cards */}
      <div className="grid-cards">
        <Link to="/beneficiaries" className="card card-interactive" style={{ textDecoration: 'none' }}>
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Households</span>
            <Users size={16} color="var(--primary-light)" />
          </div>
          <div className="card-value">{metrics?.totalBeneficiaries || 0}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--success)', marginTop: '0.35rem', fontWeight: 600 }}>
            {metrics?.verifiedBeneficiaries || 0} Verified • {metrics?.beneficiaryStatusBreakdown?.registered || 0} Pending • {metrics?.beneficiaryStatusBreakdown?.returned || 0} Returned
          </div>
        </Link>

        <Link to="/requests" className="card card-interactive" style={{ textDecoration: 'none' }}>
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Supply Orders</span>
            <Clock size={16} color="var(--warning)" />
          </div>
          <div className="card-value">{ordersByStatus.pending || 0}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            Pending • {ordersByStatus.approved || 0} Approved • {ordersByStatus.dispatched || 0} Dispatched
          </div>
        </Link>

        <Link to="/distribution" className="card card-interactive" style={{ textDecoration: 'none' }}>
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Month Distributions</span>
            <CheckCircle size={16} color="var(--success)" />
          </div>
          <div className="card-value">{metrics?.monthlyDistributionsCount || 0}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            EC {summary?.currentPeriod} ({metrics?.monthlyReversedCount || 0} reversed)
          </div>
        </Link>

        <Link to="/inventory" className="card card-interactive" style={{ textDecoration: 'none' }}>
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Shortages &amp; Variances</span>
            <AlertTriangle size={16} color="#d97706" />
          </div>
          <div className="card-value" style={{ color: (metrics?.shortagesCount || 0) + (metrics?.openStockVariancesCount || 0) > 0 ? '#d97706' : 'var(--text-main)' }}>
            {(metrics?.shortagesCount || 0) + (metrics?.openStockVariancesCount || 0)}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            {metrics?.shortagesCount || 0} order shortages • {metrics?.openStockVariancesCount || 0} open counts
          </div>
        </Link>

        <Link to="/inventory" className="card card-interactive" style={{ textDecoration: 'none' }}>
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Expiring (&le; 30 Days)</span>
            <Package size={16} color="var(--danger)" />
          </div>
          <div className="card-value" style={{ color: metrics?.expiringSoonCount > 0 ? 'var(--danger)' : 'var(--text-main)' }}>
            {metrics?.expiringSoonCount || 0}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            {metrics?.activeAlertsCount || 0} active unread alerts
          </div>
        </Link>

        {metrics?.monthlyAdjustmentsAndWriteOffs && (
          <Link to="/inventory" className="card card-interactive" style={{ textDecoration: 'none' }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Adjustments &amp; Write-Offs</span>
              <AlertTriangle size={16} color="#7c3aed" />
            </div>
            <div className="card-value">
              {metrics.monthlyAdjustmentsAndWriteOffs.totalCount}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
              Qty: {metrics.monthlyAdjustmentsAndWriteOffs.totalQuantity} ({metrics.monthlyAdjustmentsAndWriteOffs.adjustmentsCount} adj • {metrics.monthlyAdjustmentsAndWriteOffs.writeOffsCount} write-off • {metrics.pendingAdjustmentRequestsCount || 0} pending)
            </div>
          </Link>
        )}
      </div>

      {/* Analytics Charts Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
        <HorizontalBarChart
          title="Live Unexpired Stock by Commodity"
          subtitle="Aggregated directly from FEFO Inventory batches in your scope"
          items={(metrics?.totalStockByGoods || []).map((g, idx) => ({
            label: g.name,
            value: g.quantity,
            unit: g.unit,
            color: ['#1e3a8a', '#0284c7', '#16a34a', '#d97706'][idx % 4]
          }))}
        />

        <DonutStatusChart
          title="Households by Verification Status"
          subtitle="Live Household Registry Breakdown"
          segments={[
            { label: 'Verified', value: metrics?.beneficiaryStatusBreakdown?.verified ?? 0, color: '#16a34a' },
            { label: 'Registered (Pending)', value: metrics?.beneficiaryStatusBreakdown?.registered ?? 0, color: '#f59e0b' },
            { label: 'Returned', value: metrics?.beneficiaryStatusBreakdown?.returned ?? 0, color: '#ea580c' },
            { label: 'Suspended', value: metrics?.beneficiaryStatusBreakdown?.suspended ?? 0, color: '#dc2626' }
          ]}
        />
      </div>

      {/* Stock by Woreda Table (BR-22) */}
      {metrics?.stockByWoreda && metrics.stockByWoreda.length > 0 && (
        <div className="table-container" style={{ marginBottom: '1.5rem' }}>
          <div style={{ padding: '0.85rem 1rem', background: '#fff', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Stock by Woreda (Woreda + Kebele Stores)</h4>
            <Link to="/inventory" style={{ fontSize: '0.82rem', color: 'var(--primary-light)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '2px' }}>
              View Inventory <ArrowUpRight size={14} />
            </Link>
          </div>
          <table>
            <thead>
              <tr>
                <th>Woreda Code</th>
                <th>Woreda Name</th>
                <th>Woreda Store Stock</th>
                <th>Kebele Stores Stock</th>
                <th>Total Stock</th>
              </tr>
            </thead>
            <tbody>
              {metrics.stockByWoreda.filter(w => w.totalStock > 0).slice(0, 15).map(w => (
                <tr key={w.woredaId}>
                  <td><strong>{w.code}</strong></td>
                  <td>{w.name}</td>
                  <td>{w.woredaStoreStock.toLocaleString()}</td>
                  <td>{w.kebelesStock.toLocaleString()}</td>
                  <td><strong>{w.totalStock.toLocaleString()}</strong></td>
                </tr>
              ))}
              {metrics.stockByWoreda.every(w => w.totalStock === 0) && (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No stock currently held at Woreda/Kebele stores yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Stock by Commodity Cards */}
      <div style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Package size={18} color="var(--primary)" />
            Available Unexpired Stock in Office Scope
          </h3>
          <Link to="/inventory" style={{ fontSize: '0.82rem', color: 'var(--primary-light)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '2px' }}>
            Manage Inventory <ArrowUpRight size={14} />
          </Link>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '1rem' }}>
          {metrics?.totalStockByGoods && metrics.totalStockByGoods.length > 0 ? (
            metrics.totalStockByGoods.map((g, idx) => {
              const pct = Math.min(100, Math.round((g.quantity / maxStock) * 100));
              return (
                <div key={idx} className="card" style={{ borderTop: '3px solid var(--primary-light)' }}>
                  <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a' }}>{g.name}</div>
                  {g.nameAm && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{g.nameAm}</div>}
                  <div style={{ fontSize: '1.55rem', fontWeight: 800, color: 'var(--primary)', marginTop: '0.45rem' }}>
                    {g.quantity.toLocaleString()} <span style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-muted)' }}>{g.unit}</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%`, background: 'var(--primary-light)' }} />
                  </div>
                </div>
              );
            })
          ) : (
            <div className="card" style={{ gridColumn: '1 / -1', textAlign: 'center', color: 'var(--text-muted)' }}>
              No active stock currently held in this office scope.
            </div>
          )}
        </div>
      </div>

      {/* Recent Alert Notifications */}
      {summary?.recentAlerts && summary.recentAlerts.length > 0 && (
        <div className="table-container" style={{ marginBottom: '1.5rem' }}>
          <div style={{ padding: '0.85rem 1rem', background: '#fff', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <AlertTriangle size={16} />
              Attention Needed — Active Alert Notifications
            </h4>
            <Link to="/alerts" style={{ fontSize: '0.82rem', color: 'var(--primary-light)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '2px' }}>
              View all <ArrowUpRight size={14} />
            </Link>
          </div>
          <table>
            <thead>
              <tr>
                <th>Type</th>
                <th>Office</th>
                <th>Message</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {summary.recentAlerts.map(a => (
                <tr key={a._id}>
                  <td><span className="badge badge-danger">{a.type?.replace(/_/g, ' ').toUpperCase()}</span></td>
                  <td><strong>{a.locationId?.name || 'System'}</strong></td>
                  <td>{a.message}</td>
                  <td>{new Date(a.createdAt).toLocaleDateString()}</td>
                  <td>
                    <button onClick={() => handleDismissAlert(a._id)} className="btn btn-secondary btn-sm">Dismiss</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
