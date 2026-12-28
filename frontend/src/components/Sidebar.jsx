import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Package,
  ArrowRightLeft,
  Users,
  Send,
  FileText,
  Bell,
  X,
  TrendingUp,
  Building2,
  UserCheck,
  Store
} from 'lucide-react';

export const Sidebar = ({ isOpen = false, onClose = () => {} }) => {
  const { user, hasRole, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const { t } = useTranslation();

  const handleLinkClick = () => {
    if (onClose) onClose();
  };

  const officeType = user?.location?.type || user?.locationId?.type || '';
  const isKebeleDistributer = hasRole('distributer') && officeType === 'kebele';

  return (
    <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''}`}>
      <div className="sidebar-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div
            style={{
              width: '28px',
              height: '28px',
              background: 'var(--primary)',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontWeight: 700,
              fontSize: '0.85rem'
            }}
          >
            NS
          </div>
          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-main)' }}>
            {isAm ? 'ማውጫ' : 'NAVIGATION'}
          </span>
        </div>

        <button
          className="btn btn-secondary btn-sm mobile-close-btn"
          onClick={onClose}
          aria-label="Close navigation"
          title="Close"
        >
          <X size={16} />
        </button>
      </div>

      <nav className="sidebar-nav">
        <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
          <LayoutDashboard size={18} />
          <span>{t('nav.dashboard', 'Live Dashboard')}</span>
        </NavLink>

        <div style={{ margin: '0.9rem 0.5rem 0.25rem', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.05em' }}>
          {isAm ? 'የሥራ ገጾች' : 'WORKSTATIONS'}
        </div>

        {hasRole('zone_officer') && (
          <NavLink to="/zone" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <TrendingUp size={18} color="#2563eb" />
            <span>{t('nav.zoneOfficer', 'Zone Officer')}</span>
          </NavLink>
        )}

        {hasRole('woreda_officer') && (
          <NavLink to="/woreda" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <Building2 size={18} color="#d97706" />
            <span>{t('nav.woredaOfficer', 'Woreda Officer')}</span>
          </NavLink>
        )}

        {hasRole('kebele_officer') && (
          <NavLink to="/kebele" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <UserCheck size={18} color="#16a34a" />
            <span>{t('nav.kebeleOfficer', 'Kebele Officer')}</span>
          </NavLink>
        )}

        {hasRole('distributer') && (
          <NavLink to="/store" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <Store size={18} color="#9333ea" />
            <span>{t('nav.distributer', 'Distributer Workstation')}</span>
          </NavLink>
        )}

        <div style={{ margin: '0.9rem 0.5rem 0.25rem', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.05em' }}>
          {isAm ? 'ሥራዎች' : 'OPERATIONS'}
        </div>

        <NavLink to="/inventory" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
          <Package size={18} />
          <span>{t('nav.inventory', 'Inventory & Stock Counts')}</span>
        </NavLink>

        <NavLink to="/requests" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
          <ArrowRightLeft size={18} />
          <span>{t('nav.supplyOrders', 'Goods Requests')}</span>
        </NavLink>

        {!hasRole('distributer') || isKebeleDistributer ? (
          <NavLink to="/beneficiaries" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <Users size={18} />
            <span>{t('nav.beneficiaries', 'Households & Members')}</span>
          </NavLink>
        ) : null}

        {(isKebeleDistributer || hasRole('kebele_officer', 'woreda_officer', 'zone_officer')) && (
          <NavLink to="/distribution" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <Send size={18} />
            <span>{t('nav.distribution', 'Distribution & Reversals')}</span>
          </NavLink>
        )}

        <NavLink to="/reports" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
          <FileText size={18} />
          <span>{t('nav.reports', 'Reports')}</span>
        </NavLink>

        <NavLink to="/alerts" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
          <Bell size={18} />
          <span>{t('nav.alerts', 'Alerts & Notifications')}</span>
        </NavLink>
      </nav>
    </aside>
  );
};
