import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { Globe, LogOut, Key, MapPin, X, CheckCircle, AlertTriangle, Menu, Bell, CheckCheck, Calendar } from 'lucide-react';
import api from '../api/client';
import { PasswordRequirements } from './PasswordRequirements';
import { validatePassword } from '../utils/passwordValidator';
import { formatEthiopianDate } from '../utils/ethiopianDate';

export const Navbar = ({ onToggleSidebar = () => {} }) => {
  const { user, logout, currentLanguage, changeLanguage } = useAuth();
  const { t } = useTranslation();

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });
  const [submitting, setSubmitting] = useState(false);

  // In-App Notifications State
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
      // Fail quietly so header never breaks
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

  const ROLE_LABELS = {
    SYSTEM_ADMIN: currentLanguage === 'am' ? 'አስተዳዳሪ' : 'Admin',
    admin: currentLanguage === 'am' ? 'አስተዳዳሪ' : 'Admin',
    ZONE_EXPERT: currentLanguage === 'am' ? 'የዞን ኃላፊ' : 'Zone Officer',
    zone_officer: currentLanguage === 'am' ? 'የዞን ኃላፊ' : 'Zone Officer',
    WOREDA_OFFICER: currentLanguage === 'am' ? 'የወረዳ ኃላፊ' : 'Woreda Officer',
    woreda_officer: currentLanguage === 'am' ? 'የወረዳ ኃላፊ' : 'Woreda Officer',
    KEBELE_OFFICER: currentLanguage === 'am' ? 'የቀበሌ ኃላፊ' : 'Kebele Officer',
    kebele_officer: currentLanguage === 'am' ? 'የቀበሌ ኃላፊ' : 'Kebele Officer',
    distributer: currentLanguage === 'am' ? 'አከፋፋይ' : 'Distributer',
    DISTRIBUTER: currentLanguage === 'am' ? 'አከፋፋይ' : 'Distributer',
    STOREKEEPER: currentLanguage === 'am' ? 'አከፋፋይ' : 'Distributer',
    store_manager: currentLanguage === 'am' ? 'አከፋፋይ' : 'Distributer'
  };

  const getRoleLabel = (role) => ROLE_LABELS[role] || role;

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setStatusMsg({ type: '', text: '' });

    if (newPassword !== confirmPassword) {
      setStatusMsg({ type: 'error', text: 'New password and confirm password do not match' });
      return;
    }

    // Client-side rule check for immediate feedback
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
      <header className="top-header">
        <div className="header-brand">
          <button
            type="button"
            className="btn btn-secondary btn-sm mobile-menu-btn"
            onClick={onToggleSidebar}
            title="Open Navigation"
            aria-label="Toggle navigation"
          >
            <Menu size={18} />
          </button>

          <div className="header-logo-badge">
            NS
          </div>
          <div className="header-title-box">
            <h1>{t('systemTitle', 'Web-Based Essential Goods Distribution and Store Management System')}</h1>
            <span className="header-subtitle">
              {t('zoneName', 'North Shewa Zone')} • {t('amharaRegion', 'Amhara Region')}
            </span>
          </div>
        </div>

        <div className="header-controls">
          <span
            className="badge badge-info"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.35rem 0.65rem', fontSize: '0.74rem' }}
            title="Ethiopian Calendar Date"
          >
            <Calendar size={13} />
            {formatEthiopianDate(new Date(), currentLanguage)}
          </span>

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
                title="In-App Notifications"
                aria-label="Notifications"
                style={{ position: 'relative' }}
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
                      <Bell size={14} color="var(--primary)" />
                      {currentLanguage === 'am' ? `ማሳወቂያዎች (${unreadCount} ያልተነበቡ)` : `Notifications (${unreadCount} unread)`}
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '0.25rem 0.6rem', fontSize: '0.73rem', minHeight: '26px' }}
                      >
                        <CheckCheck size={13} /> {currentLanguage === 'am' ? 'ሁሉንም ተነብቧል በል' : 'Mark all read'}
                      </button>
                    )}
                  </div>

                  <div style={{ maxHeight: '360px', overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.83rem' }}>
                        {currentLanguage === 'am' ? 'ምንም ማሳወቂያ የለም።' : 'No workflow notifications yet.'}
                      </div>
                    ) : (
                      notifications.map(n => (
                        <div
                          key={n._id}
                          onClick={() => !n.isRead && handleMarkRead(n._id)}
                          style={{
                            padding: '0.85rem 1rem',
                            borderBottom: '1px solid var(--border)',
                            borderLeft: n.isRead ? '3px solid transparent' : '3px solid var(--primary)',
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
          >
            <Globe size={15} />
            <span className="lang-text">{currentLanguage === 'en' ? 'አማርኛ' : 'English'}</span>
          </button>

          {user && (
            <div className="header-user-section">
              <div className="header-user-info">
                <div className="user-name">{user.fullName}</div>
                <div className="user-meta">
                  <span className="badge badge-info">{getRoleLabel(user.role)}</span>
                  {user.location && (
                    <span className="user-location-text">
                      • <MapPin size={11} /> {user.location.name}
                    </span>
                  )}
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
                >
                  <Key size={15} />
                </button>

                <button
                  onClick={() => logout()}
                  className="btn btn-secondary btn-sm btn-logout"
                  title={t('nav.logout', 'Sign Out')}
                  aria-label="Sign Out"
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
          <div className="modal-content" style={{ maxWidth: '480px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Key size={18} color="#1e3a8a" />
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                  {currentLanguage === 'am' ? 'የይለፍ ቃል ቀይር' : 'Change Your Password'}
                </h3>
              </div>
              <button
                onClick={() => setShowPasswordModal(false)}
                className="btn btn-secondary btn-sm"
                style={{ padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            {statusMsg.text && (
              <div className={`alert ${statusMsg.type === 'success' ? 'alert-success' : 'alert-danger'}`} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                {statusMsg.type === 'success' ? <CheckCircle size={16} /> : <AlertTriangle size={16} />}
                <span>{statusMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword}>
              <div className="form-group">
                <label>{currentLanguage === 'am' ? 'የአሁኑ የይለፍ ቃል' : 'Current Password'}</label>
                <input
                  type="password"
                  className="form-control"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={currentLanguage === 'am' ? 'የአሁኑን የይለፍ ቃል ያስገቡ' : 'Enter current password'}
                  required
                />
              </div>

              <div className="form-group">
                <label>{currentLanguage === 'am' ? 'አዲስ የይለፍ ቃል' : 'New Password'}</label>
                <input
                  type="password"
                  className="form-control"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={currentLanguage === 'am' ? 'ጠንካራ አዲስ የይለፍ ቃል ያስገቡ' : 'Enter strong new password'}
                  required
                />
              </div>

              <PasswordRequirements password={newPassword} username={user?.username} />

              <div className="form-group" style={{ marginTop: '0.75rem' }}>
                <label>{currentLanguage === 'am' ? 'አዲሱን የይለፍ ቃል ያረጋግጡ' : 'Confirm New Password'}</label>
                <input
                  type="password"
                  className="form-control"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={currentLanguage === 'am' ? 'አዲሱን የይለፍ ቃል በድጋሚ ያስገቡ' : 'Confirm new password'}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.25rem' }}>
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="btn btn-secondary"
                  disabled={submitting}
                >
                  {currentLanguage === 'am' ? 'ሰርዝ' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting}
                >
                  {submitting
                    ? (currentLanguage === 'am' ? 'በመቀየር ላይ...' : 'Updating...')
                    : (currentLanguage === 'am' ? 'የይለፍ ቃል ቀይር' : 'Change Password')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
