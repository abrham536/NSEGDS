import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { Globe, LogOut, Key, Menu, ShieldCheck, X, CheckCircle, AlertTriangle, Bell, CheckCheck } from 'lucide-react';
import api from '../api/client';
import { PasswordRequirements } from './PasswordRequirements';
import { validatePassword } from '../utils/passwordValidator';

export const AdminNavbar = ({ onToggleSidebar = () => {} }) => {
  const { user, logout, currentLanguage, changeLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const { t } = useTranslation();

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });
  const [submitting, setSubmitting] = useState(false);

  // In-App Notifications State (e.g. Zone Officer Forgot Password requests)
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const notifRef = useRef(null);

  const fetchNotifications = async () => {
    if (!user) return;
    try {
      const res = await api.get('/notifications?limit=15');
      if (res.data.success) {
        setNotifications(res.data.data.notifications || []);
        setUnreadCount(res.data.data.unreadCount || 0);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 15000);
    const onRefresh = () => fetchNotifications();
    window.addEventListener('notifications:refresh', onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('notifications:refresh', onRefresh);
    };
  }, [user?.id, user?._id]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMarkRead = async (id) => {
    setNotifications(prev => prev.map(n => (n._id === id ? { ...n, isRead: true } : n)));
    setUnreadCount(prev => Math.max(0, prev - 1));
    try {
      const res = await api.patch(`/notifications/${id}/read`);
      if (typeof res.data?.data?.unreadCount === 'number') {
        setUnreadCount(res.data.data.unreadCount);
      }
    } catch {
      fetchNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const toggleLanguage = () => {
    changeLanguage(currentLanguage === 'en' ? 'am' : 'en');
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setStatusMsg({ type: '', text: '' });

    if (newPassword !== confirmPassword) {
      setStatusMsg({ type: 'error', text: 'New password and confirm password do not match' });
      return;
    }

    const check = validatePassword(newPassword, user?.username);
    if (!check.isValid) {
      setStatusMsg({ type: 'error', text: check.message });
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.post('/auth/change-password', {
        currentPassword,
        newPassword
      });

      if (res.data.success) {
        setStatusMsg({ type: 'success', text: 'Password changed successfully!' });
        setTimeout(() => {
          setShowPasswordModal(false);
          setCurrentPassword('');
          setNewPassword('');
          setConfirmPassword('');
          setStatusMsg({ type: '', text: '' });
          if (user?.mustChangePassword) {
            const updatedUser = { ...user, mustChangePassword: false };
            localStorage.setItem('user', JSON.stringify(updatedUser));
          }
        }, 1500);
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.response?.data?.message || 'Failed to update password'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <header className="admin-top-header">
        <div className="header-brand">
          <button
            type="button"
            className="btn btn-secondary btn-sm mobile-menu-btn"
            onClick={onToggleSidebar}
            title="Open Admin Navigation"
            aria-label="Toggle navigation"
            style={{ background: '#1e293b', color: '#fff', border: '1px solid #334155' }}
          >
            <Menu size={18} />
          </button>

          <div className="admin-header-badge">
            <ShieldCheck size={20} />
          </div>

          <div className="header-title-box">
            <h1 style={{ color: '#f8fafc', fontSize: '1rem', fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentLanguage === 'am' ? 'የሥርዓት አስተዳደርና IT ኮንሶል' : 'System Administration & IT Governance Console'}
            </h1>
            <span
              className="header-subtitle"
              style={{ color: '#94a3b8', fontSize: '0.73rem', display: 'flex', alignItems: 'center', gap: '0.45rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              <span>{currentLanguage === 'am' ? 'የሰሜን ሸዋ ዞን' : 'North Shewa Zone'}</span>
              <span>•</span>
              <span style={{ color: '#10b981', fontWeight: 600 }}>
                {currentLanguage === 'am' ? '🔒 የማይቀየር የኦዲት መዝገብ ንቁ ነው' : '🔒 Tamper-Proof Audit Trail Active'}
              </span>
            </span>
          </div>
        </div>

        <div className="header-controls">
          {user && (
            <div className="notification-wrapper" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !showNotifMenu;
                  setShowNotifMenu(next);
                  if (next) fetchNotifications();
                }}
                className="btn btn-secondary btn-sm"
                title={isAm ? 'ማሳወቂያዎች' : 'Notifications'}
                aria-label="Notifications"
                style={{ position: 'relative', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155' }}
              >
                <Bell size={15} />
                {unreadCount > 0 && (
                  <span className="notification-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
                )}
              </button>

              {showNotifMenu && (
                <div className="notification-dropdown" style={{ width: '380px' }}>
                  <div style={{ padding: '0.8rem 1rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', gap: '0.5rem' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Bell size={14} color="#0284c7" />
                      {isAm ? `ማሳወቂያዎች (${unreadCount} ያልተነበቡ)` : `Notifications (${unreadCount} unread)`}
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '0.25rem 0.6rem', fontSize: '0.73rem', minHeight: '26px' }}
                      >
                        <CheckCheck size={13} /> {isAm ? 'ሁሉንም ተነብቧል በል' : 'Mark all read'}
                      </button>
                    )}
                  </div>

                  <div style={{ maxHeight: '360px', overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.83rem' }}>
                        {isAm ? 'ምንም ማሳወቂያ የለም።' : 'No notifications yet.'}
                      </div>
                    ) : (
                      notifications.map(n => (
                        <div
                          key={n._id}
                          onClick={() => !n.isRead && handleMarkRead(n._id)}
                          style={{
                            padding: '0.85rem 1rem',
                            borderBottom: '1px solid var(--border)',
                            borderLeft: n.isRead ? '3px solid transparent' : '3px solid #0284c7',
                            background: n.isRead ? '#ffffff' : '#f0f9ff',
                            cursor: n.isRead ? 'default' : 'pointer',
                            transition: 'background 0.15s ease'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                            <span className={`badge ${n.isRead ? 'badge-default' : 'badge-info'}`} style={{ fontSize: '0.67rem', letterSpacing: '0.02em' }}>
                              {n.type?.replace(/_/g, ' ').toUpperCase()}
                            </span>
                            <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                              {new Date(n.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.82rem', color: '#1e293b', lineHeight: 1.45, wordBreak: 'break-word' }}>
                            {n.message}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            onClick={toggleLanguage}
            className="btn btn-secondary btn-sm lang-toggle-btn"
            title="Switch Language / ቋንቋ ይቀይሩ"
            data-no-translate="true"
            style={{ background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155' }}
          >
            <Globe size={15} />
            <span className="lang-text">{currentLanguage === 'en' ? 'አማርኛ' : 'English'}</span>
          </button>

          {user && (
            <div className="header-user-section" style={{ borderLeft: '1px solid #334155' }}>
              <div className="header-user-info">
                <div className="user-name" style={{ color: '#f8fafc' }}>{user.fullName || user.username}</div>
                <div className="user-meta">
                  <span className="badge" style={{ background: '#0284c7', color: '#ffffff', fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {currentLanguage === 'am' ? 'የሥርዓት አስተዳዳሪ' : 'SYSTEM ADMIN'}
                  </span>
                </div>
              </div>

              <div className="header-action-buttons">
                <button
                  onClick={() => {
                    setShowPasswordModal(true);
                    setStatusMsg({ type: '', text: '' });
                    setCurrentPassword('');
                    setNewPassword('');
                    setConfirmPassword('');
                  }}
                  className="btn btn-secondary btn-sm"
                  title="Change Password"
                  aria-label="Change Password"
                  style={{ background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155' }}
                >
                  <Key size={15} />
                </button>

                <button
                  onClick={() => logout()}
                  className="btn btn-secondary btn-sm"
                  title="Sign Out"
                  aria-label="Sign Out"
                  style={{ background: '#334155', color: '#f87171', border: '1px solid #475569' }}
                >
                  <LogOut size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Change Password Modal */}
      {showPasswordModal && (
        <div className="modal-backdrop">
          <div className="modal" style={{ maxWidth: '440px', background: '#0f172a', color: '#f8fafc', border: '1px solid #334155' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid #334155' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Key size={18} color="#38bdf8" />
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: '#f8fafc' }}>
                  {isAm ? 'የአስተዳዳሪ የይለፍ ቃል ቀይር' : 'Change Admin Password'}
                </h3>
              </div>
              <button
                className="modal-close-btn"
                onClick={() => setShowPasswordModal(false)}
                disabled={submitting}
                style={{ color: '#94a3b8' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleChangePassword}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

                {statusMsg.text && (
                  <div
                    style={{
                      background: statusMsg.type === 'success' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                      border: `1px solid ${statusMsg.type === 'success' ? '#22c55e' : '#ef4444'}`,
                      color: statusMsg.type === 'success' ? '#86efac' : '#fca5a5',
                      padding: '0.75rem',
                      borderRadius: '6px',
                      fontSize: '0.85rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem'
                    }}
                  >
                    {statusMsg.type === 'success' ? <CheckCircle size={16} /> : <AlertTriangle size={16} />}
                    <span>{statusMsg.text}</span>
                  </div>
                )}

                <div className="form-group">
                  <label style={{ color: '#cbd5e1' }}>{isAm ? 'የአሁኑ የይለፍ ቃል' : 'Current Password'}</label>
                  <input
                    type="password"
                    className="form-control"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    disabled={submitting}
                    style={{ background: '#1e293b', color: '#fff', border: '1px solid #475569' }}
                  />
                </div>

                <div className="form-group">
                  <label style={{ color: '#cbd5e1' }}>{isAm ? 'አዲስ ጠንካራ የይለፍ ቃል' : 'New Secure Password'}</label>
                  <input
                    type="password"
                    className="form-control"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    disabled={submitting}
                    style={{ background: '#1e293b', color: '#fff', border: '1px solid #475569' }}
                  />
                </div>

                <PasswordRequirements password={newPassword} username={user?.username} />

                <div className="form-group">
                  <label style={{ color: '#cbd5e1' }}>{isAm ? 'አዲሱን የይለፍ ቃል ያረጋግጡ' : 'Confirm New Password'}</label>
                  <input
                    type="password"
                    className="form-control"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    disabled={submitting}
                    style={{ background: '#1e293b', color: '#fff', border: '1px solid #475569' }}
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ borderTop: '1px solid #334155' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowPasswordModal(false)}
                  disabled={submitting}
                  style={{ background: '#334155', color: '#e2e8f0', border: 'none' }}
                >
                  {isAm ? 'ሰርዝ' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting}
                  style={{ background: '#0284c7', border: 'none' }}
                >
                  {submitting
                    ? (isAm ? 'በመቀየር ላይ...' : 'Updating Password...')
                    : (isAm ? 'አዲስ የይለፍ ቃል አስቀምጥ' : 'Save New Password')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
