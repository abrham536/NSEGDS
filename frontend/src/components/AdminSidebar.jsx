import React from 'react';
import { NavLink, useSearchParams, Link } from 'react-router-dom';
import { ShieldCheck, Users, MapPin, History, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const AdminSidebar = ({ isOpen = false, onClose = () => {} }) => {
  const { currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const [searchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') || 'zone';

  const handleLinkClick = () => {
    if (onClose) onClose();
  };

  const isTabActive = (tabName) => {
    return window.location.pathname === '/admin' && currentTab === tabName;
  };

  return (
    <aside className={`admin-sidebar ${isOpen ? 'sidebar-open' : ''}`}>
      <div className="admin-sidebar-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div className="admin-logo-badge">
            <ShieldCheck size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#f8fafc', letterSpacing: '0.02em' }}>
              {isAm ? 'የአስተዳዳሪ ኮንሶል' : 'ADMIN CONSOLE'}
            </div>
            <div style={{ fontSize: '0.7rem', color: '#38bdf8', fontWeight: 600 }}>
              {isAm ? 'የዞን ማስጀመሪያና የኦዲት መዝገብ' : 'Zone Bootstrap & Audit Log'}
            </div>
          </div>
        </div>

        <button
          className="btn btn-secondary btn-sm mobile-close-btn"
          onClick={onClose}
          aria-label="Close navigation"
          title="Close"
          style={{ background: '#334155', color: '#fff', border: 'none' }}
        >
          <X size={16} />
        </button>
      </div>

      <nav className="admin-sidebar-nav">
        <div className="admin-section-label">
          {isAm ? 'የሥርዓት አስተዳደር' : 'SYSTEM GOVERNANCE'}
        </div>

        <Link
          to="/admin?tab=zone"
          className={`admin-nav-link ${isTabActive('zone') ? 'active' : ''}`}
          onClick={handleLinkClick}
        >
          <MapPin size={17} />
          <span>{isAm ? 'የዞን ማስጀመሪያ' : 'Zone Bootstrap'}</span>
        </Link>

        <Link
          to="/admin?tab=users"
          className={`admin-nav-link ${isTabActive('users') ? 'active' : ''}`}
          onClick={handleLinkClick}
        >
          <Users size={17} />
          <span>{isAm ? 'የዞን ኃላፊዎች መልሶ ማግኛ' : 'Zone Officer Recovery'}</span>
        </Link>

        <div className="admin-section-label">
          {isAm ? 'ተጠያቂነት' : 'ACCOUNTABILITY'}
        </div>

        <NavLink
          to="/admin/audit-logs"
          className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}
          onClick={handleLinkClick}
        >
          <History size={17} />
          <span>{isAm ? 'የማይቀየር የኦዲት መዝገብ' : 'Immutable Audit Log'}</span>
        </NavLink>
      </nav>
    </aside>
  );
};
