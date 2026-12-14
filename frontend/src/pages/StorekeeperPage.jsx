import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import {
  Store,
  Package,
  ArrowRightLeft,
  ClipboardCheck,
  Send
} from 'lucide-react';

export const StorekeeperPage = () => {
  const { user } = useAuth();
  const officeType = user?.location?.type || user?.locationId?.type || '';
  const officeName = user?.location?.name || user?.locationId?.name || 'Your Office Store';
  const officeId = user?.location?._id || user?.locationId?._id || user?.locationId || '';

  const [batches, setBatches] = useState([]);
  const [orders, setOrders] = useState([]);
  const [counts, setCounts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async (silent = false) => {
      try {
        if (!silent) setLoading(true);
        const [invRes, ordRes, cntRes] = await Promise.all([
          api.get(`/inventory${officeId ? `?locationId=${officeId}` : ''}`),
          api.get('/supply-orders'),
          api.get(`/inventory/stock-counts${officeId ? `?locationId=${officeId}` : ''}`)
        ]);
        if (invRes.data.success) setBatches(invRes.data.data || []);
        if (ordRes.data.success) setOrders(ordRes.data.data || []);
        if (cntRes.data.success) setCounts(cntRes.data.data || []);
      } finally {
        if (!silent) setLoading(false);
      }
    };
    load();
    const timer = setInterval(() => load(true), 15000);
    return () => clearInterval(timer);
  }, [officeId]);

  const toDispatch = orders.filter(
    o => (o.toLocationId?._id || o.toLocationId)?.toString() === officeId?.toString() && o.status === 'approved'
  );
  const toReceive = orders.filter(
    o => (o.fromLocationId?._id || o.fromLocationId)?.toString() === officeId?.toString() && o.status === 'dispatched'
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Store size={22} color="#9333ea" />
            Distributer Workstation — {officeName} ({officeType.toUpperCase()})
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Section 4.5: Physical stock handler. {officeType === 'zone' ? 'Receive from suppliers & FEFO-dispatch to Woredas.' : officeType === 'woreda' ? 'Confirm Zone transfers & FEFO-dispatch to Kebeles.' : 'Confirm Woreda transfers, conduct physical counts, and distribute goods to verified households.'}
          </p>
        </div>
      </div>

      {/* Role-Level Action Hub */}
      <div className="grid-cards" style={{ marginBottom: '1.25rem' }}>
        <Link to="/inventory" className="card card-interactive" style={{ textDecoration: 'none' }}>
          <div className="card-title"><Package size={16} /> Store Batches</div>
          <div className="card-value">{batches.filter(b => b.quantity > 0).length}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--primary)', marginTop: '0.3rem' }}>
            {officeType === 'zone' ? 'Receive Supplier Stock / Adjust' : 'View Batches / Adjust / Write-Off'}
          </div>
        </Link>

        {officeType !== 'kebele' && (
          <Link to="/requests?status=approved" className="card card-interactive" style={{ textDecoration: 'none', borderColor: toDispatch.length > 0 ? '#0284c7' : undefined }}>
            <div className="card-title"><ArrowRightLeft size={16} /> Ready for FEFO Dispatch</div>
            <div className="card-value">{toDispatch.length}</div>
            <div style={{ fontSize: '0.8rem', color: toDispatch.length > 0 ? '#0284c7' : 'var(--text-muted)', marginTop: '0.3rem', fontWeight: toDispatch.length > 0 ? 600 : 400 }}>
              Approved child office orders
            </div>
          </Link>
        )}

        {officeType !== 'zone' && (
          <Link to="/requests?status=dispatched" className="card card-interactive" style={{ textDecoration: 'none', borderColor: toReceive.length > 0 ? '#16a34a' : undefined }}>
            <div className="card-title"><ArrowRightLeft size={16} /> Awaiting Receipt Confirmation</div>
            <div className="card-value">{toReceive.length}</div>
            <div style={{ fontSize: '0.8rem', color: toReceive.length > 0 ? '#16a34a' : 'var(--text-muted)', marginTop: '0.3rem', fontWeight: toReceive.length > 0 ? 600 : 400 }}>
              In-transit shipments from parent store
            </div>
          </Link>
        )}

        <Link to="/inventory" className="card card-interactive" style={{ textDecoration: 'none' }}>
          <div className="card-title"><ClipboardCheck size={16} /> Physical Stock Counts (W7)</div>
          <div className="card-value">{counts.length}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
            Compare shelf count vs book balance
          </div>
        </Link>

        {officeType === 'kebele' && (
          <Link to="/distribution" className="card card-interactive" style={{ textDecoration: 'none', borderColor: '#16a34a' }}>
            <div className="card-title"><Send size={16} color="#16a34a" /> Counter Handover (W4)</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#16a34a', marginTop: '0.35rem' }}>
              Distribute to Households &rarr;
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              FEFO deduction, proxy collector &amp; reversal requests
            </div>
          </Link>
        )}
      </div>

      {/* Approved Orders Automatically Visible for Pickup / Dispatch */}
      {officeType !== 'kebele' && toDispatch.length > 0 && (
        <div className="table-container" style={{ marginBottom: '1.25rem', border: '1px solid #bae6fd' }}>
          <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid #bae6fd', background: '#f0f9ff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 700, color: '#0369a1' }}>
              Approved Orders Ready for Pickup &amp; FEFO Dispatch ({toDispatch.length})
            </div>
            <Link to="/requests?status=approved" className="btn btn-primary btn-sm">
              Open Dispatch Queue &rarr;
            </Link>
          </div>
          <table>
            <thead>
              <tr>
                <th>Order No</th>
                <th>Requesting Office</th>
                <th>Approved By</th>
                <th>Approved Goods</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {toDispatch.map(o => (
                <tr key={o._id}>
                  <td><strong>{o.orderNo}</strong></td>
                  <td>{o.fromLocationId?.name || '—'}</td>
                  <td style={{ fontSize: '0.82rem' }}>
                    {o.decidedBy?.fullName || 'Approving Officer'}
                    {o.decidedAt && (
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {new Date(o.decidedAt).toLocaleString()}
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: '0.82rem' }}>
                    {o.items.filter(it => it.quantityApproved > 0).map((it, idx) => (
                      <div key={idx}>
                        {it.goodsId?.name}: <strong>{it.quantityApproved}</strong> {it.goodsId?.unit}
                      </div>
                    ))}
                  </td>
                  <td>
                    <Link to={`/requests?status=approved&orderId=${o._id}`} className="btn btn-primary btn-sm">
                      FEFO Dispatch &rarr;
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Live Store Batches Table */}
      <div className="table-container">
        <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid var(--border)', fontWeight: 700 }}>
          Current Store Batches (Ordered by Earliest Expiry — FEFO)
        </div>
        <table>
          <thead>
            <tr>
              <th>Commodity</th>
              <th>Batch Number</th>
              <th>Remaining</th>
              <th>Expiry Date</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="5" style={{ textAlign: 'center' }}>Loading store batches...</td></tr>
            ) : batches.length === 0 ? (
              <tr><td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No stock batches in this store yet.</td></tr>
            ) : (
              batches.map(b => (
                <tr key={b._id}>
                  <td><strong>{b.goodsId?.name}</strong></td>
                  <td><code>{b.batchNumber}</code></td>
                  <td><strong>{b.quantity}</strong> {b.goodsId?.unit}</td>
                  <td>{new Date(b.expiryDate).toLocaleDateString()}</td>
                  <td><span className={`badge ${b.status === 'available' ? 'badge-success' : 'badge-danger'}`}>{b.status}</span></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
