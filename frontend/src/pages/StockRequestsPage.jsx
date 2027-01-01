import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { extractApiErrorMessage } from '../utils/formValidators';
import {
  ArrowRightLeft,
  PlusCircle,
  CheckCircle,
  XCircle,
  Truck,
  AlertTriangle,
  X,
  FileCheck,
  Printer
} from 'lucide-react';

export const StockRequestsPage = () => {
  const { user, hasRole, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const [searchParams, setSearchParams] = useSearchParams();
  const currentUserId = (user?.id || user?._id || '').toString();
  const userLocationId = user?.location?._id || user?.locationId?._id || user?.locationId || '';
  const userLocationType = user?.location?.type || user?.locationId?.type || '';

  const [orders, setOrders] = useState([]);
  const [goodsList, setGoodsList] = useState([]);
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '');
  const [loading, setLoading] = useState(true);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDecideModal, setShowDecideModal] = useState(false);
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [showAcknowledgeModal, setShowAcknowledgeModal] = useState(false);
  const [cancelModal, setCancelModal] = useState({ open: false, order: null, error: '' });
  const [rejectModal, setRejectModal] = useState({ open: false, order: null, reason: '', error: '' });

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [parentAvailableStock, setParentAvailableStock] = useState({});
  const [allocationPlan, setAllocationPlan] = useState(null);
  const [dispatchPreview, setDispatchPreview] = useState([]);

  // Forms
  const [orderItems, setOrderItems] = useState([{ goodsId: '', quantityRequested: '' }]);
  const [decisionType, setDecisionType] = useState('approve');
  const [decisionNote, setDecisionNote] = useState('');
  const [approvedQuantities, setApprovedQuantities] = useState({});
  const [receivedInputs, setReceivedInputs] = useState({});
  const [transferNoteInput, setTransferNoteInput] = useState('');
  const [receiptRemark, setReceiptRemark] = useState('');
  const [ackShortageStatus, setAckShortageStatus] = useState('accepted');
  const [ackShortageReason, setAckShortageReason] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fetchData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const apiStatus = ['received', 'received_with_shortage'].includes(statusFilter)
        ? statusFilter
        : '';
      const params = apiStatus ? { status: apiStatus } : {};
      const [ordRes, gRes] = await Promise.all([
        api.get('/supply-orders', { params }),
        api.get('/goods')
      ]);
      if (ordRes.data.success) setOrders(ordRes.data.data || []);
      if (gRes.data.success) setGoodsList(gRes.data.data || []);
    } catch (err) {
      if (!silent) setErrorMsg(extractApiErrorMessage(err, isAm ? 'መላኪያዎችን መጫን አልተቻለም' : 'Failed to load deliveries'));
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    const urlStatus = searchParams.get('status') || '';
    if (urlStatus !== statusFilter) {
      setStatusFilter(urlStatus);
    }
  }, [searchParams]);

  useEffect(() => {
    fetchData();
    const timer = setInterval(() => fetchData(true), 15000);
    return () => clearInterval(timer);
  }, [statusFilter]);

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const validItems = orderItems.filter(i => i.goodsId && Number(i.quantityRequested) > 0);
    if (validItems.length === 0) {
      setErrorMsg('Select at least one commodity and a positive quantity.');
      return;
    }

    try {
      const res = await api.post('/supply-orders', {
        fromLocationId: userLocationId,
        items: validItems.map(i => ({ goodsId: i.goodsId, quantityRequested: Number(i.quantityRequested) }))
      });
      if (res.data.success) {
        setSuccessMsg(`Supply Order ${res.data.data.orderNo} submitted to parent office.`);
        setShowCreateModal(false);
        setOrderItems([{ goodsId: '', quantityRequested: '' }]);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to submit supply order'));
    }
  };

  const handleFillFromQuotaPlan = async () => {
    setErrorMsg('');
    try {
      const res = await api.get('/supply-orders/allocation-plan');
      if (res.data.success) {
        const plan = res.data.data;
        setAllocationPlan(plan);
        const needed = (plan.commodities || [])
          .filter(c => c.netOrderRecommended > 0)
          .map(c => ({
            goodsId: c.goodsId,
            quantityRequested: String(c.netOrderRecommended)
          }));
        if (needed.length === 0) {
          setErrorMsg('Current store stock already covers 100% of verified household monthly quotas (0 net shortage).');
          return;
        }
        setOrderItems(needed);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to calculate monthly quota demand'));
    }
  };

  const openDecideModal = async (order) => {
    setErrorMsg('');
    try {
      const [res, planRes] = await Promise.all([
        api.get(`/supply-orders/${order._id}`),
        api.get('/supply-orders/allocation-plan').catch(() => ({ data: { success: false } }))
      ]);
      if (res.data.success) {
        const detailed = res.data.data.order;
        setSelectedOrder(detailed);
        const availMap = res.data.data.parentAvailableStock || {};
        setParentAvailableStock(availMap);
        if (planRes.data.success) setAllocationPlan(planRes.data.data);
        const init = {};
        detailed.items.forEach(item => {
          const gid = item.goodsId?._id || item.goodsId;
          const avail = availMap[gid] ?? item.quantityRequested;
          init[gid] = Math.min(item.quantityRequested, avail);
        });
        setApprovedQuantities(init);
        setDecisionType('approve');
        setDecisionNote('');
        setShowDecideModal(true);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to load parent stock availability'));
    }
  };

  const handleDecideOrder = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const itemsApproved = Object.entries(approvedQuantities).map(([goodsId, qty]) => ({
        goodsId,
        quantityApproved: Number(qty)
      }));

      const res = await api.post(`/supply-orders/${selectedOrder._id}/decide`, {
        decision: decisionType,
        decisionNote,
        itemsApproved: decisionType === 'approve' ? itemsApproved : []
      });
      if (res.data.success) {
        setSuccessMsg(`Supply Order ${selectedOrder.orderNo} ${decisionType}d.`);
        setShowDecideModal(false);
        setSelectedOrder(null);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to decide supply order'));
    }
  };

  const handleCancelOrder = (order) => {
    setCancelModal({ open: true, order, error: '' });
  };

  const handleConfirmCancelOrder = async () => {
    if (!cancelModal.order) return;
    try {
      const res = await api.post(`/supply-orders/${cancelModal.order._id}/cancel`);
      if (res.data.success) {
        setSuccessMsg(`Supply Order ${cancelModal.order.orderNo} cancelled.`);
        setCancelModal({ open: false, order: null, error: '' });
        fetchData();
      }
    } catch (err) {
      setCancelModal(prev => ({ ...prev, error: extractApiErrorMessage(err, 'Failed to cancel supply order') }));
    }
  };

  const openDispatchModal = async (order) => {
    setErrorMsg('');
    try {
      const res = await api.get(`/supply-orders/${order._id}/dispatch-preview`);
      if (res.data.success) {
        setSelectedOrder(order);
        setDispatchPreview(res.data.data || []);
        setShowDispatchModal(true);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to preview FEFO dispatch batches'));
    }
  };

  const handleConfirmDispatch = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const res = await api.post(`/supply-orders/${selectedOrder._id}/dispatch`, {});
      if (res.data.success) {
        const tn = res.data.data?.transfer_note_number;
        setSuccessMsg(
          `Supply Order ${selectedOrder.orderNo} dispatched via FEFO.${tn ? ` Transfer Note: ${tn}` : ''}`
        );
        setShowDispatchModal(false);
        setSelectedOrder(null);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to dispatch supply order'));
    }
  };

  const handleRejectCollection = async (e) => {
    e.preventDefault();
    if (!rejectModal.order) return;
    const cleanReason = rejectModal.reason.trim();
    if (cleanReason.length < 5) {
      setRejectModal(prev => ({
        ...prev,
        error: isAm ? 'ምክንያቱ ቢያንስ 5 ፊደላት መሆን አለበት።' : 'Rejection reason must be at least 5 characters.'
      }));
      return;
    }

    try {
      const res = await api.post(`/supply-orders/${rejectModal.order._id}/reject-collection`, {
        reason: cleanReason
      });
      if (res.data.success) {
        setSuccessMsg(
          isAm
            ? `የትዕዛዝ ${rejectModal.order.orderNo} መሰብሰብ ውድቅ ተደርጓል፤ የወረዳው ኃላፊ ተነግሮታል።`
            : `Collection rejected for order ${rejectModal.order.orderNo}; receiving officer notified.`
        );
        setRejectModal({ open: false, order: null, reason: '', error: '' });
        fetchData();
      }
    } catch (err) {
      setRejectModal(prev => ({
        ...prev,
        error: extractApiErrorMessage(err, isAm ? 'መሰብሰብን ውድቅ ማድረግ አልተቻለም' : 'Failed to reject collection')
      }));
    }
  };

  const openReceiveModal = (order) => {
    setErrorMsg('');
    setSelectedOrder(order);
    const init = {};
    order.items.forEach(item => {
      if (item.quantitySent > 0) {
        const gid = item.goodsId?._id || item.goodsId;
        init[gid] = item.quantitySent;
      }
    });
    setReceivedInputs(init);
    setTransferNoteInput(order.transfer_note_number || '');
    setReceiptRemark('');
    setShowReceiveModal(true);
  };

  const isReceiveShortage = () => {
    if (!selectedOrder) return false;
    return selectedOrder.items.some(it => {
      if (it.quantitySent <= 0) return false;
      const gid = it.goodsId?._id || it.goodsId;
      const val = Number(receivedInputs[gid] ?? 0);
      return val < it.quantitySent;
    });
  };

  const handleConfirmReceipt = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setErrorMsg('');
    setSuccessMsg('');

    const cleanTN = transferNoteInput.trim();
    if (!cleanTN) {
      setErrorMsg('Transfer note number is required to confirm receipt.');
      return;
    }

    const cleanRemark = receiptRemark.trim();
    if (isReceiveShortage() && cleanRemark.length < 10) {
      setErrorMsg('A receipt remark of at least 10 characters is required when received quantity is less than sent.');
      return;
    }

    try {
      const receivedItems = Object.entries(receivedInputs).map(([goodsId, quantityReceived]) => ({
        goodsId,
        quantityReceived: Number(quantityReceived)
      }));

      const res = await api.post(`/supply-orders/${selectedOrder._id}/receive`, {
        transfer_note_number: cleanTN,
        receivedItems,
        receipt_remark: cleanRemark || null
      });
      if (res.data.success) {
        setSuccessMsg(res.data.message);
        setShowReceiveModal(false);
        setSelectedOrder(null);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to confirm receipt'));
    }
  };

  const openDetailModal = async (order) => {
    setErrorMsg('');
    try {
      const res = await api.get(`/supply-orders/${order._id}`);
      if (res.data.success && res.data.data?.order) {
        setSelectedOrder(res.data.data.order);
      } else {
        setSelectedOrder(order);
      }
    } catch {
      setSelectedOrder(order);
    }
    setShowNoteModal(true);
  };

  const openAcknowledgeModal = (order) => {
    setErrorMsg('');
    setSelectedOrder(order);
    setAckShortageStatus(
      order.shortage_status === 'accepted' || order.shortage_status === 'under_investigation'
        ? order.shortage_status
        : 'accepted'
    );
    setAckShortageReason(order.shortage_reason || '');
    setShowAcknowledgeModal(true);
  };

  const handleAcknowledgeShortage = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setErrorMsg('');
    setSuccessMsg('');

    const cleanReason = ackShortageReason.trim();
    if (cleanReason.length < 10) {
      setErrorMsg('Shortage reason must be at least 10 characters.');
      return;
    }

    try {
      const res = await api.post(`/supply-orders/${selectedOrder._id}/acknowledge-shortage`, {
        shortage_status: ackShortageStatus,
        shortage_reason: cleanReason
      });
      if (res.data.success) {
        setSuccessMsg(res.data.message || 'Shortage status updated.');
        setShowAcknowledgeModal(false);
        setSelectedOrder(res.data.data || null);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to acknowledge shortage'));
    }
  };

  const statusLabel = (st) => {
    const map = {
      pending: 'Pending',
      approved: 'Approved',
      dispatched: 'Sent',
      received: 'Received',
      received_with_shortage: 'Received (Shortage)',
      rejected: 'Rejected',
      cancelled: 'Cancelled'
    };
    return map[st] || (st ? st.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : '');
  };

  const shortageStatusBadge = (st) => {
    if (st === 'accepted') return { cls: 'badge-success', label: 'Shortage Accepted' };
    if (st === 'under_investigation') return { cls: 'badge-warning', label: 'Under Investigation' };
    return { cls: 'badge-danger', label: 'Pending Officer Review' };
  };

  const isApprovingOfficerForOrder = (order) => {
    if (!order) return false;
    const toId = (order.toLocationId?._id || order.toLocationId || '').toString();
    const decidedById = (order.decidedBy?._id || order.decidedBy || '').toString();
    const decidedByInactive = Boolean(order.decidedBy?.status && order.decidedBy.status !== 'active');
    return (
      hasRole('zone_officer', 'woreda_officer') &&
      Boolean(userLocationId) &&
      toId === userLocationId.toString() &&
      Boolean(currentUserId) &&
      (decidedById === currentUserId || decidedByInactive)
    );
  };

  const statusBadge = (st) => {
    const map = {
      pending: 'badge-warning',
      approved: 'badge-info',
      dispatched: 'badge-info',
      received: 'badge-success',
      received_with_shortage: 'badge-danger',
      rejected: 'badge-danger',
      cancelled: 'badge-secondary'
    };
    return map[st] || 'badge-secondary';
  };

  const canSubmitOrder = hasRole('woreda_officer', 'kebele_officer') && userLocationType !== 'zone';

  const handleFilterChange = (st) => {
    setStatusFilter(st);
    if (st) {
      setSearchParams({ status: st });
    } else {
      setSearchParams({});
    }
  };

  const approvedToDispatchCount = hasRole('distributer')
    ? orders.filter(o => (o.toLocationId?._id || o.toLocationId)?.toString() === userLocationId?.toString() && o.status === 'approved').length
    : 0;
  const approvedForPickupCount = hasRole('woreda_officer', 'kebele_officer')
    ? orders.filter(o => (o.fromLocationId?._id || o.fromLocationId)?.toString() === userLocationId?.toString() && o.status === 'approved').length
    : 0;

  const displayedOrders = orders.filter((o) => {
    const toId = (o.toLocationId?._id || o.toLocationId || '').toString();
    const isSender = Boolean(userLocationId) && toId === userLocationId.toString();

    if (statusFilter === 'waiting') {
      if (isSender) {
        return o.status === 'pending' || o.status === 'approved' || o.status === 'dispatched';
      }
      return o.status === 'pending' || o.status === 'approved';
    }
    if (statusFilter === 'dispatched') {
      if (isSender) {
        return o.status === 'received' || o.status === 'received_with_shortage';
      }
      return o.status === 'dispatched';
    }
    if (statusFilter === 'pending' || statusFilter === 'approved') {
      return o.status === statusFilter;
    }
    if (statusFilter === 'received') {
      return o.status === 'received' && !isSender;
    }
    if (statusFilter === 'received_with_shortage') {
      return o.status === 'received_with_shortage';
    }
    return true;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ArrowRightLeft size={22} color="var(--primary)" />
            {isAm ? 'መላኪያዎች' : 'Deliveries'}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? 'ጸድቋል → ተልኳል → ደርሷል።'
              : 'Approved → Sent → Received.'}
          </p>
        </div>

        {canSubmitOrder && (
          <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
            <PlusCircle size={16} /> {isAm ? 'እቃ ይጠይቁ' : 'Request Goods'}
          </button>
        )}
      </div>

      {approvedToDispatchCount > 0 && (
        <div className="alert-banner alert-info" style={{ marginBottom: '1rem', background: '#eff6ff', borderColor: '#bfdbfe', color: '#1e40af' }}>
          <Truck size={16} />
          <span>
            <strong>{approvedToDispatchCount} Approved Order(s) Ready:</strong> When the requesting office&apos;s Distributer arrives with their printed Approval Document, verify the Order No and click <strong>FEFO Dispatch</strong>.
          </span>
        </div>
      )}

      {approvedForPickupCount > 0 && (
        <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}>
          <CheckCircle size={16} />
          <span>
            <strong>{approvedForPickupCount} Order(s) Approved:</strong> Click <strong>Print Approval</strong> on the order below and give the printed document to your Distributer to collect goods from the parent store.
          </span>
        </div>
      )}

      {successMsg && (
        <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}>
          <CheckCircle size={16} /> {successMsg}
        </div>
      )}
      {errorMsg && (
        <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
          <AlertTriangle size={16} /> {errorMsg}
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        {[
          { key: '', label: isAm ? 'ሁሉም' : 'All' },
          { key: 'waiting', label: isAm ? 'በመጠባበቅ' : 'Waiting' },
          { key: 'dispatched', label: isAm ? 'ተልኳል' : 'Sent' },
          { key: 'received', label: isAm ? 'ደርሷል' : 'Received' },
          { key: 'received_with_shortage', label: isAm ? 'እጥረት' : 'Shortage' }
        ].map(tab => {
          const isActiveTab =
            statusFilter === tab.key ||
            (tab.key === 'waiting' && (statusFilter === 'pending' || statusFilter === 'approved'));
          return (
            <button
              key={tab.key || 'all'}
              className={`btn btn-sm ${isActiveTab ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => handleFilterChange(tab.key)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th>{isAm ? 'የትዕዛዝ ቁጥር' : 'Order No'}</th>
              <th>{isAm ? 'ከ' : 'From'}</th>
              <th>{isAm ? 'ወደ' : 'To'}</th>
              <th>{isAm ? 'እቃዎች' : 'Items'}</th>
              <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
              <th>{isAm ? 'ድርጊቶች' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="6" style={{ textAlign: 'center' }}>{isAm ? 'መላኪያዎችን በመጫን ላይ...' : 'Loading deliveries...'}</td></tr>
            ) : displayedOrders.length === 0 ? (
              <tr><td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{isAm ? 'ምንም መላኪያ አልተገኘም።' : 'No deliveries found.'}</td></tr>
            ) : (
              displayedOrders.map(order => {
                const fromId = order.fromLocationId?._id || order.fromLocationId;
                const toId = order.toLocationId?._id || order.toLocationId;
                const isRequesterOffice = userLocationId && fromId?.toString() === userLocationId.toString();
                const isSupplierOffice = userLocationId && toId?.toString() === userLocationId.toString();

                const canDecide = hasRole('zone_officer', 'woreda_officer') && isSupplierOffice && order.status === 'pending';
                const canCancel = hasRole('woreda_officer', 'kebele_officer') && isRequesterOffice && order.status === 'pending';
                const canDispatch = hasRole('distributer') && isSupplierOffice && order.status === 'approved';
                const canReceive = hasRole('distributer') && isRequesterOffice && order.status === 'dispatched';
                const canAcknowledgeShortage =
                  order.status === 'received_with_shortage' && isApprovingOfficerForOrder(order);
                const sBadge = shortageStatusBadge(order.shortage_status);

                return (
                  <tr key={order._id}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <strong>{order.orderNo}</strong>
                    </td>
                    <td>{order.toLocationId?.name || '—'}</td>
                    <td>{order.fromLocationId?.name || '—'}</td>
                    <td style={{ fontSize: '0.82rem' }}>
                      {order.items.map((it, idx) => {
                        const itemName = isAm ? (it.goodsId?.nameAm || it.goodsId?.name) : it.goodsId?.name;
                        const unit = it.goodsId?.unit || '';
                        const mainQty = it.quantitySent || it.quantityApproved || it.quantityRequested || 0;
                        const isShortageConfirmed = order.status === 'received_with_shortage';
                        const shortQty = isShortageConfirmed ? Number(it.shortageQuantity || 0) : 0;
                        return (
                          <div key={idx}>
                            <strong>{itemName} {mainQty} {unit}</strong>
                            {isShortageConfirmed && shortQty > 0 && (
                              <span style={{ color: 'var(--danger)', fontWeight: 700, marginLeft: '0.35rem' }}>
                                ({isAm ? 'የደረሰ' : 'Received'}: {it.quantityReceived ?? 0} {unit}, {isAm ? 'እጥረት' : 'Short'}: {shortQty} {unit})
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </td>
                    <td>
                      <div>
                        <span className={`badge ${statusBadge(order.status)}`}>
                          {statusLabel(order.status)}
                        </span>
                      </div>
                      {order.status === 'received_with_shortage' && (
                        <div style={{ marginTop: '0.25rem' }}>
                          <span className={`badge ${sBadge.cls}`} style={{ fontSize: '0.7rem' }}>
                            {sBadge.label}
                          </span>
                        </div>
                      )}
                      {order.status === 'rejected' && order.collectionRejectionReason && (
                        <div style={{ marginTop: '0.25rem', fontSize: '0.74rem', color: 'var(--danger)' }}>
                          {isAm ? 'ምክንያት፡' : 'Reason:'} {order.collectionRejectionReason}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {canDecide && (
                          <button className="btn btn-primary btn-sm" onClick={() => openDecideModal(order)}>
                            Review / Decide
                          </button>
                        )}
                        {canCancel && (
                          <button className="btn btn-secondary btn-sm" onClick={() => handleCancelOrder(order)}>
                            <XCircle size={13} /> Cancel
                          </button>
                        )}
                        {canDispatch && (
                          <>
                            <button className="btn btn-primary btn-sm" onClick={() => openDispatchModal(order)}>
                              <Truck size={13} /> FEFO Dispatch
                            </button>
                            {(order.collectionLetterNo || order.allocationId) && (
                              <button
                                className="btn btn-danger btn-sm"
                                onClick={() => setRejectModal({ open: true, order, reason: '', error: '' })}
                              >
                                <XCircle size={13} /> {isAm ? 'መሰብሰብን ውድቅ አድርግ' : 'Reject Collection'}
                              </button>
                            )}
                          </>
                        )}
                        {canReceive && (
                          <button className="btn btn-primary btn-sm" onClick={() => openReceiveModal(order)}>
                            <FileCheck size={13} /> Confirm Receipt
                          </button>
                        )}
                        {canAcknowledgeShortage && (
                          <button className="btn btn-primary btn-sm" onClick={() => openAcknowledgeModal(order)}>
                            <AlertTriangle size={13} /> {order.shortage_status === 'none' ? 'Acknowledge Shortage' : 'Update Shortage Status'}
                          </button>
                        )}
                        <button
                          className={`btn btn-sm ${order.status === 'approved' ? 'btn-success' : 'btn-secondary'}`}
                          onClick={() => openDetailModal(order)}
                        >
                          <Printer size={13} />{' '}
                          {order.status === 'approved'
                            ? 'Print Approval'
                            : ['dispatched', 'received', 'received_with_shortage'].includes(order.status)
                              ? 'Print Transfer Note'
                              : 'Details'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal: Submit Supply Order */}
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h3>Submit Supply Order to Parent Office</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowCreateModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleCreateOrder}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', background: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.6rem 0.75rem', borderRadius: '6px', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.8rem', color: '#1e3a8a' }}>
                  Auto-calculate net quantities from verified households&apos; monthly quota minus store stock:
                </span>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleFillFromQuotaPlan}>
                  Calculate Quota Need
                </button>
              </div>
              {orderItems.map((item, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 130px auto', gap: '0.5rem', marginBottom: '0.65rem' }}>
                  <select
                    className="form-control"
                    required
                    value={item.goodsId}
                    onChange={e => {
                      const next = [...orderItems];
                      next[idx].goodsId = e.target.value;
                      setOrderItems(next);
                    }}
                  >
                    <option value="">Select Commodity...</option>
                    {goodsList.map(g => (
                      <option key={g._id} value={g._id}>{g.name} ({g.unit})</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="form-control"
                    required
                    placeholder="Qty"
                    value={item.quantityRequested}
                    onChange={e => {
                      const next = [...orderItems];
                      next[idx].quantityRequested = e.target.value;
                      setOrderItems(next);
                    }}
                  />
                  {orderItems.length > 1 && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOrderItems(orderItems.filter((_, i) => i !== idx))}>
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setOrderItems([...orderItems, { goodsId: '', quantityRequested: '' }])}
              >
                + Add Commodity
              </button>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.25rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowCreateModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Submit Order</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Approve / Reject Order (shows parent available unexpired stock) */}
      {showDecideModal && selectedOrder && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '580px' }}>
            <div className="modal-header">
              <h3>Review Order {selectedOrder.orderNo} ({selectedOrder.fromLocationId?.name})</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowDecideModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleDecideOrder}>
              <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                  <input type="radio" checked={decisionType === 'approve'} onChange={() => setDecisionType('approve')} />
                  Approve (Full or Partial)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                  <input type="radio" checked={decisionType === 'reject'} onChange={() => setDecisionType('reject')} />
                  Reject with Reason
                </label>
              </div>

              {decisionType === 'approve' && (
                <div style={{ marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Approved quantity cannot exceed parent store&apos;s available unexpired stock.
                    </span>
                    {allocationPlan && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          const childId = (selectedOrder.fromLocationId?._id || selectedOrder.fromLocationId)?.toString();
                          const next = { ...approvedQuantities };
                          selectedOrder.items.forEach(it => {
                            const gid = (it.goodsId?._id || it.goodsId)?.toString();
                            const comm = (allocationPlan.commodities || []).find(c => c.goodsId?.toString() === gid);
                            const childRow = (comm?.byChild || []).find(ch => ch.locationId?.toString() === childId);
                            const avail = parentAvailableStock[gid] || 0;
                            if (childRow) {
                              next[gid] = Math.min(it.quantityRequested, avail, childRow.fairAllocated);
                            }
                          });
                          setApprovedQuantities(next);
                        }}
                      >
                        Apply Fair-Balanced Share
                      </button>
                    )}
                  </div>
                  {selectedOrder.items.map(it => {
                    const gid = it.goodsId?._id || it.goodsId;
                    const available = parentAvailableStock[gid] || 0;
                    const childId = (selectedOrder.fromLocationId?._id || selectedOrder.fromLocationId)?.toString();
                    const comm = (allocationPlan?.commodities || []).find(c => c.goodsId?.toString() === gid?.toString());
                    const childRow = (comm?.byChild || []).find(ch => ch.locationId?.toString() === childId);
                    return (
                      <div key={gid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem', background: '#f8fafc', borderRadius: '6px', marginBottom: '0.5rem' }}>
                        <div>
                          <strong>{it.goodsId?.name}</strong> ({it.goodsId?.unit})
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            Requested: {it.quantityRequested} • Parent Available: <strong>{available}</strong>
                            {childRow && (
                              <>
                                {' '}• Quota Need: <strong>{childRow.netNeed}</strong> • Fair Share: <strong style={{ color: 'var(--primary)' }}>{childRow.fairAllocated}</strong>
                              </>
                            )}
                          </div>
                        </div>
                        <input
                          type="number"
                          min="0"
                          max={Math.min(it.quantityRequested, available)}
                          step="0.01"
                          className="form-control"
                          style={{ width: '120px' }}
                          value={approvedQuantities[gid] ?? 0}
                          onChange={e => setApprovedQuantities({ ...approvedQuantities, [gid]: e.target.value })}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="form-group">
                <label>{decisionType === 'reject' ? 'Rejection Reason (Mandatory)' : 'Decision Note (Optional)'}</label>
                <textarea
                  className="form-control"
                  rows={2}
                  required={decisionType === 'reject'}
                  value={decisionNote}
                  onChange={e => setDecisionNote(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowDecideModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">
                  Confirm {decisionType === 'approve' ? 'Approval' : 'Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: FEFO Dispatch Preview & Confirm */}
      {showDispatchModal && selectedOrder && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '580px' }}>
            <div className="modal-header">
              <h3>FEFO Dispatch Preview — {selectedOrder.orderNo}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowDispatchModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleConfirmDispatch}>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                Batches are automatically selected earliest-expiry-first (FEFO). Confirming deducts stock from your office store and generates a sequential Transfer Note Number atomically.
              </p>
              {dispatchPreview.map((item, idx) => (
                <div key={idx} style={{ padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', marginBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                    <strong>{item.goods?.name}</strong>
                    <span>Approved: <strong>{item.quantityApproved} {item.goods?.unit}</strong></span>
                  </div>
                  {!item.sufficient && (
                    <div style={{ color: 'var(--danger)', fontSize: '0.8rem', fontWeight: 600 }}>
                      Insufficient unexpired stock! Shortfall: {item.shortfall}
                    </div>
                  )}
                  {(item.proposedBatches || []).map((b, bIdx) => (
                    <div key={bIdx} style={{ fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', color: '#334155' }}>
                      <span>Batch {b.batchNumber} (Exp: {new Date(b.expiryDate).toLocaleDateString()})</span>
                      <span>Take: <strong>{b.proposedQuantity}</strong></span>
                    </div>
                  ))}
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowDispatchModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={dispatchPreview.some(p => !p.sufficient)}>
                  Confirm FEFO Dispatch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirm Physical Receipt */}
      {showReceiveModal && selectedOrder && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '560px' }}>
            <div className="modal-header">
              <h3>Confirm Receipt — {selectedOrder.orderNo}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowReceiveModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleConfirmReceipt}>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                Enter the Transfer Note Number from the dispatched shipment and the actual quantities arrived. Stock is added to your office only upon confirmation.
              </p>
              <div className="form-group">
                <label>Transfer Note Number (Required) *</label>
                <input
                  type="text"
                  className="form-control"
                  required
                  placeholder="e.g. TN-NSZ-2026-12-0001"
                  value={transferNoteInput}
                  onChange={e => setTransferNoteInput(e.target.value.toUpperCase())}
                />
              </div>
              {selectedOrder.items.filter(it => it.quantitySent > 0).map(it => {
                const gid = it.goodsId?._id || it.goodsId;
                return (
                  <div key={gid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem', background: '#f8fafc', borderRadius: '6px', marginBottom: '0.5rem' }}>
                    <div>
                      <strong>{it.goodsId?.name}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Dispatched: {it.quantitySent} {it.goodsId?.unit}</div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={it.quantitySent}
                      step="0.01"
                      className="form-control"
                      style={{ width: '120px' }}
                      required
                      value={receivedInputs[gid] ?? 0}
                      onChange={e => setReceivedInputs({ ...receivedInputs, [gid]: e.target.value })}
                    />
                  </div>
                );
              })}
              <div className="form-group">
                <label>
                  Receipt Remark {isReceiveShortage() ? '(Required — minimum 10 characters due to shortage) *' : '(Optional)'}
                </label>
                <textarea
                  className="form-control"
                  rows={2}
                  required={isReceiveShortage()}
                  minLength={isReceiveShortage() ? 10 : undefined}
                  placeholder={isReceiveShortage() ? 'Explain the shortage or transit damage (min 10 chars)...' : 'Optional delivery remark...'}
                  value={receiptRemark}
                  onChange={e => setReceiptRemark(e.target.value)}
                />
                {isReceiveShortage() && (
                  <div style={{ fontSize: '0.76rem', color: receiptRemark.trim().length >= 10 ? 'var(--success)' : 'var(--danger)', marginTop: '0.25rem' }}>
                    Shortage detected: remark length {receiptRemark.trim().length} / 10 min characters. Status will be set to &ldquo;Received with shortage&rdquo;.
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowReceiveModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Confirm Arrival</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Order Detail & Printable Approval / Transfer Document */}
      {showNoteModal && selectedOrder && (
        <div className="modal-overlay">
          <div className="modal-card printable-document" style={{ maxWidth: '740px' }}>
            <div className="modal-header no-print">
              <h3>
                {selectedOrder.status === 'approved'
                  ? `Approved Pickup Authorization — ${selectedOrder.orderNo}`
                  : `Supply Order Document — ${selectedOrder.orderNo}`}
              </h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowNoteModal(false)}><X size={16} /></button>
            </div>

            <div style={{ fontSize: '0.88rem', lineHeight: 1.6 }}>
              <div style={{ textAlign: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.06em', color: '#475569' }}>
                  NORTH SHEWA ZONE ADMINISTRATION • ESSENTIAL GOODS DISTRIBUTION SYSTEM
                </div>
                <h2 style={{ fontSize: '1.12rem', fontWeight: 800, margin: '0.25rem 0 0', color: '#0f172a' }}>
                  {selectedOrder.status === 'approved'
                    ? 'APPROVED GOODS RELEASE & PICKUP AUTHORIZATION'
                    : ['dispatched', 'received', 'received_with_shortage'].includes(selectedOrder.status)
                      ? 'OFFICIAL SUPPLY TRANSFER & RECEIPT NOTE'
                      : 'SUPPLY ORDER RECORD'}
                </h2>
                <div style={{ fontSize: '0.82rem', color: '#334155', marginTop: '0.2rem' }}>
                  Order No: <strong>{selectedOrder.orderNo}</strong>
                  {selectedOrder.collectionLetterNo && (
                    <> • Collection Letter: <strong>{selectedOrder.collectionLetterNo}</strong></>
                  )}
                  {selectedOrder.transfer_note_number && (
                    <> • Transfer Note: <strong>{selectedOrder.transfer_note_number}</strong></>
                  )}
                </div>
              </div>

              {selectedOrder.status === 'approved' && (
                <div style={{ background: '#f0fdf4', border: '1px solid #86efac', color: '#166534', padding: '0.7rem 0.85rem', borderRadius: '6px', marginBottom: '0.85rem', fontSize: '0.84rem' }}>
                  <strong>Pickup Authorization:</strong> This document authorizes{' '}
                  <strong>{selectedOrder.assignedDistributerId?.fullName || `the Distributer of ${selectedOrder.fromLocationId?.name}`}</strong>{' '}
                  to collect the approved commodities below from{' '}
                  <strong>{selectedOrder.toLocationId?.name} Store</strong>.
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.85rem', padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div><strong>From (Supplying Office):</strong> {selectedOrder.toLocationId?.name || '—'}</div>
                <div><strong>To (Receiving Office):</strong> {selectedOrder.fromLocationId?.name || '—'}</div>
                <div><strong>Requested By:</strong> {selectedOrder.requestedBy?.fullName || '—'}</div>
                <div>
                  <strong>Status:</strong>{' '}
                  <span className={`badge ${statusBadge(selectedOrder.status)}`}>{statusLabel(selectedOrder.status)}</span>
                </div>
                {selectedOrder.decidedBy && (
                  <div>
                    <strong>Approved / Decided By:</strong> {selectedOrder.decidedBy.fullName} (<code>{selectedOrder.decidedBy.username}</code>)
                  </div>
                )}
                {selectedOrder.decidedAt && (
                  <div><strong>Decision Date:</strong> {new Date(selectedOrder.decidedAt).toLocaleString()}</div>
                )}
                {selectedOrder.dispatchedBy && (
                  <div><strong>Dispatched By:</strong> {selectedOrder.dispatchedBy.fullName}</div>
                )}
                {selectedOrder.receivedBy && (
                  <div><strong>Received By:</strong> {selectedOrder.receivedBy.fullName}</div>
                )}
                {selectedOrder.status === 'received_with_shortage' && (
                  <div>
                    <strong>Shortage Status:</strong>{' '}
                    <span className={`badge ${shortageStatusBadge(selectedOrder.shortage_status).cls}`}>
                      {shortageStatusBadge(selectedOrder.shortage_status).label}
                    </span>
                  </div>
                )}
              </div>

              {selectedOrder.decisionNote && <div><strong>Decision Note:</strong> {selectedOrder.decisionNote}</div>}
              {selectedOrder.collectionRejectionReason && (
                <div style={{ color: 'var(--danger)' }}>
                  <strong>{isAm ? 'የመሰብሰብ ውድቅ ምክንያት፡' : 'Collection Rejection Reason:'}</strong> {selectedOrder.collectionRejectionReason}
                </div>
              )}
              {(selectedOrder.receipt_remark || selectedOrder.shortageNote) && (
                <div style={{ color: selectedOrder.status === 'received_with_shortage' ? 'var(--danger)' : 'inherit' }}>
                  <strong>Receipt Remark:</strong> {selectedOrder.receipt_remark || selectedOrder.shortageNote}
                </div>
              )}
              {selectedOrder.shortage_reason && (
                <div style={{ marginTop: '0.25rem', padding: '0.5rem', background: '#fff7ed', borderRadius: '6px', border: '1px solid #fed7aa' }}>
                  <strong>Officer Shortage Reason ({shortageStatusBadge(selectedOrder.shortage_status).label}):</strong> {selectedOrder.shortage_reason}
                  {selectedOrder.shortageAcknowledgedBy && (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}> — {selectedOrder.shortageAcknowledgedBy.fullName}</span>
                  )}
                </div>
              )}

              <table style={{ marginTop: '0.85rem' }}>
                <thead>
                  <tr>
                    <th>Commodity</th>
                    <th>Requested</th>
                    <th>Approved</th>
                    <th>Sent</th>
                    <th>Received</th>
                    <th>Shortage</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedOrder.items.map((it, idx) => (
                    <tr key={idx}>
                      <td>{it.goodsId?.name} ({it.goodsId?.unit})</td>
                      <td>{it.quantityRequested}</td>
                      <td><strong>{it.quantityApproved}</strong></td>
                      <td>{it.quantitySent}</td>
                      <td>{it.quantityReceived}</td>
                      <td style={{ color: (it.shortageQuantity || 0) > 0 ? 'var(--danger)' : 'inherit', fontWeight: (it.shortageQuantity || 0) > 0 ? 700 : 400 }}>
                        {it.shortageQuantity || 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', marginTop: '1.5rem', paddingTop: '0.75rem', borderTop: '1px dashed #cbd5e1', fontSize: '0.78rem' }}>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '1.25rem' }}>1. Approved By (Officer)</div>
                  <div style={{ borderTop: '1px solid #64748b', paddingTop: '0.25rem' }}>
                    {selectedOrder.decidedBy?.fullName || 'Name & Signature'}
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '1.25rem' }}>2. Issued By (Parent Distributer)</div>
                  <div style={{ borderTop: '1px solid #64748b', paddingTop: '0.25rem' }}>
                    {selectedOrder.dispatchedBy?.fullName || 'Name & Signature'}
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: '1.25rem' }}>3. Collected By (Child Distributer)</div>
                  <div style={{ borderTop: '1px solid #64748b', paddingTop: '0.25rem' }}>
                    {selectedOrder.receivedBy?.fullName || 'Name & Signature'}
                  </div>
                </div>
              </div>
            </div>
            <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.25rem' }}>
              {selectedOrder.status === 'received_with_shortage' && isApprovingOfficerForOrder(selectedOrder) && (
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setShowNoteModal(false);
                    openAcknowledgeModal(selectedOrder);
                  }}
                >
                  <AlertTriangle size={14} /> {selectedOrder.shortage_status === 'none' ? 'Acknowledge Shortage' : 'Update Shortage Status'}
                </button>
              )}
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={14} /> {selectedOrder.status === 'approved' ? 'Print Approval Document' : 'Print'}
              </button>
              <button className="btn btn-secondary" onClick={() => setShowNoteModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Approving Officer Shortage Acknowledgement */}
      {showAcknowledgeModal && selectedOrder && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '580px' }}>
            <div className="modal-header">
              <h3>Acknowledge Shortage — {selectedOrder.orderNo}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowAcknowledgeModal(false)}><X size={16} /></button>
            </div>
            {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
            <form onSubmit={handleAcknowledgeShortage}>
              <div style={{ fontSize: '0.84rem', padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', marginBottom: '1rem' }}>
                <div><strong>Transfer Note:</strong> <code>{selectedOrder.transfer_note_number || 'N/A'}</code></div>
                <div><strong>Receiving Office:</strong> {selectedOrder.fromLocationId?.name}</div>
                {(selectedOrder.receipt_remark || selectedOrder.shortageNote) && (
                  <div style={{ color: 'var(--danger)', marginTop: '0.25rem' }}>
                    <strong>Receiver Remark:</strong> {selectedOrder.receipt_remark || selectedOrder.shortageNote}
                  </div>
                )}
                <div style={{ marginTop: '0.35rem' }}>
                  {selectedOrder.items.filter(it => it.shortageQuantity > 0).map((it, idx) => (
                    <div key={idx}>
                      {it.goodsId?.name}: Sent {it.quantitySent}, Received {it.quantityReceived}, <strong>Shortage {it.shortageQuantity} {it.goodsId?.unit}</strong>
                    </div>
                  ))}
                </div>
              </div>

              <div className="form-group">
                <label>Shortage Decision *</label>
                <div style={{ display: 'flex', gap: '1rem', marginTop: '0.35rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600 }}>
                    <input
                      type="radio"
                      checked={ackShortageStatus === 'accepted'}
                      onChange={() => setAckShortageStatus('accepted')}
                    />
                    Accepted
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600 }}>
                    <input
                      type="radio"
                      checked={ackShortageStatus === 'under_investigation'}
                      onChange={() => setAckShortageStatus('under_investigation')}
                    />
                    Under Investigation
                  </label>
                </div>
              </div>

              <div className="form-group">
                <label>Shortage Reason (Mandatory — minimum 10 characters) *</label>
                <textarea
                  className="form-control"
                  rows={3}
                  required
                  minLength={10}
                  placeholder="Document the resolution or investigation directive (min 10 characters)..."
                  value={ackShortageReason}
                  onChange={e => setAckShortageReason(e.target.value)}
                />
                <div style={{ fontSize: '0.76rem', color: ackShortageReason.trim().length >= 10 ? 'var(--success)' : 'var(--text-muted)', marginTop: '0.25rem' }}>
                  {ackShortageReason.trim().length} / 10 min characters
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAcknowledgeModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={ackShortageReason.trim().length < 10}>
                  Submit Shortage Acknowledgement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reject Collection (Collector Mismatch) */}
      {rejectModal.open && rejectModal.order && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>{isAm ? `መሰብሰብን ውድቅ አድርግ — ${rejectModal.order.orderNo}` : `Reject Collection — ${rejectModal.order.orderNo}`}</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setRejectModal({ open: false, order: null, reason: '', error: '' })}
              >
                <X size={16} />
              </button>
            </div>
            {rejectModal.error && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{rejectModal.error}</div>
            )}
            <form onSubmit={handleRejectCollection}>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
                {isAm
                  ? 'የመጣው ሰው በደብዳቤው ላይ ከተጠቀሰው አከፋፋይ ጋር ካልተመሳሰለ ምክንያቱን ይጻፉ። ክምችት አይቀየርም።'
                  : 'Enter a reason if the person arriving is not the named Distributer. No stock will change and the Woreda Officer can issue a new letter.'}
              </p>
              <div className="form-group">
                <label>{isAm ? 'ምክንያት *' : 'Reason *'}</label>
                <textarea
                  className="form-control"
                  rows={3}
                  required
                  minLength={5}
                  placeholder={isAm ? 'የመጣው ሰው በደብዳቤው ላይ ከተጠቀሰው አከፋፋይ የተለየ ነው...' : 'Collector arriving does not match named Distributer...'}
                  value={rejectModal.reason}
                  onChange={e => setRejectModal(prev => ({ ...prev, reason: e.target.value }))}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRejectModal({ open: false, order: null, reason: '', error: '' })}
                >
                  {isAm ? 'ተመለስ' : 'Cancel'}
                </button>
                <button type="submit" className="btn btn-danger">
                  {isAm ? 'መሰብሰብን ውድቅ አድርግ' : 'Reject Collection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirm Cancel Pending Order */}
      {cancelModal.open && cancelModal.order && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <h3>Cancel Supply Order</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCancelModal({ open: false, order: null, error: '' })}
              >
                <X size={16} />
              </button>
            </div>
            {cancelModal.error && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{cancelModal.error}</div>
            )}
            <p style={{ fontSize: '0.9rem', color: 'var(--text-main)', marginBottom: '1rem' }}>
              Are you sure you want to cancel pending order <code>{cancelModal.order.orderNo}</code>?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCancelModal({ open: false, order: null, error: '' })}
              >
                Keep Order
              </button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmCancelOrder}>
                Cancel Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
