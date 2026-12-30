import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Package } from 'lucide-react';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export const StoreSummaryTable = ({
  items = [],
  loading = false,
  isAm = false,
  onAdjustBatch,
  onWriteOffBatch,
  canManageBatches = false
}) => {
  const [expandedGoodsId, setExpandedGoodsId] = useState(null);

  const toggleRow = (goodsId) => {
    setExpandedGoodsId((prev) => (prev === goodsId ? null : goodsId));
  };

  const getExpiryBadge = (expiryDate) => {
    if (!expiryDate) {
      return (
        <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
          {isAm ? '—' : '—'}
        </span>
      );
    }

    const exp = new Date(expiryDate);
    const diffMs = exp.getTime() - Date.now();
    const formatted = exp.toLocaleDateString();

    if (diffMs <= 0) {
      return (
        <span
          style={{
            display: 'inline-block',
            padding: '0.2rem 0.55rem',
            borderRadius: '999px',
            fontSize: '0.78rem',
            fontWeight: 700,
            background: '#fee2e2',
            color: '#b91c1c',
            border: '1px solid #fecaca'
          }}
        >
          {formatted} ({isAm ? 'ጊዜው ያለፈበት' : 'Expired'})
        </span>
      );
    }

    if (diffMs <= THIRTY_DAYS_MS) {
      const daysLeft = Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
      return (
        <span
          style={{
            display: 'inline-block',
            padding: '0.2rem 0.55rem',
            borderRadius: '999px',
            fontSize: '0.78rem',
            fontWeight: 700,
            background: '#ffedd5',
            color: '#c2410c',
            border: '1px solid #fed7aa'
          }}
        >
          {formatted} ({isAm ? `${daysLeft} ቀን` : `${daysLeft}d left`})
        </span>
      );
    }

    return <span style={{ fontSize: '0.84rem', fontWeight: 500 }}>{formatted}</span>;
  };

  return (
    <div className="table-container" style={{ marginBottom: '1.25rem' }}>
      <table>
        <thead>
          <tr>
            <th>{isAm ? 'እቃ' : 'Item'}</th>
            <th>{isAm ? 'መለኪያ' : 'Unit'}</th>
            <th>{isAm ? 'የተቀበለው' : 'Received'}</th>
            <th>{isAm ? 'የወጣው' : 'Given Out'}</th>
            <th>{isAm ? 'ያለው (ጠቃሚ)' : 'Available'}</th>
            <th>{isAm ? 'የቅርብ ማብቂያ ቀን' : 'Nearest Expiry'}</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.25rem' }}>
                {isAm ? 'የመጋዘን መረጃ በመጫን ላይ...' : 'Loading store data...'}
              </td>
            </tr>
          ) : items.length === 0 ? (
            <tr>
              <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.25rem' }}>
                {isAm ? 'እስካሁን በመጋዘኑ ውስጥ እቃ የለም።' : 'No store items found yet.'}
              </td>
            </tr>
          ) : (
            items.map((item) => {
              const isExpanded = expandedGoodsId === item.goodsId;
              const batches = item.batches || [];
              return (
                <React.Fragment key={item.goodsId}>
                  <tr
                    onClick={() => toggleRow(item.goodsId)}
                    style={{
                      cursor: 'pointer',
                      background: isExpanded ? '#f8fafc' : undefined
                    }}
                    title={isAm ? 'ባቾችን ለማየት ይጫኑ' : 'Click to view batches'}
                  >
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
                        {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        <span>{isAm ? item.nameAm || item.name : item.name}</span>
                        <span style={{ fontSize: '0.74rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                          ({batches.length} {isAm ? 'ባች' : batches.length === 1 ? 'batch' : 'batches'})
                        </span>
                      </div>
                    </td>
                    <td>{item.unit}</td>
                    <td style={{ fontWeight: 600 }}>{Number(item.received || 0).toLocaleString()}</td>
                    <td style={{ fontWeight: 600 }}>{Number(item.givenOut || 0).toLocaleString()}</td>
                    <td>
                      <strong style={{ color: item.available > 0 ? '#15803d' : '#64748b', fontSize: '0.96rem' }}>
                        {Number(item.available || 0).toLocaleString()}
                      </strong>
                    </td>
                    <td>{getExpiryBadge(item.nearestExpiry)}</td>
                  </tr>

                  {isExpanded && (
                    <tr>
                      <td colSpan="6" style={{ background: '#f8fafc', padding: '0.85rem 1rem' }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#0f172a' }}>
                          <Package size={14} color="var(--primary)" />
                          {isAm
                            ? `የ${item.nameAm || item.name} ባቾች`
                            : `Batches for ${item.name}`}
                        </div>

                        {batches.length === 0 ? (
                          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            {isAm ? 'በአሁኑ ጊዜ ቀሪ ባች የለም።' : 'No active batches in store.'}
                          </div>
                        ) : (
                          <div className="table-container" style={{ marginBottom: 0 }}>
                            <table>
                              <thead>
                                <tr>
                                  <th>{isAm ? 'ባች ቁጥር' : 'Batch No'}</th>
                                  <th>{isAm ? 'ብዛት' : 'Quantity'}</th>
                                  <th>{isAm ? 'የማብቂያ ቀን' : 'Expiry Date'}</th>
                                  <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
                                  {canManageBatches && <th>{isAm ? 'ድርጊት' : 'Actions'}</th>}
                                </tr>
                              </thead>
                              <tbody>
                                {batches.map((b) => (
                                  <tr key={b._id}>
                                    <td><code>{b.batchNumber}</code></td>
                                    <td><strong>{b.quantity}</strong> {item.unit}</td>
                                    <td>{getExpiryBadge(b.expiryDate)}</td>
                                    <td>
                                      <span className={`badge ${b.status === 'available' ? 'badge-success' : 'badge-danger'}`}>
                                        {b.status === 'available'
                                          ? (isAm ? 'ዝግጁ' : 'available')
                                          : (isAm ? 'ጊዜው ያለፈበት' : b.status)}
                                      </span>
                                    </td>
                                    {canManageBatches && (
                                      <td style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                                        {onAdjustBatch && (
                                          <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              onAdjustBatch({ ...b, goodsId: { _id: item.goodsId, name: item.name, unit: item.unit } });
                                            }}
                                          >
                                            {isAm ? 'አስተካክል' : 'Adjust'}
                                          </button>
                                        )}
                                        {onWriteOffBatch && (
                                          <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              onWriteOffBatch({ ...b, goodsId: { _id: item.goodsId, name: item.name, unit: item.unit } });
                                            }}
                                          >
                                            {isAm ? 'ሰርዝ' : 'Write-Off'}
                                          </button>
                                        )}
                                      </td>
                                    )}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
};
