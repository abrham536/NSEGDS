import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { StoreSummaryTable } from '../components/StoreSummaryTable';
import {
  Store,
  Package,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  ClipboardCheck,
  PlusCircle,
  Send,
  History,
  FileText
} from 'lucide-react';
import { CollectionLetterModal } from '../components/CollectionLetterModal';

export const StorekeeperPage = () => {
  const { user, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const officeType = user?.location?.type || user?.locationId?.type || '';
  const officeName = user?.location?.name || user?.locationId?.name || 'Your Office Store';
  const officeId = user?.location?._id || user?.locationId?._id || user?.locationId || '';

  const [summary, setSummary] = useState({
    totals: { received: 0, givenOut: 0, availableNow: 0 },
    items: [],
    recentMovements: []
  });
  const [orders, setOrders] = useState([]);
  const [allocationsData, setAllocationsData] = useState({ incoming: [] });
  const [selectedLetter, setSelectedLetter] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async (silent = false) => {
      try {
        if (!silent) setLoading(true);
        const [sumRes, ordRes, allocRes] = await Promise.all([
          api.get('/inventory/store-summary'),
          api.get('/supply-orders'),
          api.get('/allocations').catch(() => ({ data: { success: false } }))
        ]);
        if (sumRes.data.success) {
          setSummary(
            sumRes.data.data || {
              totals: { received: 0, givenOut: 0, availableNow: 0 },
              items: [],
              recentMovements: []
            }
          );
        }
        if (ordRes.data.success) setOrders(ordRes.data.data || []);
        if (allocRes.data.success) setAllocationsData(allocRes.data.data || { incoming: [] });
      } finally {
        if (!silent) setLoading(false);
      }
    };
    load();
    const timer = setInterval(() => load(true), 15000);
    return () => clearInterval(timer);
  }, [officeId]);

  const toDispatch = orders.filter(
    (o) => (o.toLocationId?._id || o.toLocationId)?.toString() === officeId?.toString() && o.status === 'approved'
  );
  const toReceive = orders.filter(
    (o) => (o.fromLocationId?._id || o.fromLocationId)?.toString() === officeId?.toString() && o.status === 'dispatched'
  );

  const totals = summary.totals || { received: 0, givenOut: 0, availableNow: 0 };
  const items = summary.items || [];
  const recentMovements = summary.recentMovements || [];

  const formatMovementSentence = (m) => {
    const qty = Math.abs(Number(m.quantityChange || 0)).toLocaleString();
    const unit = m.goodsId?.unit || '';
    const itemName = isAm ? m.goodsId?.nameAm || m.goodsId?.name || 'እቃ' : m.goodsId?.name || 'Item';
    const batch = m.batchNumber ? ` (${isAm ? 'ባች' : 'Batch'} ${m.batchNumber})` : '';

    switch (m.type) {
      case 'receipt':
        return isAm
          ? `ከአቅራቢ ${qty} ${unit} ${itemName} ተቀብሏል${batch}`
          : `Received ${qty} ${unit} ${itemName} from supplier${batch}`;
      case 'transfer_in':
        return isAm
          ? `${qty} ${unit} ${itemName} ወደ መጋዘን መድረሱ ተረጋግጧል${batch}`
          : `Confirmed arrival of ${qty} ${unit} ${itemName}${batch}`;
      case 'transfer_out':
        return isAm
          ? `${qty} ${unit} ${itemName} ለቀጣይ ቢሮ ተልኳል${batch}`
          : `Sent ${qty} ${unit} ${itemName} to next office${batch}`;
      case 'distribution':
        return isAm
          ? `ለአባወራ ${qty} ${unit} ${itemName} ተሰጥቷል${batch}`
          : `Gave ${qty} ${unit} ${itemName} to household${batch}`;
      case 'reversal':
        return isAm
          ? `${qty} ${unit} ${itemName} ወደ መጋዘን ተመልሷል${batch}`
          : `Returned ${qty} ${unit} ${itemName} back to store${batch}`;
      case 'write_off':
        return isAm
          ? `${qty} ${unit} የተበላሸ ወይም ጊዜው ያለፈበት ${itemName} ተሰርዟል${batch}`
          : `Removed ${qty} ${unit} expired/damaged ${itemName}${batch}`;
      default: {
        const sign = Number(m.quantityChange || 0) >= 0 ? '+' : '-';
        return isAm
          ? `${itemName} በ${sign}${qty} ${unit} ተስተካክሏል${batch}`
          : `Adjusted ${itemName} by ${sign}${qty} ${unit}${batch}`;
      }
    }
  };

  const levelLabel =
    officeType === 'zone'
      ? isAm ? 'የዞን አከፋፋይ' : 'Zone Distributer'
      : officeType === 'woreda'
        ? isAm ? 'የወረዳ አከፋፋይ' : 'Woreda Distributer'
        : isAm ? 'የቀበሌ አከፋፋይ' : 'Kebele Distributer';

  const bigActionBtnStyle = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.75rem',
    padding: '1rem 1.25rem',
    borderRadius: '12px',
    fontSize: '1rem',
    fontWeight: 700,
    textDecoration: 'none',
    minHeight: '60px',
    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.08)'
  };

  const countBadgeStyle = (count) => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '28px',
    height: '28px',
    padding: '0 0.5rem',
    borderRadius: '999px',
    fontSize: '0.85rem',
    fontWeight: 800,
    background: count > 0 ? '#fef08a' : 'rgba(255,255,255,0.2)',
    color: count > 0 ? '#854d0e' : '#ffffff'
  });

  return (
    <div>
      {/* Header */}
      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Store size={22} color="#9333ea" />
            <span>{officeName}</span>
            <span className="badge badge-info">{levelLabel}</span>
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? 'ቀላል የመጋዘን መቆጣጠሪያ ዳሽቦርድ — ክምችት፣ ዝውውሮች እና የቅርብ እንቅስቃሴዎች'
              : 'Simple Store Dashboard — stock totals, level actions, and recent movements'}
          </p>
        </div>

        <Link
          to="/inventory?action=count"
          className="btn btn-secondary btn-sm"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <ClipboardCheck size={15} />
          {isAm ? 'ክምችት ይቁጠሩ' : 'Count Stock'}
        </Link>
      </div>

      {/* Three Big Cards: Received, Given Out, Available Now */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem'
        }}
      >
        <div className="card" style={{ borderLeft: '4px solid #2563eb' }}>
          <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#1e40af' }}>
            <ArrowDownCircle size={18} />
            <span>{isAm ? 'የተቀበለው' : 'Received'}</span>
          </div>
          <div className="card-value" style={{ fontSize: '1.85rem', marginTop: '0.35rem' }}>
            {Number(totals.received || 0).toLocaleString()}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
            {isAm ? 'ጠቅላላ ወደ መጋዘን የገባ' : 'Total stock received into store'}
          </div>
        </div>

        <div className="card" style={{ borderLeft: '4px solid #d97706' }}>
          <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#b45309' }}>
            <ArrowUpCircle size={18} />
            <span>{isAm ? 'የወጣው' : 'Given Out'}</span>
          </div>
          <div className="card-value" style={{ fontSize: '1.85rem', marginTop: '0.35rem' }}>
            {Number(totals.givenOut || 0).toLocaleString()}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
            {isAm ? 'ጠቅላላ የተላከ ወይም የተከፋፈለ' : 'Total sent out or distributed'}
          </div>
        </div>

        <div className="card" style={{ borderLeft: '4px solid #16a34a' }}>
          <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#15803d' }}>
            <CheckCircle2 size={18} />
            <span>{isAm ? 'አሁን ያለው' : 'Available Now'}</span>
          </div>
          <div className="card-value" style={{ fontSize: '1.85rem', marginTop: '0.35rem', color: '#15803d' }}>
            {Number(totals.availableNow || 0).toLocaleString()}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
            {isAm ? 'ጊዜው ያላለፈበት ጠቃሚ ክምችት' : 'Usable stock now (excluding expired)'}
          </div>
        </div>
      </div>

      {/* Big Buttons by Level */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '0.9rem',
          marginBottom: '1.25rem'
        }}
      >
        {officeType === 'zone' && (
          <>
            <Link
              to="/inventory?action=receive"
              className="btn btn-primary"
              style={bigActionBtnStyle}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <PlusCircle size={20} />
                {isAm ? 'ከአቅራቢ ይቀበሉ' : 'Receive from Supplier'}
              </span>
            </Link>

            <Link
              to="/requests?status=approved"
              className="btn btn-success"
              style={{ ...bigActionBtnStyle, background: '#0284c7', borderColor: '#0284c7', color: '#fff' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Send size={20} />
                {isAm ? 'ለወረዳ ይላኩ' : 'Send to Woreda'}
              </span>
              <span style={countBadgeStyle(toDispatch.length)}>{toDispatch.length}</span>
            </Link>
          </>
        )}

        {officeType === 'woreda' && (
          <>
            <Link
              to="/requests?status=dispatched"
              className="btn btn-success"
              style={{ ...bigActionBtnStyle, background: '#16a34a', borderColor: '#16a34a', color: '#fff' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <CheckCircle2 size={20} />
                {isAm ? 'ከዞን መድረሱን ያረጋግጡ' : 'Confirm Arrival from Zone'}
              </span>
              <span style={countBadgeStyle(toReceive.length)}>{toReceive.length}</span>
            </Link>

            <Link
              to="/requests?status=approved"
              className="btn btn-primary"
              style={{ ...bigActionBtnStyle, background: '#0284c7', borderColor: '#0284c7', color: '#fff' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Send size={20} />
                {isAm ? 'ለቀበሌ ይላኩ' : 'Send to Kebele'}
              </span>
              <span style={countBadgeStyle(toDispatch.length)}>{toDispatch.length}</span>
            </Link>
          </>
        )}

        {officeType === 'kebele' && (
          <>
            <Link
              to="/requests?status=dispatched"
              className="btn btn-primary"
              style={{ ...bigActionBtnStyle, background: '#0284c7', borderColor: '#0284c7', color: '#fff' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <CheckCircle2 size={20} />
                {isAm ? 'ከወረዳ መድረሱን ያረጋግጡ' : 'Confirm Arrival from Woreda'}
              </span>
              <span style={countBadgeStyle(toReceive.length)}>{toReceive.length}</span>
            </Link>

            <Link
              to="/distribution"
              className="btn btn-success"
              style={{ ...bigActionBtnStyle, background: '#16a34a', borderColor: '#16a34a', color: '#fff' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Send size={20} />
                {isAm ? 'ለአባወራ ያከፋፍሉ' : 'Give to Household'}
              </span>
            </Link>
          </>
        )}
      </div>

      {/* Store Table from Part 1 */}
      <div style={{ marginBottom: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 style={{ fontSize: '1.02rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.45rem', margin: 0 }}>
          <Package size={18} color="var(--primary)" />
          {isAm ? 'የመጋዘን አስተዳደር ሠንጠረዥ' : 'Store Management Summary'}
        </h3>
        <Link to="/inventory" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--primary)' }}>
          {isAm ? 'ሙሉ የመጋዘን አስተዳደር ክፈት →' : 'Open Store Management →'}
        </Link>
      </div>

      <StoreSummaryTable items={items} loading={loading} isAm={isAm} />

      {/* Optional Incoming Collection Letters if present */}
      {officeType !== 'zone' && allocationsData.incoming?.some((a) => a.letterNo) && (
        <div className="card" style={{ marginBottom: '1.25rem', border: '1px solid #bbf7d0', background: '#f0fdf4' }}>
          <div style={{ fontWeight: 700, color: '#166534', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <FileText size={16} />
            {isAm ? 'የመሰብሰቢያ ደብዳቤዎች' : 'Collection Letters'}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {allocationsData.incoming
              .filter((a) => a.letterNo)
              .map((a) => (
                <button
                  key={a._id}
                  type="button"
                  className="btn btn-success btn-sm"
                  onClick={() => setSelectedLetter(a)}
                >
                  <FileText size={13} /> {a.letterNo} ({a.goodsId?.name}: {a.allocatedQuantity} {a.goodsId?.unit})
                </button>
              ))}
          </div>
        </div>
      )}

      {/* Bottom: Last 5 Stock Movements in Simple Words */}
      <div className="card">
        <h3 style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem' }}>
          <History size={18} color="var(--primary)" />
          {isAm ? 'የመጨረሻዎቹ 5 የመጋዘን እንቅስቃሴዎች' : 'Last 5 Stock Movements'}
        </h3>

        {loading ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            {isAm ? 'በመጫን ላይ...' : 'Loading recent movements...'}
          </div>
        ) : recentMovements.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            {isAm ? 'እስካሁን ምንም የመጋዘን እንቅስቃሴ የለም።' : 'No stock movements recorded yet.'}
          </div>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {recentMovements.map((m) => (
              <li
                key={m._id}
                style={{
                  padding: '0.65rem 0.85rem',
                  background: '#f8fafc',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.4rem',
                  fontSize: '0.88rem'
                }}
              >
                <span style={{ fontWeight: 500, color: '#0f172a' }}>{formatMovementSentence(m)}</span>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {new Date(m.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selectedLetter && (
        <CollectionLetterModal allocation={selectedLetter} onClose={() => setSelectedLetter(null)} />
      )}
    </div>
  );
};
