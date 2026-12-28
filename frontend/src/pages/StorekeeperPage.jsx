import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import {
  Store,
  Package,
  ArrowRightLeft,
  ClipboardCheck,
  Send,
  FileText,
  Users
} from 'lucide-react';
import { CollectionLetterModal } from '../components/CollectionLetterModal';

export const StorekeeperPage = () => {
  const { user, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const officeType = user?.location?.type || user?.locationId?.type || '';
  const officeName = user?.location?.name || user?.locationId?.name || 'Your Office Store';
  const officeId = user?.location?._id || user?.locationId?._id || user?.locationId || '';

  const [batches, setBatches] = useState([]);
  const [orders, setOrders] = useState([]);
  const [counts, setCounts] = useState([]);
  const [allocationsData, setAllocationsData] = useState({ incoming: [], outgoing: [], outgoingSummaryByGoods: [] });
  const [directory, setDirectory] = useState({ childType: '', offices: [] });
  const [selectedLetter, setSelectedLetter] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async (silent = false) => {
      try {
        if (!silent) setLoading(true);
        const [invRes, ordRes, cntRes, allocRes, dirRes] = await Promise.all([
          api.get(`/inventory${officeId ? `?locationId=${officeId}` : ''}`),
          api.get('/supply-orders'),
          api.get(`/inventory/stock-counts${officeId ? `?locationId=${officeId}` : ''}`),
          api.get('/allocations').catch(() => ({ data: { success: false } })),
          api.get('/users/receiving-directory').catch(() => ({ data: { success: false } }))
        ]);
        if (invRes.data.success) setBatches(invRes.data.data || []);
        if (ordRes.data.success) setOrders(ordRes.data.data || []);
        if (cntRes.data.success) setCounts(cntRes.data.data || []);
        if (allocRes.data.success) setAllocationsData(allocRes.data.data || { incoming: [], outgoing: [], outgoingSummaryByGoods: [] });
        if (dirRes.data.success) setDirectory(dirRes.data.data || { childType: '', offices: [] });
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
            {isAm ? `የአከፋፋይ የስራ ገጽ — ${officeName} (${officeType.toUpperCase()})` : `Distributer Workstation — ${officeName} (${officeType.toUpperCase()})`}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? `የአካል ክምችት አስተዳዳሪ። ${officeType === 'zone' ? 'ከአቅራቢዎች ይቀበሉና በFEFO ለወረዳዎች ይላኩ።' : officeType === 'woreda' ? 'የዞን ዝውውሮችን ያረጋግጡና በFEFO ለቀበሌዎች ይላኩ።' : 'የወረዳ ዝውውሮችን ያረጋግጡ፣ የአካል ቆጠራ ያድርጉ እና ለተረጋገጡ አባወራዎች ያከፋፍሉ።'}`
              : `Physical stock handler. ${officeType === 'zone' ? 'Receive from suppliers & FEFO-dispatch to Woredas.' : officeType === 'woreda' ? 'Confirm Zone transfers & FEFO-dispatch to Kebeles.' : 'Confirm Woreda transfers, conduct physical counts, and distribute goods to verified households.'}`}
          </p>
        </div>
      </div>

      {/* Role-Level Action Hub */}
      <div className="grid-cards" style={{ marginBottom: '1.25rem' }}>
        <Link to="/inventory" className="card card-interactive" style={{ textDecoration: 'none' }}>
          <div className="card-title"><Package size={16} /> {isAm ? 'የመጋዘን ባቾች' : 'Store Batches'}</div>
          <div className="card-value">{batches.filter(b => b.quantity > 0).length}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--primary)', marginTop: '0.3rem' }}>
            {isAm
              ? officeType === 'zone' ? 'ከአቅራቢ ክምችት ይቀበሉ / ያስተካክሉ' : 'ባቾችን ይመልከቱ / ያስተካክሉ'
              : officeType === 'zone' ? 'Receive Supplier Stock / Adjust' : 'View Batches / Adjust / Write-Off'}
          </div>
        </Link>

        {officeType !== 'kebele' && (
          <Link to="/requests?status=approved" className="card card-interactive" style={{ textDecoration: 'none', borderColor: toDispatch.length > 0 ? '#0284c7' : undefined }}>
            <div className="card-title"><ArrowRightLeft size={16} /> {isAm ? 'ለFEFO መላክ ዝግጁ' : 'Ready for FEFO Dispatch'}</div>
            <div className="card-value">{toDispatch.length}</div>
            <div style={{ fontSize: '0.8rem', color: toDispatch.length > 0 ? '#0284c7' : 'var(--text-muted)', marginTop: '0.3rem', fontWeight: toDispatch.length > 0 ? 600 : 400 }}>
              {isAm ? 'የጸደቁ የበታች ቢሮ ትዕዛዞች' : 'Approved child office orders'}
            </div>
          </Link>
        )}

        {officeType !== 'zone' && (
          <Link to="/requests?status=dispatched" className="card card-interactive" style={{ textDecoration: 'none', borderColor: toReceive.length > 0 ? '#16a34a' : undefined }}>
            <div className="card-title"><ArrowRightLeft size={16} /> {isAm ? 'የመቀበያ ማረጋገጫ በመጠባበቅ ላይ' : 'Awaiting Receipt Confirmation'}</div>
            <div className="card-value">{toReceive.length}</div>
            <div style={{ fontSize: '0.8rem', color: toReceive.length > 0 ? '#16a34a' : 'var(--text-muted)', marginTop: '0.3rem', fontWeight: toReceive.length > 0 ? 600 : 400 }}>
              {isAm ? 'ከወላጅ መጋዘን በጉዞ ላይ ያሉ ጭነቶች' : 'In-transit shipments from parent store'}
            </div>
          </Link>
        )}

        <Link to="/inventory" className="card card-interactive" style={{ textDecoration: 'none' }}>
          <div className="card-title"><ClipboardCheck size={16} /> {isAm ? 'የአካል ክምችት ቆጠራዎች (W7)' : 'Physical Stock Counts (W7)'}</div>
          <div className="card-value">{counts.length}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
            {isAm ? 'የመደርደሪያ ቆጠራ ከመዝገብ ቀሪ ጋር ያነጻጽሩ' : 'Compare shelf count vs book balance'}
          </div>
        </Link>

        {officeType === 'kebele' && (
          <Link to="/distribution" className="card card-interactive" style={{ textDecoration: 'none', borderColor: '#16a34a' }}>
            <div className="card-title"><Send size={16} color="#16a34a" /> {isAm ? 'የመስኮት ርክክብ (W4)' : 'Counter Handover (W4)'}</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#16a34a', marginTop: '0.35rem' }}>
              {isAm ? 'ለአባወራዎች ያከፋፍሉ →' : 'Distribute to Households →'}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              {isAm ? 'የFEFO ቅናሽ፣ ወኪል እና የተመላሽ ጥያቄዎች' : 'FEFO deduction, proxy collector & reversal requests'}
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
                  <td>
                    <strong>{o.orderNo}</strong>
                    {o.collectionLetterNo && (
                      <div style={{ fontSize: '0.75rem', color: '#166534' }}>
                        Letter: <code>{o.collectionLetterNo}</code>
                      </div>
                    )}
                  </td>
                  <td>
                    {o.fromLocationId?.name || '—'}
                    {o.assignedDistributerId && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Collector: {o.assignedDistributerId.fullName}
                      </div>
                    )}
                  </td>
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

      {/* Assigned Collection Letters for Receiving Distributers (Woreda / Kebele) */}
      {officeType !== 'zone' && allocationsData.incoming?.some(a => a.letterNo) && (
        <div className="table-container" style={{ marginBottom: '1.25rem', border: '1px solid #bbf7d0' }}>
          <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid #bbf7d0', background: '#f0fdf4', fontWeight: 700, color: '#166534', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={16} /> Official Collection Letters for Pickup
          </div>
          <table>
            <thead>
              <tr>
                <th>Letter No</th>
                <th>Commodity</th>
                <th>Quantity</th>
                <th>Supplying Office</th>
                <th>Authorized Collector</th>
                <th>Status</th>
                <th>Document</th>
              </tr>
            </thead>
            <tbody>
              {allocationsData.incoming.filter(a => a.letterNo).map(a => (
                <tr key={a._id}>
                  <td><code>{a.letterNo}</code></td>
                  <td><strong>{a.goodsId?.name}</strong></td>
                  <td><strong>{a.allocatedQuantity}</strong> {a.goodsId?.unit}</td>
                  <td>{a.fromLocationId?.name}</td>
                  <td>{a.assignedDistributerId?.fullName || '—'}</td>
                  <td><span className="badge badge-info">{a.status.replace(/_/g, ' ')}</span></td>
                  <td>
                    <button type="button" className="btn btn-success btn-sm" onClick={() => setSelectedLetter(a)}>
                      <FileText size={13} /> View / Print Letter
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Allocated Goods Summary & Breakdown Set by Officer (Zone -> Woredas, Woreda -> Kebeles) */}
      {officeType !== 'kebele' && (
        <div className="table-container" style={{ marginBottom: '1.25rem' }}>
          <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid var(--border)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Package size={16} color="var(--primary)" />
            Monthly Allocated Goods for {officeType === 'zone' ? 'Woredas' : 'Kebeles'} (Set by {officeType === 'zone' ? 'Zone' : 'Woreda'} Officer)
          </div>
          {allocationsData.outgoingSummaryByGoods?.length > 0 && (
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', padding: '0.75rem 1rem', background: '#f8fafc', borderBottom: '1px solid var(--border)' }}>
              {allocationsData.outgoingSummaryByGoods.map(s => (
                <div key={s.goodsId} style={{ padding: '0.5rem 0.75rem', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.82rem' }}>
                  <strong>{s.goodsName}:</strong> Total Allocated <strong>{s.totalAllocated} {s.unit}</strong> across {s.officesCount} {officeType === 'zone' ? 'Woreda(s)' : 'Kebele(s)'} (Pending Pickup: {s.totalPendingPickup} {s.unit})
                </div>
              ))}
            </div>
          )}
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>{officeType === 'zone' ? 'Woreda' : 'Kebele'}</th>
                <th>Commodity</th>
                <th>Allocated Qty</th>
                <th>Collection Letter</th>
                <th>Authorized Distributer</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(allocationsData.outgoing || []).length === 0 ? (
                <tr><td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No monthly allocations set by officer yet.</td></tr>
              ) : (
                (allocationsData.outgoing || []).map(a => (
                  <tr key={a._id}>
                    <td><code>{a.periodKey}</code></td>
                    <td><strong>{a.toLocationId?.name}</strong></td>
                    <td>{a.goodsId?.name}</td>
                    <td><strong>{a.allocatedQuantity}</strong> {a.goodsId?.unit}</td>
                    <td>
                      {a.letterNo ? (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedLetter(a)}>
                          <FileText size={13} /> {a.letterNo}
                        </button>
                      ) : 'Pending Letter'}
                    </td>
                    <td>{a.assignedDistributerId?.fullName || '—'}</td>
                    <td><span className="badge badge-info">{a.status.replace(/_/g, ' ')}</span></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Verified Receiving Distributers Directory from Officer */}
      {officeType !== 'kebele' && directory.offices?.length > 0 && (
        <div className="table-container" style={{ marginBottom: '1.25rem' }}>
          <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid var(--border)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Users size={16} color="#0284c7" />
            Verified {directory.childType === 'woreda' ? 'Woreda' : 'Kebele'} Distributers &amp; Valid Officers Directory
          </div>
          <table>
            <thead>
              <tr>
                <th>{directory.childType === 'woreda' ? 'Woreda' : 'Kebele'}</th>
                <th>Valid Officer(s)</th>
                <th>Registered Receiving Distributer(s)</th>
              </tr>
            </thead>
            <tbody>
              {directory.offices.map(off => (
                <tr key={off._id}>
                  <td><strong>{off.name}</strong> <code style={{ fontSize: '0.75rem' }}>{off.code}</code></td>
                  <td style={{ fontSize: '0.82rem' }}>
                    {off.validOfficers?.length > 0
                      ? off.validOfficers.map(o => (
                          <div key={o._id}>{o.fullName} (<code>{o.username}</code>{o.phone ? `, ${o.phone}` : ''})</div>
                        ))
                      : <span style={{ color: 'var(--text-muted)' }}>No active officer</span>}
                  </td>
                  <td style={{ fontSize: '0.82rem' }}>
                    {off.distributers?.length > 0
                      ? off.distributers.map(d => (
                          <div key={d._id}><strong>{d.fullName}</strong> (<code>{d.username}</code>{d.phone ? `, ${d.phone}` : ''})</div>
                        ))
                      : <span style={{ color: 'var(--text-muted)' }}>No active distributer registered</span>}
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

      <CollectionLetterModal allocation={selectedLetter} onClose={() => setSelectedLetter(null)} />
    </div>
  );
};
