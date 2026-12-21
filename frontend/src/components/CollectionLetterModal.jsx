import React from 'react';
import { Printer, X, FileText } from 'lucide-react';

export const CollectionLetterModal = ({ allocation, onClose }) => {
  if (!allocation) return null;

  const goods = allocation.goodsId || {};
  const fromLoc = allocation.fromLocationId || {};
  const toLoc = allocation.toLocationId || {};
  const officer = allocation.letterIssuedBy || {};
  const dist = allocation.assignedDistributerId || {};
  const order = allocation.supplyOrderId || {};

  const statusLabels = {
    allocated: 'Allocated (Pending Letter)',
    letter_issued: 'Collection Letter Issued',
    dispatched: 'Dispatched / In Transit',
    received: 'Accepted & Received',
    received_with_shortage: 'Received (Shortage Reported)'
  };

  return (
    <div className="modal-overlay">
      <div className="modal-card printable-document" style={{ maxWidth: '740px' }}>
        <div className="modal-header no-print">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={18} color="var(--primary)" />
            Official Collection Letter — {allocation.letterNo || allocation.allocationNo}
          </h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div style={{ fontSize: '0.88rem', lineHeight: 1.6 }}>
          <div style={{ textAlign: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.06em', color: '#475569' }}>
              NORTH SHEWA ZONE ADMINISTRATION • ESSENTIAL GOODS DISTRIBUTION SYSTEM
            </div>
            <h2 style={{ fontSize: '1.14rem', fontWeight: 800, margin: '0.25rem 0 0', color: '#0f172a' }}>
              OFFICIAL MONTHLY GOODS COLLECTION &amp; RELEASE LETTER
            </h2>
            <div style={{ fontSize: '0.82rem', color: '#334155', marginTop: '0.25rem' }}>
              Letter No: <strong>{allocation.letterNo}</strong>
              {allocation.letterVerificationCode && (
                <> • Verification Code: <strong>{allocation.letterVerificationCode}</strong></>
              )}
              <> • Period: <strong>{allocation.periodKey}</strong></>
            </div>
          </div>

          <div
            style={{
              background: '#f0fdf4',
              border: '1px solid #86efac',
              color: '#166534',
              padding: '0.75rem 0.9rem',
              borderRadius: '6px',
              marginBottom: '0.9rem',
              fontSize: '0.84rem'
            }}
          >
            <strong>Authorization Statement:</strong> This official one-time letter authorizes{' '}
            <strong>{dist.fullName || 'Assigned Distributer'}</strong> (<code>{dist.username || '—'}</code>
            {dist.phone ? `, Tel: ${dist.phone}` : ''}) of <strong>{toLoc.name}</strong> to collect the allocated
            monthly essential goods below from <strong>{fromLoc.name}</strong>.
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.5rem',
              marginBottom: '0.9rem',
              padding: '0.75rem',
              background: '#f8fafc',
              borderRadius: '8px',
              border: '1px solid #e2e8f0'
            }}
          >
            <div><strong>Supplying Office (From):</strong> {fromLoc.name} ({fromLoc.code})</div>
            <div><strong>Receiving Office (To):</strong> {toLoc.name} ({toLoc.code})</div>
            <div>
              <strong>Valid Issuing Officer:</strong> {officer.fullName || '—'} (<code>{officer.username || '—'}</code>)
            </div>
            <div>
              <strong>Authorized Collector:</strong> {dist.fullName || '—'} (<code>{dist.username || '—'}</code>)
            </div>
            <div><strong>Allocation Ref:</strong> <code>{allocation.allocationNo}</code></div>
            <div><strong>Linked Supply Order:</strong> <code>{order.orderNo || '—'}</code></div>
            {order.transfer_note_number && (
              <div><strong>Transfer Note:</strong> <code>{order.transfer_note_number}</code></div>
            )}
            <div>
              <strong>Issue Date:</strong>{' '}
              {allocation.letterIssuedAt ? new Date(allocation.letterIssuedAt).toLocaleString() : '—'}
            </div>
            <div><strong>Status:</strong> {statusLabels[allocation.status] || allocation.status}</div>
          </div>

          {allocation.letterNote && (
            <div style={{ marginBottom: '0.85rem' }}>
              <strong>Officer Note:</strong> {allocation.letterNote}
            </div>
          )}

          <table>
            <thead>
              <tr>
                <th>Commodity</th>
                <th>Allocated Quantity</th>
                <th>Official Price</th>
                <th>Family Quota Rule</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <strong>{goods.name}</strong>
                  {goods.nameAm ? ` (${goods.nameAm})` : ''}
                </td>
                <td>
                  <strong>{allocation.allocatedQuantity}</strong> {goods.unit}
                </td>
                <td>
                  <strong>{allocation.unitPrice ?? goods.priceCeiling ?? 0}</strong> ETB / {goods.unit}
                </td>
                <td>
                  {allocation.quotaPerPerson} {goods.unit}/person
                  {allocation.minPerHousehold > 0 ? ` (Min ${allocation.minPerHousehold}, Max ${allocation.maxPerHousehold} ${goods.unit}/household)` : ` (Max ${allocation.maxPerHousehold} ${goods.unit}/household)`}
                </td>
              </tr>
            </tbody>
          </table>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: '1rem',
              marginTop: '1.5rem',
              paddingTop: '0.75rem',
              borderTop: '1px dashed #cbd5e1',
              fontSize: '0.78rem'
            }}
          >
            <div>
              <div style={{ fontWeight: 700, marginBottom: '1.25rem' }}>1. Issued By (Valid Officer)</div>
              <div style={{ borderTop: '1px solid #64748b', paddingTop: '0.25rem' }}>
                {officer.fullName || 'Name & Signature'}
              </div>
            </div>
            <div>
              <div style={{ fontWeight: 700, marginBottom: '1.25rem' }}>2. Released By (Parent Distributer)</div>
              <div style={{ borderTop: '1px solid #64748b', paddingTop: '0.25rem' }}>
                Name &amp; Signature
              </div>
            </div>
            <div>
              <div style={{ fontWeight: 700, marginBottom: '1.25rem' }}>3. Collected By (Authorized Distributer)</div>
              <div style={{ borderTop: '1px solid #64748b', paddingTop: '0.25rem' }}>
                {dist.fullName || 'Name & Signature'}
              </div>
            </div>
          </div>
        </div>

        <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.25rem' }}>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={14} /> Print Collection Letter
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
