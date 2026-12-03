import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { Globe, LogOut, Key, MapPin, X, CheckCircle, AlertTriangle, Menu, ShieldAlert, Bell, CheckCheck, Calendar } from 'lucide-react';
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

  // Mandatory forced password reset on first login with temporary password
  useEffect(() => {
    if (user?.mustChangePassword) {
      setShowPasswordModal(true);
    }
  }, [user]);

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
    const timer = setInterval(fetchNotifications, 60000);
    return () => clearInterval(timer);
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
    try {
      await api.patch(`/notifications/${id}/read`);
      setNotifications(prev => prev.map(n => (n._id === id ? { ...n, isRead: true } : n)));
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch {
      // ignore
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
    SYSTEM_ADMIN: 'Admin',
    admin: 'Admin',
    ZONE_EXPERT: 'Zone Officer',
    zone_officer: 'Zone Officer',
    WOREDA_OFFICER: 'Woreda Officer',
    woreda_officer: 'Woreda Officer',
    KEBELE_OFFICER: 'Kebele Officer',
    kebele_officer: 'Kebele Officer',
    distributer: 'Distributer',
    DISTRIBUTER: 'Distributer',
    STOREKEEPER: 'Distributer',
    store_manager: 'Distributer'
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
            window.location.reload();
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
            <h1>{t('systemTitle', 'Essential Goods Distribution System')}</h1>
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
                <div className="notification-dropdown">
                  <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem', minHeight: '26px' }}
                      >
                        <CheckCheck size={13} /> Mark all read
                      </button>
                    )}
                  </div>

                  <div style={{ maxHeight: '320px', overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: '1.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        No workflow notifications yet.
                      </div>
                    ) : (
                      notifications.map(n => (
                        <div
                          key={n._id}
                          onClick={() => !n.isRead && handleMarkRead(n._id)}
                          style={{
                            padding: '0.75rem 1rem',
                            borderBottom: '1px solid var(--border)',
                            background: n.isRead ? '#ffffff' : '#eff6ff',
                            cursor: n.isRead ? 'default' : 'pointer',
                            transition: 'background 0.15s ease'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem' }}>
                            <span className={`badge ${n.isRead ? 'badge-default' : 'badge-info'}`} style={{ fontSize: '0.68rem' }}>
                              {n.type?.replace(/_/g, ' ').toUpperCase()}
                            </span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                              {new Date(n.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.8rem', color: '#1e293b', lineHeight: 1.35 }}>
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
                  onClick={logout}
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
                  {user?.mustChangePassword
                    ? (currentLanguage === 'am' ? 'የግዴታ የይለፍ ቃል መቀየር' : 'Mandatory Password Reset')
                    : (currentLanguage === 'am' ? 'የይለፍ ቃል ቀይር' : 'Change Your Password')}
                </h3>
              </div>
              {!user?.mustChangePassword && (
                <button
                  onClick={() => setShowPasswordModal(false)}
                  className="btn btn-secondary btn-sm"
                  style={{ padding: '4px' }}
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {user?.mustChangePassword && (
              <div style={{ background: '#fef3c7', border: '1px solid #fde68a', color: '#92400e', padding: '0.75rem', borderRadius: '6px', fontSize: '0.84rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>{currentLanguage === 'am' ? 'የደህንነት ማስጠንቀቂያ:' : 'Security Policy Requirement:'}</strong>{' '}
                  {currentLanguage === 'am'
                    ? 'አካውንትዎ በጊዜያዊ የይለፍ ቃል የተዘጋጀ በመሆኑ፣ ስርዓቱን ለመጠቀም አዲስ የግል የይለፍ ቃል ማዘጋጀት ግዴታ ነው።'
                    : 'Your account was initialized with a temporary password. You must set a new personal password before proceeding.'}
                </div>
              </div>
            )}

            {statusMsg.text && (
              <div className={`alert ${statusMsg.type === 'success' ? 'alert-success' : 'alert-danger'}`} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                {statusMsg.type === 'success' ? <CheckCircle size={16} /> : <AlertTriangle size={16} />}
                <span>{statusMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword}>
              <div className="form-group">
                <label>Current Password</label>
                <input
                  type="password"
                  className="form-control"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  required
                />
              </div>

              <div className="form-group">
                <label>New Password</label>
                <input
                  type="password"
                  className="form-control"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter strong new password"
                  required
                />
              </div>

              <PasswordRequirements password={newPassword} username={user?.username} />

              <div className="form-group" style={{ marginTop: '0.75rem' }}>
                <label>Confirm New Password</label>
                <input
                  type="password"
                  className="form-control"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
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
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting}
                >
                  {submitting ? 'Updating...' : 'Change Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
