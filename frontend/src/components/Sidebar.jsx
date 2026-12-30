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
  const isZoneDistributer = hasRole('distributer') && officeType === 'zone';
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
        {!hasRole('distributer', 'zone_officer', 'woreda_officer', 'kebele_officer') && (
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <LayoutDashboard size={18} />
            <span>{t('nav.dashboard', 'Live Dashboard')}</span>
          </NavLink>
        )}

        <div style={{ margin: '0.9rem 0.5rem 0.25rem', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.05em' }}>
          {isAm ? 'የሥራ ገጾች' : 'WORKSTATIONS'}
        </div>

        {hasRole('zone_officer') && (
          <NavLink to="/zone" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <TrendingUp size={18} color="#2563eb" />
            <span>{t('nav.zoneOfficer', isAm ? 'መነሻ' : 'Home')}</span>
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
          <span>{t('nav.inventory', isAm ? 'የመጋዘን አስተዳደር' : 'Store Management')}</span>
        </NavLink>

        <NavLink to="/requests" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
          <ArrowRightLeft size={18} />
          <span>{t('nav.supplyOrders', isAm ? 'መላኪያዎች' : 'Deliveries')}</span>
        </NavLink>

        {isZoneDistributer && (
          <NavLink to="/staff" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <Users size={18} />
            <span>{t('nav.staff', isAm ? 'ሰራተኞች' : 'Staff')}</span>
          </NavLink>
        )}

        {!hasRole('distributer', 'zone_officer') && (
          <NavLink to="/beneficiaries" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <Users size={18} />
            <span>{t('nav.beneficiaries', 'Households')}</span>
          </NavLink>
        )}

        {(isKebeleDistributer || hasRole('kebele_officer', 'woreda_officer')) && (
          <NavLink to="/distribution" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <Send size={18} />
            <span>{t('nav.distribution', 'Give Goods')}</span>
          </NavLink>
        )}

        {!hasRole('distributer') && (
          <NavLink to="/reports" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
            <FileText size={18} />
            <span>{t('nav.reports', 'Reports')}</span>
          </NavLink>
        )}

        <NavLink to="/alerts" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleLinkClick}>
          <Bell size={18} />
          <span>{t('nav.alerts', 'Alerts')}</span>
        </NavLink>
      </nav>
    </aside>
  );
};
