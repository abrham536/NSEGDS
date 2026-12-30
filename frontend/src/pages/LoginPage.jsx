import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import api from '../api/client';
import { extractApiErrorMessage } from '../utils/formValidators';
import { Lock, User, AlertCircle, ArrowRight, Globe, ShieldCheck, Building2, ShieldAlert, Eye, EyeOff, Key, X, CheckCircle } from 'lucide-react';

export const LoginPage = () => {
  const { login, logout, currentLanguage, changeLanguage } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Mode: 'ops' (Civil Service Operations) | 'admin' (System Administration)
  const [loginMode, setLoginMode] = useState('ops');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Forgot Password modal state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotStatus, setForgotStatus] = useState({ type: '', text: '' });
  const [forgotSubmitting, setForgotSubmitting] = useState(false);

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotStatus({ type: '', text: '' });
    try {
      setForgotSubmitting(true);
      const res = await api.post('/auth/forgot-password', {
        identifier: forgotIdentifier.trim(),
        note: forgotNote.trim()
      });
      if (res.data.success) {
        setForgotStatus({
          type: 'success',
          text: res.data.message || 'Password reset request sent to the supervising authority who added you.'
        });
        setForgotIdentifier('');
        setForgotNote('');
      }
    } catch (err) {
      setForgotStatus({
        type: 'error',
        text: extractApiErrorMessage(err, 'Failed to send password reset request')
      });
    } finally {
      setForgotSubmitting(false);
    }
  };

  const showDemoCredentials = import.meta.env.VITE_SHOW_DEMO_CREDENTIALS === 'true';

  const handleModeSwitch = (mode) => {
    setLoginMode(mode);
    setError('');
    setUsername('');
    setPassword('');
    setShowPassword(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const user = await login(username, password);
      const isAdmin = user.role === 'SYSTEM_ADMIN' || user.role === 'admin';

      // 1. Gated validation for System Admin tab
      if (loginMode === 'admin') {
        if (!isAdmin) {
          // Operational officer trying to penetrate admin gate
          logout();
          setError(
            currentLanguage === 'am'
              ? '⛔ መግባት ተከልክሏል፡ ይህ መግቢያ ለስርዓት አስተዳዳሪዎች (IT Admins) ብቻ የተፈቀደ ነው። እባክዎ "የመንግስት ስራ አስፈፃሚዎች" የሚለውን ትር ይጠቀሙ።'
              : '⛔ Access Denied: This gate is strictly reserved for IT & System Administrators. Operational staff must sign in using the Civil Service Operations tab.'
          );
          setLoading(false);
          return;
        }
        // Valid admin -> Route to dedicated Admin Console
        navigate('/admin');
        return;
      }

      // 2. Civil Service Operations tab
      if (isAdmin) {
        // Administrator logged in through ops tab -> Route safely to Admin Console
        navigate('/admin');
        return;
      }

      // Route operational roles to their respective workstations
      const roleLower = (user.role || '').toLowerCase();
      if (roleLower === 'zone_expert' || roleLower === 'zone_officer') {
        navigate('/zone');
      } else if (roleLower === 'woreda_officer') {
        navigate('/woreda');
      } else if (roleLower === 'kebele_officer') {
        navigate('/kebele');
      } else if (roleLower === 'distributer' || roleLower === 'storekeeper' || roleLower === 'store_manager') {
        navigate('/store');
      } else {
        navigate('/');
      }
    } catch (err) {
      const apiMsg = err?.response?.data?.message;
      if (apiMsg) {
        setError(apiMsg);
      } else if (err?.response?.status === 500) {
        setError('Server error (500): Make sure the backend server is running on http://localhost:5000 (cd backend && npm start).');
      } else {
        setError(err.message || 'Login failed. Please check credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = (uname) => {
    setUsername(uname);
    setPassword(uname === 'admin' ? 'Admin@123456' : '');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f1f5f9', padding: '1.5rem' }}>
      <div
        style={{
          width: '100%',
          maxWidth: '500px',
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 15px 35px -5px rgba(0,0,0,0.12)',
          padding: '2rem',
          border: loginMode === 'admin' ? '2px solid #0f172a' : '1px solid var(--border)',
          transition: 'all 0.25s ease'
        }}
      >
        {/* Top Header: Region badge & Language Switcher */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <span className="badge badge-info" style={{ fontWeight: 700, fontSize: '0.72rem' }}>
            ETHIOPIA • AMHARA REGION
          </span>

          <button
            onClick={() => changeLanguage(currentLanguage === 'en' ? 'am' : 'en')}
            className="btn btn-secondary btn-sm"
            type="button"
          >
            <Globe size={14} />
            {currentLanguage === 'en' ? 'አማርኛ' : 'English'}
          </button>
        </div>

        {/* Brand & System Title */}
        <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
          <div
            style={{
              width: '46px',
              height: '46px',
              background: loginMode === 'admin' ? '#0f172a' : '#1e3a8a',
              borderRadius: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              margin: '0 auto 0.65rem',
              fontWeight: 800,
              fontSize: '1.2rem',
              boxShadow: loginMode === 'admin' ? '0 4px 12px rgba(15,23,42,0.3)' : '0 4px 12px rgba(30,58,138,0.25)',
              transition: 'all 0.25s ease'
            }}
          >
            {loginMode === 'admin' ? <ShieldCheck size={24} /> : 'NS'}
          </div>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.3 }}>
            {currentLanguage === 'am'
              ? 'በድረ-ገጽ ላይ የተመሰረተ የመሰረታዊ ሸቀጦች ስርጭትና የመጋዘን አስተዳደር ሥርዓት'
              : 'Web-Based Essential Goods Distribution and Store Management System'}
          </h2>
          <p style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.25rem' }}>
            <strong>{currentLanguage === 'am' ? 'የሰሜን ሸዋ ዞን አስተዳደር' : 'North Shewa Zone Administration'}</strong>
          </p>
        </div>

        {/* ========================================================
            DUAL-MODE GATE SWITCHER (Approach 2: Role-Gated Portal)
            ======================================================== */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            background: '#f1f5f9',
            padding: '4px',
            borderRadius: '10px',
            gap: '4px',
            marginBottom: '1.25rem'
          }}
        >
          <button
            type="button"
            onClick={() => handleModeSwitch('ops')}
            style={{
              padding: '0.6rem 0.5rem',
              borderRadius: '8px',
              border: 'none',
              fontSize: '0.78rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.4rem',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              background: loginMode === 'ops' ? '#ffffff' : 'transparent',
              color: loginMode === 'ops' ? '#1e3a8a' : '#64748b',
              boxShadow: loginMode === 'ops' ? '0 2px 6px rgba(0,0,0,0.08)' : 'none'
            }}
          >
            <Building2 size={15} />
            <span>{currentLanguage === 'am' ? 'የመንግስት ስራ አስፈፃሚዎች' : 'Civil Service'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleModeSwitch('admin')}
            style={{
              padding: '0.6rem 0.5rem',
              borderRadius: '8px',
              border: 'none',
              fontSize: '0.78rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.4rem',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              background: loginMode === 'admin' ? '#0f172a' : 'transparent',
              color: loginMode === 'admin' ? '#f8fafc' : '#64748b',
              boxShadow: loginMode === 'admin' ? '0 2px 6px rgba(15,23,42,0.2)' : 'none'
            }}
          >
            <ShieldCheck size={15} color={loginMode === 'admin' ? '#38bdf8' : undefined} />
            <span>{currentLanguage === 'am' ? 'የስርዓት አስተዳዳሪ (IT)' : 'System Admin'}</span>
          </button>
        </div>

        {/* Portal Context Banner */}
        {loginMode === 'ops' ? (
          <div
            style={{
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: '8px',
              padding: '0.65rem 0.85rem',
              marginBottom: '1.25rem',
              fontSize: '0.78rem',
              color: '#166534',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
          >
            <Building2 size={16} style={{ flexShrink: 0 }} />
            <span>
              {currentLanguage === 'am'
                ? 'የዞን፣ ወረዳ፣ ቀበሌ እና መጋዘን ሰራተኞች የስራ መግቢያ'
                : 'Operational portal for Zone, Woreda, Kebele & Storekeepers.'}
            </span>
          </div>
        ) : (
          <div
            style={{
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '8px',
              padding: '0.75rem 0.85rem',
              marginBottom: '1.25rem',
              fontSize: '0.76rem',
              color: '#e2e8f0',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.5rem'
            }}
          >
            <ShieldAlert size={18} color="#38bdf8" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <div style={{ fontWeight: 700, color: '#38bdf8' }}>
                {currentLanguage === 'am' ? 'የተፈቀደላቸው የIT አስተዳዳሪዎች ብቻ' : 'Authorized Personnel Only'}
              </div>
              <div style={{ color: '#94a3b8', marginTop: '2px', lineHeight: 1.35 }}>
                {currentLanguage === 'am'
                  ? 'የተጠቃሚዎች ምደባ፣ የኮታ ፖሊሲ እና የኦዲት መዝገብ አስተዳደር ኮንሶል'
                  : 'Tamper-proof audited gateway for user management, quota rules, and system configuration.'}
              </div>
            </div>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div
            style={{
              background: '#fee2e2',
              color: '#b91c1c',
              padding: '0.75rem',
              borderRadius: '6px',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.5rem',
              marginBottom: '1.25rem',
              lineHeight: 1.4
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{error}</span>
          </div>
        )}

        {/* Authentication Form */}
        <form onSubmit={handleSubmit}>
          <div className="form-group" style={{ marginBottom: '0.9rem' }}>
            <label style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
              {loginMode === 'admin'
                ? currentLanguage === 'am' ? 'የአስተዳዳሪ መለያ ስም (Admin Username)' : 'Admin Username'
                : currentLanguage === 'am' ? 'የተጠቃሚ ስም ወይም ኢሜይል' : 'Username or Email'}
            </label>
            <input
              type="text"
              className="form-control"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              placeholder={loginMode === 'admin' ? 'admin' : 'e.g. username or user@gmail.com'}
              style={{
                borderColor: loginMode === 'admin' ? '#0f172a' : undefined
              }}
            />
          </div>

          <div className="form-group" style={{ marginBottom: '1.15rem' }}>
            <label style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
              {t('login.password', 'Password')}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                className="form-control"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                style={{
                  borderColor: loginMode === 'admin' ? '#0f172a' : undefined,
                  paddingRight: '2.5rem'
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? t('login.hidePassword', 'Hide password') : t('login.showPassword', 'Show password')}
                style={{
                  position: 'absolute',
                  right: '0.6rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  padding: '0.25rem',
                  cursor: 'pointer',
                  color: '#64748b',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading}
            style={{
              width: '100%',
              fontWeight: 700,
              background: loginMode === 'admin' ? '#0f172a' : 'var(--primary)',
              borderColor: loginMode === 'admin' ? '#0f172a' : 'var(--primary)'
            }}
          >
            {loading ? t('login.signingIn', 'Signing In...') : loginMode === 'admin' ? 'Access System Admin Console' : t('login.submit', 'Sign In')}
            <ArrowRight size={16} />
          </button>

          {loginMode === 'ops' && (
            <div style={{ textAlign: 'right', marginTop: '0.65rem' }}>
              <button
                type="button"
                onClick={() => {
                  setForgotIdentifier(username || '');
                  setForgotNote('');
                  setForgotStatus({ type: '', text: '' });
                  setShowForgotModal(true);
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--primary)',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '0.2rem 0'
                }}
              >
                {currentLanguage === 'am' ? 'የይለፍ ቃል ረሱ?' : 'Forgot Password?'}
              </button>
            </div>
          )}
        </form>

        {/* Demo Fast Login Buttons (hidden by default; set VITE_SHOW_DEMO_CREDENTIALS=true to enable) */}
        {showDemoCredentials && (
          <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.45rem', textTransform: 'uppercase' }}>
              {loginMode === 'admin' ? 'Admin Quick Demo Credentials:' : 'Civil Service Roles (enter assigned password):'}
            </div>

            {loginMode === 'admin' ? (
              <button
                type="button"
                onClick={() => handleQuickLogin('admin')}
                className="btn btn-secondary btn-sm"
                style={{ width: '100%', fontSize: '0.78rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', background: '#f8fafc' }}
              >
                <ShieldCheck size={15} color="#0284c7" />
                <span>ICT System Administrator (Root Admin)</span>
              </button>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                <button type="button" onClick={() => handleQuickLogin('zone_officer')} className="btn btn-secondary btn-sm" style={{ fontSize: '0.74rem' }}>
                  1. Zone Officer
                </button>
                <button type="button" onClick={() => handleQuickLogin('woreda_officer')} className="btn btn-secondary btn-sm" style={{ fontSize: '0.74rem' }}>
                  2. Woreda Officer
                </button>
                <button type="button" onClick={() => handleQuickLogin('kebele_officer')} className="btn btn-secondary btn-sm" style={{ fontSize: '0.74rem' }}>
                  3. Kebele Officer
                </button>
                <button type="button" onClick={() => handleQuickLogin('kebele_distributer')} className="btn btn-secondary btn-sm" style={{ fontSize: '0.74rem' }}>
                  4. Kebele Distributer
                </button>
                <button type="button" onClick={() => handleQuickLogin('zone_distributer')} className="btn btn-secondary btn-sm" style={{ fontSize: '0.74rem' }}>
                  5. Zone Distributer
                </button>
                <button type="button" onClick={() => handleQuickLogin('woreda_distributer')} className="btn btn-secondary btn-sm" style={{ fontSize: '0.74rem' }}>
                  6. Woreda Distributer
                </button>
              </div>
            )}
          </div>
        )}

      </div>

      {showForgotModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Key size={18} color="var(--primary)" />
                {currentLanguage === 'am' ? 'የይለፍ ቃል ዳግም ማስጀመሪያ ጥያቄ' : 'Request Password Reset'}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowForgotModal(false)}
              >
                <X size={16} />
              </button>
            </div>

            {forgotStatus.text && (
              <div
                className={`alert-banner ${forgotStatus.type === 'success' ? 'alert-success' : 'alert-danger'}`}
                style={{ marginBottom: '1rem' }}
              >
                {forgotStatus.type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
                <span>{forgotStatus.text}</span>
              </div>
            )}

            <form onSubmit={handleForgotSubmit}>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
                {currentLanguage === 'am'
                  ? 'የተጠቃሚ ስምዎን ወይም ኢሜይልዎን ያስገቡ። መለያዎን የፈጠረው ከፍተኛ ኃላፊ ወዲያውኑ ማሳወቂያ ይደርሰዋል።'
                  : 'Enter your username or registered email. A reset request notification will be sent to the supervising authority who added your account.'}
              </p>

              <div className="form-group">
                <label>{currentLanguage === 'am' ? 'የተጠቃሚ ስም ወይም ኢሜይል *' : 'Username or Email *'}</label>
                <input
                  type="text"
                  className="form-control"
                  required
                  value={forgotIdentifier}
                  onChange={(e) => setForgotIdentifier(e.target.value)}
                  placeholder="e.g. username or user@email.com"
                />
              </div>

              <div className="form-group">
                <label>{currentLanguage === 'am' ? 'ማስታወሻ (አማራጭ)' : 'Note (Optional)'}</label>
                <input
                  type="text"
                  className="form-control"
                  maxLength={250}
                  value={forgotNote}
                  onChange={(e) => setForgotNote(e.target.value)}
                  placeholder={currentLanguage === 'am' ? 'አጭር መልእክት...' : 'Short message for your supervisor...'}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowForgotModal(false)}
                  disabled={forgotSubmitting}
                >
                  {currentLanguage === 'am' ? 'ዝጋ' : 'Close'}
                </button>
                <button type="submit" className="btn btn-primary" disabled={forgotSubmitting}>
                  {forgotSubmitting
                    ? (currentLanguage === 'am' ? 'በመላክ ላይ...' : 'Sending...')
                    : (currentLanguage === 'am' ? 'ጥያቄ ላክ' : 'Send Reset Request')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
