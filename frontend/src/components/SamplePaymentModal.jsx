import React, { useState } from 'react';
import { CreditCard, ShieldCheck, XCircle, CheckCircle, X } from 'lucide-react';
import api from '../api/client';
import { extractApiErrorMessage } from '../utils/formValidators';

export const SamplePaymentModal = ({
  paymentTx,
  providerMeta,
  onAuthorized,
  onFailed,
  onClose
}) => {
  const [otp, setOtp] = useState(paymentTx?.sampleOtpHint || '123456');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  if (!paymentTx) return null;

  const handleConfirm = async (outcome) => {
    setSubmitting(true);
    setModalError('');
    try {
      const res = await api.post(`/payment-gateway/${encodeURIComponent(paymentTx.reference)}/confirm`, {
        outcome,
        otp: outcome === 'success' ? otp : undefined,
        failureReason: outcome === 'fail' ? 'Simulated declined payment at sample gateway' : undefined
      });

      if (res.data.success) {
        const updated = res.data.data;
        if (updated.status === 'AUTHORIZED') {
          onAuthorized(updated);
        } else {
          onFailed(updated);
        }
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Sample payment confirmation failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-card" style={{ maxWidth: '480px' }}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <CreditCard size={18} color="var(--primary)" />
            {providerMeta?.name || paymentTx.provider}
          </h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            color: '#1e3a8a',
            padding: '0.6rem 0.75rem',
            borderRadius: '6px',
            fontSize: '0.78rem',
            marginBottom: '0.9rem'
          }}
        >
          <strong>SANDBOX / SAMPLE GATEWAY:</strong> Simulated electronic checkout for demonstration and testing (no live bank transfer occurs).
        </div>

        {modalError && (
          <div className="alert-banner alert-danger" style={{ marginBottom: '0.85rem' }}>
            {modalError}
          </div>
        )}

        <div
          style={{
            background: '#f8fafc',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '0.85rem',
            marginBottom: '0.9rem',
            fontSize: '0.85rem',
            lineHeight: 1.7
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-muted)' }}>Gateway Reference:</span>
            <code>{paymentTx.reference}</code>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-muted)' }}>Payer Account:</span>
            <strong>{paymentTx.payerAccountMasked}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-muted)' }}>Payable Amount:</span>
            <strong style={{ color: 'var(--primary)', fontSize: '1rem' }}>
              {Number(paymentTx.amount).toFixed(2)} {paymentTx.currency || 'ETB'}
            </strong>
          </div>
        </div>

        <div className="form-group" style={{ marginBottom: '1rem' }}>
          <label>
            Sample Confirmation OTP{' '}
            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
              (Demo OTP: <code>{paymentTx.sampleOtpHint || '123456'}</code>)
            </span>
          </label>
          <input
            type="text"
            className="form-control"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            placeholder="Enter 123456"
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={submitting}
            onClick={() => handleConfirm('fail')}
            style={{ color: 'var(--danger)' }}
          >
            <XCircle size={15} /> Simulate Declined
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting}
            onClick={() => handleConfirm('success')}
          >
            <ShieldCheck size={15} /> {submitting ? 'Authorizing...' : 'Authorize Sample Payment'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const PaymentMethodBadge = ({ method, status, gatewayRef }) => {
  const labels = {
    CASH: 'Cash',
    TELEBIRR_SAMPLE: 'Telebirr (Sample)',
    CBE_BIRR_SAMPLE: 'CBE Birr (Sample)',
    CHAPA_SAMPLE: 'Chapa (Sample)'
  };
  const label = labels[method] || method || 'Cash';
  const statusClass =
    status === 'REFUNDED' ? 'badge-warning' : status === 'PAID' ? 'badge-success' : 'badge-secondary';

  return (
    <div style={{ fontSize: '0.8rem' }}>
      <span className={`badge ${statusClass}`}>
        <CheckCircle size={11} style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
        {label} • {status || 'PAID'}
      </span>
      {gatewayRef && (
        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
          <code>{gatewayRef}</code>
        </div>
      )}
    </div>
  );
};
