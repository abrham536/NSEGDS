import React, { useState } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { validatePassword } from '../utils/passwordValidator';
import { extractApiErrorMessage } from '../utils/formValidators';
import { PasswordRequirements } from './PasswordRequirements';

export const ResetPasswordModal = ({ user, onClose, onSuccess }) => {
  const { currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const [newPassword, setNewPassword] = useState('');
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const pwCheck = validatePassword(newPassword, user.username);
    if (!pwCheck.isValid) {
      setError(pwCheck.message);
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.post(`/users/${user._id}/reset-password`, {
        newPassword,
        mustChangePassword
      });
      if (res.data.success) {
        onSuccess(res.data.message || `Password for '${user.username}' reset successfully.`);
        onClose();
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to reset password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1200 }}>
      <div className="modal-card" style={{ maxWidth: '440px' }}>
        <div className="modal-header">
          <h3>{isAm ? `የይለፍ ቃል ዳግም አስጀምር: ${user.username}` : `Reset Password: ${user.username}`}</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        {error && (
          <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
            <AlertTriangle size={16} /> <span>{error}</span>
          </div>
        )}
        <form onSubmit={handleSubmit}>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
            {isAm ? (
              <>ለ <strong>{user.fullName}</strong> (<code>{user.role}</code>) አዲስ ጊዜያዊ የይለፍ ቃል ይስጡ። የመለያ መቆለፍ ካለም ይነሳል።</>
            ) : (
              <>Assign a new temporary password for <strong>{user.fullName}</strong> (<code>{user.role}</code>). Any account lockout will also be cleared.</>
            )}
          </p>
          <div className="form-group">
            <label>{isAm ? 'አዲስ የይለፍ ቃል' : 'New Password'}</label>
            <input
              type="password"
              className="form-control"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <PasswordRequirements password={newPassword} username={user.username} />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.84rem', cursor: 'pointer', marginBottom: '0.75rem' }}>
            <input
              type="checkbox"
              checked={mustChangePassword}
              onChange={(e) => setMustChangePassword(e.target.checked)}
            />
            {isAm ? 'ተጠቃሚው በሚቀጥለው መግቢያ የይለፍ ቃሉን እንዲቀይር አስገድድ' : 'Require user to change password on next login'}
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
              {isAm ? 'ሰርዝ' : 'Cancel'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting
                ? (isAm ? 'በመቀየር ላይ...' : 'Resetting...')
                : (isAm ? 'የይለፍ ቃል ዳግም አስጀምር' : 'Reset Password')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
