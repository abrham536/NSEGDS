import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { extractApiErrorMessage } from '../utils/formValidators';
import { validatePassword } from '../utils/passwordValidator';
import { PasswordRequirements } from '../components/PasswordRequirements';
import {
  TrendingUp,
  MapPin,
  Package,
  Layers,
  UserPlus,
  CheckCircle,
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  FileText,
  X,
  Trash2,
  Key,
  Pencil
} from 'lucide-react';
import { CollectionLetterModal } from '../components/CollectionLetterModal';
import { ResetPasswordModal } from '../components/ResetPasswordModal';

export const ZoneExpertPage = () => {
  const { user, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const currentUserId = (user?._id || user?.id)?.toString() || '';
  const zoneId = user?.location?._id || user?.locationId?._id || user?.locationId || '';
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'allocations' | 'woredas' | 'catalog' | 'staff'
  const [summary, setSummary] = useState(null);
  const [woredas, setWoredas] = useState([]);
  const [goods, setGoods] = useState([]);
  const [quotaRules, setQuotaRules] = useState([]);
  const [users, setUsers] = useState([]);
  const [pendingOrders, setPendingOrders] = useState([]);
  const [zoneInventory, setZoneInventory] = useState([]);
  const [allocationsData, setAllocationsData] = useState({ currentPeriodKey: '', outgoing: [], outgoingSummaryByGoods: [] });
  const [selectedLetter, setSelectedLetter] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [modalError, setModalError] = useState('');

  // Modals
  const [showWoredaModal, setShowWoredaModal] = useState(false);
  const [selectedExistingWoredaId, setSelectedExistingWoredaId] = useState('');
  const [showAddWoredaOnlyModal, setShowAddWoredaOnlyModal] = useState(false);
  const [woredaOnlyForm, setWoredaOnlyForm] = useState({ name: '', nameAm: '', code: '', adminType: 'RURAL_WOREDA' });
  const [woredaOnlyError, setWoredaOnlyError] = useState('');
  const [includeWoredaDist, setIncludeWoredaDist] = useState(true);
  const [woredaForm, setWoredaForm] = useState({
    name: '',
    nameAm: '',
    code: '',
    adminType: 'RURAL_WOREDA',
    officerFullName: '',
    officerUsername: '',
    officerPassword: '',
    officerPhone: '',
    officerEmail: '',
    distFullName: '',
    distUsername: '',
    distPassword: '',
    distPhone: '',
    distEmail: ''
  });

  const [showDistModal, setShowDistModal] = useState(false);
  const [distForm, setDistForm] = useState({ role: 'distributer', locationId: '', fullName: '', username: '', email: '', password: '', phone: '' });
  const [resetTargetUser, setResetTargetUser] = useState(null);

  const [showAllocModal, setShowAllocModal] = useState(false);
  const [allocForm, setAllocForm] = useState({
    goodsId: '',
    unitPrice: '',
    quotaPerPerson: '',
    minPerHousehold: '0',
    maxPerHousehold: '',
    note: '',
    quantities: {}
  });

  const [showGoodModal, setShowGoodModal] = useState(false);
  const [editingGoodId, setEditingGoodId] = useState(null);
  const [goodForm, setGoodForm] = useState({ name: '', nameAm: '', category: 'Subsidized Essential', unit: 'kg', priceCeiling: 0 });

  const [showQuotaModal, setShowQuotaModal] = useState(false);
  const [quotaForm, setQuotaForm] = useState({ goodsId: '', quantityPerPerson: 1, minPerHousehold: 2, maxPerHousehold: 5 });

  const fetchData = async () => {
    try {
      setLoading(true);
      const [sumRes, worRes, gRes, qRes, uRes, ordRes, invRes, allocRes] = await Promise.all([
        api.get('/dashboard/summary'),
        api.get('/locations?type=woreda'),
        api.get('/goods'),
        api.get('/quota-rules'),
        api.get('/users'),
        api.get('/supply-orders?status=pending'),
        api.get('/inventory?status=available'),
        api.get('/allocations').catch(() => ({ data: { success: false } }))
      ]);

      if (sumRes.data.success) setSummary(sumRes.data.data);
      if (worRes.data.success) setWoredas(worRes.data.data || []);
      if (gRes.data.success) setGoods(gRes.data.data || []);
      if (qRes.data.success) setQuotaRules(qRes.data.data || []);
      if (uRes.data.success) setUsers(uRes.data.data || []);
      if (ordRes.data.success) setPendingOrders(ordRes.data.data || []);
      if (invRes.data.success) setZoneInventory((invRes.data.data || []).filter(b => b.locationId?.type === 'zone' && b.quantity > 0));
      if (allocRes.data.success) setAllocationsData(allocRes.data.data || { currentPeriodKey: '', outgoing: [], outgoingSummaryByGoods: [] });
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to load Zone Officer workstation'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openWoredaModal = async () => {
    setErrorMsg('');
    setModalError('');
    setSelectedExistingWoredaId('');
    try {
      const res = await api.get('/locations/next-code?type=woreda');
      setWoredaForm(prev => ({ ...prev, code: res.data.data?.nextCode || 'NSZ-W29' }));
    } catch {
      // ignore
    }
    setShowWoredaModal(true);
  };

  const handleSelectExistingWoreda = async (id) => {
    setSelectedExistingWoredaId(id);
    if (!id) {
      let nextCode = 'NSZ-W29';
      try {
        const res = await api.get('/locations/next-code?type=woreda');
        nextCode = res.data.data?.nextCode || nextCode;
      } catch {
        // ignore
      }
      setWoredaForm(prev => ({ ...prev, name: '', nameAm: '', code: nextCode }));
      return;
    }
    const found = woredas.find(w => w._id === id);
    if (found) {
      setWoredaForm(prev => ({
        ...prev,
        adminType: found.adminType || 'RURAL_WOREDA',
        name: found.name || '',
        nameAm: found.nameAm || '',
        code: found.code || ''
      }));
    }
  };

  const openAddWoredaOnlyModal = async () => {
    setErrorMsg('');
    setWoredaOnlyError('');
    let nextCode = 'NSZ-W29';
    try {
      const res = await api.get('/locations/next-code?type=woreda');
      nextCode = res.data.data?.nextCode || nextCode;
    } catch {
      // ignore
    }
    setWoredaOnlyForm({ name: '', nameAm: '', code: nextCode, adminType: 'RURAL_WOREDA' });
    setShowAddWoredaOnlyModal(true);
  };

  const handleCreateWoredaOnly = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setWoredaOnlyError('');
    try {
      const res = await api.post('/locations', {
        name: woredaOnlyForm.name.trim(),
        nameAm: woredaOnlyForm.nameAm.trim() || undefined,
        code: woredaOnlyForm.code.trim(),
        type: 'woreda',
        adminType: woredaOnlyForm.adminType,
        parentId: zoneId || undefined
      });
      if (res.data.success) {
        const created = res.data.data;
        const typeLabel = created.adminType === 'CITY_ADMIN' ? 'City Administration' : 'Woreda';
        setMsg(`${typeLabel} '${created.name}' (${created.code}) added. You can now select it as Target Woreda / City Administration when adding an Officer.`);
        setShowAddWoredaOnlyModal(false);
        setWoredaOnlyForm({ name: '', nameAm: '', code: '', adminType: 'RURAL_WOREDA' });
        await fetchData();
        setDistForm(prev => ({ ...prev, locationId: created._id }));
      }
    } catch (err) {
      setWoredaOnlyError(extractApiErrorMessage(err, 'Failed to add Woreda / City Administration'));
    }
  };

  const handleCreateWoreda = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    const cleanUsername = woredaForm.officerUsername.trim().toLowerCase();
    const pwCheck = validatePassword(woredaForm.officerPassword, cleanUsername);
    if (!pwCheck.isValid) {
      setModalError(pwCheck.message);
      return;
    }

    let distributerPayload;
    if (includeWoredaDist) {
      const cleanDistUsername = woredaForm.distUsername.trim().toLowerCase();
      if (!woredaForm.distFullName.trim() || !cleanDistUsername || !woredaForm.distPassword) {
        setModalError('Please complete the Woreda Distributer fields or uncheck registering a Woreda Distributer now.');
        return;
      }
      const distPwCheck = validatePassword(woredaForm.distPassword, cleanDistUsername);
      if (!distPwCheck.isValid) {
        setModalError(`Distributer password error: ${distPwCheck.message}`);
        return;
      }
      distributerPayload = {
        fullName: woredaForm.distFullName.trim(),
        username: cleanDistUsername,
        password: woredaForm.distPassword,
        phone: woredaForm.distPhone.trim() || undefined,
        email: woredaForm.distEmail.trim() || undefined
      };
    }

    try {
      if (selectedExistingWoredaId) {
        const officerRes = await api.post('/users', {
          fullName: woredaForm.officerFullName.trim(),
          username: cleanUsername,
          password: woredaForm.officerPassword,
          phone: woredaForm.officerPhone.trim() || undefined,
          email: woredaForm.officerEmail.trim() || undefined,
          role: 'woreda_officer',
          locationId: selectedExistingWoredaId,
          mustChangePassword: false
        });
        if (distributerPayload) {
          await api.post('/users', {
            fullName: distributerPayload.fullName,
            username: distributerPayload.username,
            password: distributerPayload.password,
            phone: distributerPayload.phone,
            email: distributerPayload.email,
            role: 'distributer',
            locationId: selectedExistingWoredaId,
            mustChangePassword: false
          });
        }
        if (officerRes.data.success) {
          const targetName = woredaForm.name || 'selected Woreda';
          setMsg(
            distributerPayload
              ? `Officer '${cleanUsername}' and Distributer '${distributerPayload.username}' assigned to '${targetName}'.`
              : `Officer '${cleanUsername}' assigned to '${targetName}'.`
          );
          setShowWoredaModal(false);
          setSelectedExistingWoredaId('');
          setWoredaForm({
            name: '',
            nameAm: '',
            code: '',
            adminType: 'RURAL_WOREDA',
            officerFullName: '',
            officerUsername: '',
            officerPassword: '',
            officerPhone: '',
            officerEmail: '',
            distFullName: '',
            distUsername: '',
            distPassword: '',
            distPhone: '',
            distEmail: ''
          });
          fetchData();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      const res = await api.post('/locations/woreda-with-officer', {
        name: woredaForm.name.trim(),
        nameAm: woredaForm.nameAm.trim(),
        code: woredaForm.code.trim(),
        adminType: woredaForm.adminType,
        officer: {
          fullName: woredaForm.officerFullName.trim(),
          username: cleanUsername,
          password: woredaForm.officerPassword,
          phone: woredaForm.officerPhone.trim() || undefined,
          email: woredaForm.officerEmail.trim() || undefined
        },
        ...(distributerPayload ? { distributer: distributerPayload } : {})
      });
      if (res.data.success) {
        setMsg(res.data.message || `Woreda '${woredaForm.name}' and Officer '${cleanUsername}' created successfully.`);
        setShowWoredaModal(false);
        setWoredaForm({
          name: '',
          nameAm: '',
          code: '',
          adminType: 'RURAL_WOREDA',
          officerFullName: '',
          officerUsername: '',
          officerPassword: '',
          officerPhone: '',
          officerEmail: '',
          distFullName: '',
          distUsername: '',
          distPassword: '',
          distPhone: '',
          distEmail: ''
        });
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to create Woreda and Officer'));
    }
  };

  const handleCreateZoneDistributer = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    const cleanUsername = distForm.username.trim().toLowerCase();
    const pwCheck = validatePassword(distForm.password, cleanUsername);
    if (!pwCheck.isValid) {
      setModalError(pwCheck.message);
      return;
    }

    const needsWoreda = distForm.role === 'woreda_officer' || distForm.role === 'woreda_distributer';
    if (needsWoreda && !distForm.locationId) {
      setModalError('Please select a target Woreda.');
      return;
    }

    try {
      const apiRole = distForm.role === 'woreda_distributer' ? 'distributer' : (distForm.role || 'distributer');
      const payload = {
        fullName: distForm.fullName.trim(),
        username: cleanUsername,
        password: distForm.password,
        phone: distForm.phone.trim() || undefined,
        email: distForm.email.trim() || undefined,
        role: apiRole,
        mustChangePassword: false
      };
      if (needsWoreda) {
        payload.locationId = distForm.locationId;
      }

      const res = await api.post('/users', payload);
      if (res.data.success) {
        const roleLabel =
          distForm.role === 'woreda_officer'
            ? 'Woreda Officer'
            : distForm.role === 'woreda_distributer'
              ? 'Woreda Distributer'
              : 'Zone Distributer';
        setMsg(`${roleLabel} '${res.data.data.fullName}' (${res.data.data.username}) created successfully.`);
        setShowDistModal(false);
        setDistForm({ role: 'distributer', locationId: '', fullName: '', username: '', email: '', password: '', phone: '' });
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to create user'));
    }
  };

  const getZoneStockForGood = (gid) => {
    const now = new Date();
    return zoneInventory
      .filter(b => (b.goodsId?._id || b.goodsId)?.toString() === gid?.toString() && new Date(b.expiryDate) > now)
      .reduce((sum, b) => sum + (b.quantity || 0), 0);
  };

  const openAllocModal = (presetGoodsId = '') => {
    setModalError('');
    const gid = presetGoodsId || goods[0]?._id || '';
    const g = goods.find(item => item._id === gid);
    const rule = quotaRules.find(r => (r.goodsId?._id || r.goodsId) === gid);
    const initQuantities = {};
    woredas.forEach(w => {
      const existing = (allocationsData.outgoing || []).find(
        a =>
          a.periodKey === allocationsData.currentPeriodKey &&
          (a.toLocationId?._id || a.toLocationId) === w._id &&
          (a.goodsId?._id || a.goodsId) === gid
      );
      initQuantities[w._id] = existing ? String(existing.allocatedQuantity) : '';
    });
    setAllocForm({
      goodsId: gid,
      unitPrice: g ? String(g.priceCeiling ?? 0) : '0',
      quotaPerPerson: String(rule?.quantityPerPerson ?? g?.defaultQuotaPerPerson ?? 2),
      minPerHousehold: String(rule?.minPerHousehold ?? g?.defaultMinPerHousehold ?? 0),
      maxPerHousehold: String(rule?.maxPerHousehold ?? g?.defaultMaxPerHousehold ?? 10),
      note: '',
      quantities: initQuantities
    });
    setShowAllocModal(true);
  };

  const handleAllocGoodChange = (gid) => {
    const g = goods.find(item => item._id === gid);
    const rule = quotaRules.find(r => (r.goodsId?._id || r.goodsId) === gid);
    const initQuantities = {};
    woredas.forEach(w => {
      const existing = (allocationsData.outgoing || []).find(
        a =>
          a.periodKey === allocationsData.currentPeriodKey &&
          (a.toLocationId?._id || a.toLocationId) === w._id &&
          (a.goodsId?._id || a.goodsId) === gid
      );
      initQuantities[w._id] = existing ? String(existing.allocatedQuantity) : '';
    });
    setAllocForm(prev => ({
      ...prev,
      goodsId: gid,
      unitPrice: g ? String(g.priceCeiling ?? 0) : '0',
      quotaPerPerson: String(rule?.quantityPerPerson ?? g?.defaultQuotaPerPerson ?? 2),
      minPerHousehold: String(rule?.minPerHousehold ?? g?.defaultMinPerHousehold ?? 0),
      maxPerHousehold: String(rule?.maxPerHousehold ?? g?.defaultMaxPerHousehold ?? 10),
      quantities: initQuantities
    }));
  };

  const handleAutoDistributeEqual = () => {
    const avail = getZoneStockForGood(allocForm.goodsId);
    const activeWoredas = woredas.filter(w => w.status === 'active');
    if (activeWoredas.length === 0 || avail <= 0) return;
    const perWoreda = Math.floor((avail / activeWoredas.length) * 100) / 100;
    const nextQ = { ...allocForm.quantities };
    activeWoredas.forEach(w => {
      nextQ[w._id] = String(perWoreda);
    });
    setAllocForm(prev => ({ ...prev, quantities: nextQ }));
  };

  const handlePublishAllocations = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    const entries = Object.entries(allocForm.quantities)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([toLocationId, qty]) => ({ toLocationId, allocatedQuantity: Number(qty) }));

    if (!allocForm.goodsId || entries.length === 0) {
      setModalError('Select a commodity and enter a positive allocation quantity for at least one Woreda.');
      return;
    }

    try {
      const res = await api.post('/allocations/publish', {
        goodsId: allocForm.goodsId,
        unitPrice: Number(allocForm.unitPrice),
        quotaPerPerson: Number(allocForm.quotaPerPerson),
        minPerHousehold: Number(allocForm.minPerHousehold || 0),
        maxPerHousehold: Number(allocForm.maxPerHousehold),
        note: allocForm.note.trim(),
        allocations: entries
      });
      if (res.data.success) {
        setMsg(res.data.message || 'Monthly Woreda allocations published and officers/distributers notified.');
        setShowAllocModal(false);
        fetchData();
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to publish monthly allocations'));
    }
  };

  const openAddGoodModal = () => {
    setModalError('');
    setEditingGoodId(null);
    setGoodForm({ name: '', nameAm: '', category: 'Subsidized Essential', unit: 'kg', priceCeiling: 0 });
    setShowGoodModal(true);
  };

  const openEditGoodModal = (g) => {
    setModalError('');
    setEditingGoodId(g._id);
    setGoodForm({
      name: g.name || '',
      nameAm: g.nameAm || '',
      category: g.category || 'Subsidized Essential',
      unit: g.unit || 'kg',
      priceCeiling: g.priceCeiling ?? 0
    });
    setShowGoodModal(true);
  };

  const handleDeleteGood = async (g) => {
    if (!window.confirm(`Permanently delete commodity '${g.name}'?`)) return;
    setMsg('');
    setErrorMsg('');
    try {
      const res = await api.delete(`/goods/${g._id}`);
      if (res.data.success) {
        setMsg(res.data.message || `Commodity '${g.name}' deleted successfully.`);
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to delete commodity'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCreateGood = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    try {
      const payload = {
        ...goodForm,
        priceCeiling: Number(goodForm.priceCeiling || 0)
      };
      const res = editingGoodId
        ? await api.put(`/goods/${editingGoodId}`, payload)
        : await api.post('/goods', payload);
      if (res.data.success) {
        setMsg(
          editingGoodId
            ? `Commodity '${res.data.data.name}' updated successfully.`
            : `Commodity '${res.data.data.name}' added to catalog successfully.`
        );
        setShowGoodModal(false);
        setEditingGoodId(null);
        setGoodForm({ name: '', nameAm: '', category: 'Subsidized Essential', unit: 'kg', priceCeiling: 0 });
        fetchData();
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, editingGoodId ? 'Failed to update commodity' : 'Failed to create commodity'));
    }
  };

  const openAddQuotaModal = () => {
    setModalError('');
    setQuotaForm({ goodsId: '', quantityPerPerson: 1, minPerHousehold: 2, maxPerHousehold: 5 });
    setShowQuotaModal(true);
  };

  const openEditQuotaModal = (q) => {
    setModalError('');
    setQuotaForm({
      goodsId: q.goodsId?._id || q.goodsId || '',
      quantityPerPerson: q.quantityPerPerson ?? 1,
      minPerHousehold: q.minPerHousehold ?? 0,
      maxPerHousehold: q.maxPerHousehold ?? 5
    });
    setShowQuotaModal(true);
  };

  const handleDeleteQuotaRule = async (q) => {
    const label = q.goodsId?.name || 'this commodity';
    if (!window.confirm(`Permanently delete the monthly quota rule for '${label}'?`)) return;
    setMsg('');
    setErrorMsg('');
    try {
      const res = await api.delete(`/quota-rules/${q._id}`);
      if (res.data.success) {
        setMsg(res.data.message || `Quota rule for '${label}' deleted successfully.`);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to delete quota rule'));
    }
  };

  const handleSaveQuotaRule = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    try {
      const res = await api.post('/quota-rules', {
        goodsId: quotaForm.goodsId,
        quantityPerPerson: Number(quotaForm.quantityPerPerson),
        minPerHousehold: Number(quotaForm.minPerHousehold || 0),
        maxPerHousehold: Number(quotaForm.maxPerHousehold),
        active: true
      });
      if (res.data.success) {
        setMsg('Monthly quota rule updated successfully (applies to future distributions).');
        setShowQuotaModal(false);
        fetchData();
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to save quota rule'));
    }
  };

  const handleTriggerAlertScan = async () => {
    try {
      setMsg('');
      const res = await api.post('/alerts/scan');
      if (res.data.success) {
        setMsg(`Daily alert scan executed: ${res.data.data.newAlertsGenerated} new notification(s).`);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Alert scan failed'));
    }
  };

  const handleToggleUserStatus = async (u) => {
    const nextStatus = u.status === 'active' ? 'inactive' : 'active';
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.patch(`/users/${u._id}/status`, { status: nextStatus });
      if (res.data.success) {
        setMsg(`Account '${u.username}' updated to ${nextStatus}.`);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to update user status'));
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Permanently delete account '${u.fullName}' (${u.username})?`)) return;
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.delete(`/users/${u._id}`);
      if (res.data.success) {
        setMsg(res.data.message || `Account '${u.username}' deleted successfully.`);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to delete user'));
    }
  };

  const handleDeleteAllAdded = async (count) => {
    if (count === 0) return;
    if (!window.confirm(`Permanently delete ALL ${count} account(s) added by you?`)) return;
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.delete('/users/my-added');
      if (res.data.success) {
        setMsg(res.data.message);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to delete accounts'));
    }
  };

  const metrics = summary?.metrics || {};
  const myAddedStaff = users.filter(u => {
    const uid = (u._id || u.id)?.toString() || '';
    const creatorId = (u.createdBy?._id || u.createdBy)?.toString() || '';
    return uid !== currentUserId && creatorId === currentUserId;
  });
  const woredaIdSet = new Set(woredas.map(w => w._id?.toString()));
  const visibleZoneStaff = users.filter(u => {
    const uid = (u._id || u.id)?.toString() || '';
    if (uid === currentUserId) return false;
    const creatorId = (u.createdBy?._id || u.createdBy)?.toString() || '';
    if (creatorId === currentUserId) return true;
    const targetLocId = (u.locationId?._id || u.locationId)?.toString() || '';
    const isWoredaDistributer =
      ['distributer', 'DISTRIBUTER', 'STOREKEEPER', 'store_manager'].includes(u.role) &&
      (u.locationId?.type === 'woreda' || woredaIdSet.has(targetLocId));
    return isWoredaDistributer;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <TrendingUp size={22} color="#2563eb" />
            {isAm ? 'የዞን ኃላፊ የስራ ገጽ' : 'Zone Officer Workstation'}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? 'ወረዳዎችንና የዞን አከፋፋዮችን፣ ሸቀጦችንና የኮታ ደንቦችን ያስተዳድሩ፣ የወረዳ ትዕዛዞችን ያጽድቁ እና የዞኑን ክምችት ይከታተሉ።'
              : 'Manage Woredas & Zone Distributers, Goods & Quota Rules, approve Woreda supply orders, and monitor Zone-wide live stock.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link to="/requests" className="btn btn-primary btn-sm">
            <ArrowRightLeft size={15} /> {isAm ? `የወረዳ ትዕዛዞችን ይገምግሙ (${pendingOrders.length})` : `Review Woreda Orders (${pendingOrders.length})`}
          </Link>
          <button className="btn btn-secondary btn-sm" onClick={handleTriggerAlertScan}>
            <Bell size={15} /> {isAm ? 'የዕለት ማንቂያ ፍተሻ አሂድ' : 'Run Daily Alert Scan'}
          </button>
        </div>
      </div>

      {msg && <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}><CheckCircle size={16} /> {msg}</div>}
      {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}><AlertTriangle size={16} /> {errorMsg}</div>}

      <div className="tabs" style={{ marginBottom: '1rem' }}>
        <button className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}>
          {isAm ? 'የዞን አጠቃላይ እይታ' : 'Zone Overview'}
        </button>
        <button className={`tab-btn ${activeTab === 'allocations' ? 'active' : ''}`} onClick={() => setActiveTab('allocations')}>
          {isAm ? `ወርሃዊ የወረዳ ድልድል (${allocationsData.outgoing?.length || 0})` : `Monthly Woreda Allocations (${allocationsData.outgoing?.length || 0})`}
        </button>
        <button className={`tab-btn ${activeTab === 'woredas' ? 'active' : ''}`} onClick={() => setActiveTab('woredas')}>
          {isAm ? `ወረዳዎች / ከተማ አስተዳደሮች (${woredas.length})` : `Woredas / City Administrations (${woredas.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'catalog' ? 'active' : ''}`} onClick={() => setActiveTab('catalog')}>
          {isAm ? `ሸቀጦችና የኮታ ደንቦች (${goods.length})` : `Goods & Quota Rules (${goods.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'staff' ? 'active' : ''}`} onClick={() => setActiveTab('staff')}>
          {isAm ? `የወረዳ ኃላፊዎችና አከፋፋዮች (${visibleZoneStaff.length})` : `Woreda Officers & Distributers (${visibleZoneStaff.length})`}
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>{isAm ? 'የዞን መረጃ በመጫን ላይ...' : 'Loading Zone data...'}</div>
      ) : activeTab === 'overview' ? (
        <div className="grid-cards">
          <div className="card">
            <div className="card-title">{isAm ? 'በዞኑ ያሉ ወረዳዎች' : 'Woredas in Zone'}</div>
            <div className="card-value">{woredas.length}</div>
          </div>
          <div className="card">
            <div className="card-title">{isAm ? 'በመጠባበቅ ላይ ያሉ ትዕዛዞች' : 'Pending Supply Orders'}</div>
            <div className="card-value">{metrics.ordersByStatus?.pending || 0}</div>
          </div>
          <div className="card">
            <div className="card-title">{isAm ? 'እጥረት ያጋጠማቸው ትዕዛዞች' : 'Shortage Orders'}</div>
            <div className="card-value" style={{ color: 'var(--danger)' }}>{metrics.shortagesCount || 0}</div>
          </div>
          <div className="card">
            <div className="card-title">{isAm ? 'ጊዜው የሚያበቃ (≤ 30 ቀናት)' : 'Expiring (≤ 30 Days)'}</div>
            <div className="card-value" style={{ color: '#d97706' }}>{metrics.expiringSoonCount || 0}</div>
          </div>
        </div>
      ) : activeTab === 'allocations' ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h3>Monthly Woreda Allocations ({allocationsData.currentPeriodKey || 'Current Month'})</h3>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', margin: 0 }}>
                Set official price, family quota, and monthly Woreda allocations from available Zone stock. Zone Distributer and Woreda Officers are notified immediately.
              </p>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => openAllocModal()}>
              <Package size={15} /> Allocate Goods to Woredas
            </button>
          </div>

          <div style={{ marginBottom: '1.1rem' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '0.5rem' }}>
              {isAm ? 'በዞን መጋዘን (ዞን አከፋፋይ) ያለ ዝግጁ ክምችት' : 'Available Total Goods in Zone Store (Zone Distributer)'}
            </div>
            <div className="grid-cards" style={{ marginBottom: 0 }}>
              {goods.map(g => {
                const avail = getZoneStockForGood(g._id);
                const summaryRow = (allocationsData.outgoingSummaryByGoods || []).find(
                  s => (s.goodsId?._id || s.goodsId)?.toString() === g._id?.toString()
                );
                const allocated = summaryRow?.totalAllocated || 0;
                const remaining = Math.max(0, Number((avail - (summaryRow?.totalPendingPickup || 0)).toFixed(2)));
                return (
                  <div
                    key={g._id}
                    className="card"
                    style={{
                      background: avail > 0 ? '#f0fdf4' : '#f8fafc',
                      borderColor: avail > 0 ? '#bbf7d0' : 'var(--border)',
                      padding: '0.9rem'
                    }}
                  >
                    <div className="card-title" style={{ marginBottom: '0.25rem' }}>
                      {g.name} ({g.unit})
                    </div>
                    <div className="card-value" style={{ fontSize: '1.35rem', color: avail > 0 ? '#15803d' : 'var(--text-muted)' }}>
                      {avail} {g.unit}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                      Allocated: {allocated} {g.unit} • Unallocated: {remaining} {g.unit}
                    </div>
                    {avail > 0 && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ marginTop: '0.5rem', width: '100%' }}
                        onClick={() => openAllocModal(g._id)}
                      >
                        Allocate {g.name}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {allocationsData.outgoingSummaryByGoods?.length > 0 && (
            <div className="grid-cards" style={{ marginBottom: '1rem' }}>
              {allocationsData.outgoingSummaryByGoods.map(s => (
                <div key={s.goodsId} className="card" style={{ background: '#f8fafc' }}>
                  <div className="card-title">{s.goodsName} ({s.unit})</div>
                  <div className="card-value" style={{ fontSize: '1.25rem' }}>{s.totalAllocated} {s.unit}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {s.officesCount} Woredas • Price: {s.unitPrice} ETB • Dispatched: {s.totalDispatched} {s.unit}
                  </div>
                </div>
              ))}
            </div>
          )}

          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th>Woreda</th>
                <th>Commodity</th>
                <th>Allocated</th>
                <th>Price / Quota</th>
                <th>Collection Letter</th>
                <th>Authorized Distributer</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(allocationsData.outgoing || []).length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No monthly Woreda allocations published yet. Click &ldquo;Allocate Goods to Woredas&rdquo; after receiving Zone stock.
                  </td>
                </tr>
              ) : (
                (allocationsData.outgoing || []).map(a => (
                  <tr key={a._id}>
                    <td><code>{a.periodKey}</code></td>
                    <td><strong>{a.toLocationId?.name}</strong></td>
                    <td>{a.goodsId?.name}</td>
                    <td><strong>{a.allocatedQuantity}</strong> {a.goodsId?.unit}</td>
                    <td style={{ fontSize: '0.8rem' }}>
                      {a.unitPrice} ETB • {a.quotaPerPerson}/person (max {a.maxPerHousehold})
                    </td>
                    <td>
                      {a.letterNo ? (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedLetter(a)}>
                          <FileText size={13} /> {a.letterNo}
                        </button>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Pending Woreda Letter</span>
                      )}
                    </td>
                    <td style={{ fontSize: '0.82rem' }}>{a.assignedDistributerId?.fullName || '—'}</td>
                    <td><span className="badge badge-info">{a.status.replace(/_/g, ' ')}</span></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'woredas' ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3>North Shewa Woredas / City Administrations</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button className="btn btn-secondary btn-sm" onClick={openAddWoredaOnlyModal}>
                <MapPin size={15} /> Add Woreda / City Administration
              </button>
              <button className="btn btn-primary btn-sm" onClick={openWoredaModal}>
                <MapPin size={15} /> Add Woreda / City Admin + Officer
              </button>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Woreda / City Administration Name</th>
                <th>Amharic</th>
                <th>Type</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {woredas.map(w => (
                <tr key={w._id}>
                  <td><strong>{w.code}</strong></td>
                  <td>{w.name}</td>
                  <td>{w.nameAm || '—'}</td>
                  <td>
                    <span className={`badge ${w.adminType === 'CITY_ADMIN' ? 'badge-info' : 'badge-secondary'}`}>
                      {w.adminType === 'CITY_ADMIN' ? 'City Administration' : 'Woreda'}
                    </span>
                  </td>
                  <td><span className="badge badge-success">{w.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'catalog' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1rem' }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3><Package size={16} /> Goods Catalog</h3>
              <button className="btn btn-primary btn-sm" onClick={openAddGoodModal}>+ Add Commodity</button>
            </div>
            <div className="table-container">
            <table>
              <thead>
                <tr><th>Name</th><th>Amharic</th><th>Unit</th><th>Ceiling (ETB)</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {goods.map(g => (
                  <tr key={g._id}>
                    <td><strong>{g.name}</strong></td>
                    <td>{g.nameAm || '—'}</td>
                    <td>{g.unit}</td>
                    <td>{g.priceCeiling || 0}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ minWidth: '78px', justifyContent: 'center' }}
                          onClick={() => openEditGoodModal(g)}
                        >
                          <Pencil size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          style={{ minWidth: '78px', justifyContent: 'center' }}
                          onClick={() => handleDeleteGood(g)}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3><Layers size={16} /> Monthly Quota Rules</h3>
              <button className="btn btn-primary btn-sm" onClick={openAddQuotaModal}>Set Quota Rule</button>
            </div>
            <div className="table-container">
            <table>
              <thead>
                <tr><th>Commodity</th><th>Per Person</th><th>Min Household</th><th>Max Household</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {quotaRules.map(q => (
                  <tr key={q._id}>
                    <td><strong>{q.goodsId?.name}</strong></td>
                    <td>{q.quantityPerPerson} {q.goodsId?.unit}</td>
                    <td>{q.minPerHousehold || 0} {q.goodsId?.unit}</td>
                    <td>{q.maxPerHousehold} {q.goodsId?.unit}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ minWidth: '78px', justifyContent: 'center' }}
                          onClick={() => openEditQuotaModal(q)}
                        >
                          <Pencil size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          style={{ minWidth: '78px', justifyContent: 'center' }}
                          onClick={() => handleDeleteQuotaRule(q)}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3>Hierarchical Staff Under Zone</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {(() => {
                const myAddedCount = myAddedStaff.length;
                return (
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={myAddedCount === 0}
                    title={myAddedCount > 0 ? 'Remove all accounts you added' : 'No accounts added by you'}
                    onClick={() => handleDeleteAllAdded(myAddedCount)}
                  >
                    <Trash2 size={15} /> Remove All ({myAddedCount})
                  </button>
                );
              })()}
              <button
                className="btn btn-secondary btn-sm"
                onClick={openAddWoredaOnlyModal}
              >
                <MapPin size={15} /> Add Woreda / City Administration
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setModalError('');
                  setDistForm({ role: 'woreda_officer', locationId: woredas[0]?._id || '', fullName: '', username: '', password: '', phone: '' });
                  setShowDistModal(true);
                }}
              >
                <UserPlus size={15} /> Add Woreda Officer
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setModalError('');
                  setDistForm({ role: 'woreda_distributer', locationId: woredas[0]?._id || '', fullName: '', username: '', password: '', phone: '' });
                  setShowDistModal(true);
                }}
              >
                <UserPlus size={15} /> Add Woreda Distributer
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setModalError('');
                  setDistForm({ role: 'distributer', locationId: '', fullName: '', username: '', password: '', phone: '' });
                  setShowDistModal(true);
                }}
              >
                <UserPlus size={15} /> Add Zone Distributer
              </button>
            </div>
          </div>
          <table>
            <thead>
              <tr><th>Full Name</th><th>Username</th><th>Role</th><th>Office</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {visibleZoneStaff.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No staff accounts found yet.
                  </td>
                </tr>
              ) : (
              visibleZoneStaff.map(u => (
                <tr key={u._id}>
                  <td><strong>{u.fullName}</strong></td>
                  <td><code>{u.username}</code></td>
                  <td><span className="badge badge-info">{u.role}</span></td>
                  <td>{u.locationId?.name || '—'}</td>
                  <td><span className={`badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}`}>{u.status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      {(() => {
                        const targetLocId = (u.locationId?._id || u.locationId)?.toString() || '';
                        const canReset =
                          ['woreda_officer', 'WOREDA_OFFICER'].includes(u.role) ||
                          (['distributer', 'DISTRIBUTER', 'STOREKEEPER', 'store_manager'].includes(u.role) &&
                            targetLocId === zoneId?.toString());
                        return canReset ? (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => setResetTargetUser(u)}
                          >
                            <Key size={13} /> Reset Password
                          </button>
                        ) : null;
                      })()}
                      <button className="btn btn-secondary btn-sm" onClick={() => handleToggleUserStatus(u)}>
                        {u.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                      {(() => {
                        const canDelete = (u.createdBy?._id || u.createdBy)?.toString() === currentUserId;
                        return (
                          <button
                            className="btn btn-danger btn-sm"
                            disabled={!canDelete}
                            title={canDelete ? 'Remove account you added' : 'Only the officer who added this account can remove it'}
                            onClick={() => handleDeleteUser(u)}
                          >
                            <Trash2 size={13} /> Remove
                          </button>
                        );
                      })()}
                    </div>
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Create Woreda / City Administration + Officer */}
      {showWoredaModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3>Create Woreda / City Administration &amp; Officer</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowWoredaModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateWoreda}>
              <div className="form-group">
                <label>Choose Added Woreda / City Administration (or create new)</label>
                <select
                  className="form-control"
                  value={selectedExistingWoredaId}
                  onChange={e => handleSelectExistingWoreda(e.target.value)}
                >
                  <option value="">— Create New Woreda / City Administration —</option>
                  {woredas.map(w => (
                    <option key={w._id} value={w._id}>
                      {w.name} ({w.code}) — {w.adminType === 'CITY_ADMIN' ? 'City Administration' : 'Woreda'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Type</label>
                <select
                  className="form-control"
                  disabled={Boolean(selectedExistingWoredaId)}
                  value={woredaForm.adminType}
                  onChange={e => setWoredaForm({ ...woredaForm, adminType: e.target.value })}
                >
                  <option value="RURAL_WOREDA">Woreda (Rural Woreda)</option>
                  <option value="CITY_ADMIN">City Administration</option>
                </select>
              </div>
              <div className="form-group">
                <label>Woreda / City Administration Name</label>
                <input
                  className="form-control"
                  required
                  readOnly={Boolean(selectedExistingWoredaId)}
                  value={woredaForm.name}
                  onChange={e => setWoredaForm({ ...woredaForm, name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Code</label>
                <input
                  className="form-control"
                  required
                  readOnly={Boolean(selectedExistingWoredaId)}
                  value={woredaForm.code}
                  onChange={e => setWoredaForm({ ...woredaForm, code: e.target.value })}
                />
              </div>
              <div className="form-group"><label>Officer Full Name</label><input className="form-control" required value={woredaForm.officerFullName} onChange={e => setWoredaForm({ ...woredaForm, officerFullName: e.target.value })} /></div>
              <div className="form-group"><label>Officer Username</label><input className="form-control" required value={woredaForm.officerUsername} onChange={e => setWoredaForm({ ...woredaForm, officerUsername: e.target.value })} /></div>
              <div className="form-group"><label>Officer Phone (Optional)</label><input className="form-control" value={woredaForm.officerPhone} onChange={e => setWoredaForm({ ...woredaForm, officerPhone: e.target.value })} placeholder="0911223344" /></div>
              <div className="form-group"><label>Officer Email (Optional)</label><input type="email" className="form-control" value={woredaForm.officerEmail} onChange={e => setWoredaForm({ ...woredaForm, officerEmail: e.target.value })} placeholder="officer@gmail.com" /></div>
              <div className="form-group">
                <label>Officer Password</label>
                <input type="password" className="form-control" required value={woredaForm.officerPassword} onChange={e => setWoredaForm({ ...woredaForm, officerPassword: e.target.value })} />
                <PasswordRequirements password={woredaForm.officerPassword} username={woredaForm.officerUsername} />
              </div>

              <div style={{ margin: '0.85rem 0', padding: '0.65rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, fontSize: '0.86rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={includeWoredaDist} onChange={e => setIncludeWoredaDist(e.target.checked)} />
                  Also register valid Woreda Distributer now (visible to Zone Distributer)
                </label>
                {includeWoredaDist && (
                  <div style={{ marginTop: '0.65rem' }}>
                    <div className="form-group"><label>Distributer Full Name</label><input className="form-control" required value={woredaForm.distFullName} onChange={e => setWoredaForm({ ...woredaForm, distFullName: e.target.value })} /></div>
                    <div className="form-group"><label>Distributer Username</label><input className="form-control" required value={woredaForm.distUsername} onChange={e => setWoredaForm({ ...woredaForm, distUsername: e.target.value })} /></div>
                    <div className="form-group"><label>Distributer Phone (Optional)</label><input className="form-control" value={woredaForm.distPhone} onChange={e => setWoredaForm({ ...woredaForm, distPhone: e.target.value })} placeholder="0911223344" /></div>
                    <div className="form-group"><label>Distributer Email (Optional)</label><input type="email" className="form-control" value={woredaForm.distEmail} onChange={e => setWoredaForm({ ...woredaForm, distEmail: e.target.value })} placeholder="distributer@gmail.com" /></div>
                    <div className="form-group">
                      <label>Distributer Password</label>
                      <input type="password" className="form-control" required value={woredaForm.distPassword} onChange={e => setWoredaForm({ ...woredaForm, distPassword: e.target.value })} />
                      <PasswordRequirements password={woredaForm.distPassword} username={woredaForm.distUsername} />
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setModalError(''); setShowWoredaModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Woreda &amp; Staff</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Zone/Woreda Distributer or Woreda Officer */}
      {showDistModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>
                {distForm.role === 'woreda_officer'
                  ? 'Add Woreda Officer'
                  : distForm.role === 'woreda_distributer'
                    ? 'Add Woreda Distributer'
                    : 'Add Zone Distributer'}
              </h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowDistModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateZoneDistributer}>
              {(distForm.role === 'woreda_officer' || distForm.role === 'woreda_distributer') && (
                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                    <label style={{ margin: 0 }}>Target Woreda / City Administration</label>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={openAddWoredaOnlyModal}>
                      <MapPin size={12} /> + Add Woreda / City Admin
                    </button>
                  </div>
                  <select className="form-control" required value={distForm.locationId} onChange={e => setDistForm({ ...distForm, locationId: e.target.value })}>
                    <option value="">Select Woreda or City Administration...</option>
                    {woredas.map(w => (
                      <option key={w._id} value={w._id}>
                        {w.name} ({w.code}) — {w.adminType === 'CITY_ADMIN' ? 'City Administration' : 'Woreda'}
                      </option>
                    ))}
                  </select>
                  {woredas.length === 0 && (
                    <small style={{ color: 'var(--danger)' }}>No Woredas or City Administrations added yet. Click &ldquo;+ Add Woreda / City Admin&rdquo; first, then select it here.</small>
                  )}
                </div>
              )}
              <div className="form-group"><label>Full Name</label><input className="form-control" required value={distForm.fullName} onChange={e => setDistForm({ ...distForm, fullName: e.target.value })} /></div>
              <div className="form-group"><label>Username</label><input className="form-control" required value={distForm.username} onChange={e => setDistForm({ ...distForm, username: e.target.value })} /></div>
              <div className="form-group"><label>Phone (Optional)</label><input className="form-control" value={distForm.phone} onChange={e => setDistForm({ ...distForm, phone: e.target.value })} placeholder="0911223344" /></div>
              <div className="form-group"><label>Email (Optional)</label><input type="email" className="form-control" value={distForm.email} onChange={e => setDistForm({ ...distForm, email: e.target.value })} placeholder="user@gmail.com" /></div>
              <div className="form-group">
                <label>Password</label>
                <input type="password" className="form-control" required value={distForm.password} onChange={e => setDistForm({ ...distForm, password: e.target.value })} />
                <PasswordRequirements password={distForm.password} username={distForm.username} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setModalError(''); setShowDistModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">
                  {distForm.role === 'woreda_officer'
                    ? 'Create Woreda Officer'
                    : distForm.role === 'woreda_distributer'
                      ? 'Create Woreda Distributer'
                      : 'Create Zone Distributer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Woreda / City Administration Only */}
      {showAddWoredaOnlyModal && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3>Add Woreda / City Administration</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setWoredaOnlyError(''); setShowAddWoredaOnlyModal(false); }}><X size={16} /></button>
            </div>
            {woredaOnlyError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{woredaOnlyError}</span>
              </div>
            )}
            <form onSubmit={handleCreateWoredaOnly}>
              <div className="form-group">
                <label>Type</label>
                <select className="form-control" value={woredaOnlyForm.adminType} onChange={e => setWoredaOnlyForm({ ...woredaOnlyForm, adminType: e.target.value })}>
                  <option value="RURAL_WOREDA">Woreda (Rural Woreda)</option>
                  <option value="CITY_ADMIN">City Administration</option>
                </select>
              </div>
              <div className="form-group">
                <label>Woreda / City Administration Name (English)</label>
                <input className="form-control" required value={woredaOnlyForm.name} onChange={e => setWoredaOnlyForm({ ...woredaOnlyForm, name: e.target.value })} placeholder="e.g. Ankober or Debre Berhan" />
              </div>
              <div className="form-group">
                <label>Name (Amharic, Optional)</label>
                <input className="form-control" value={woredaOnlyForm.nameAm} onChange={e => setWoredaOnlyForm({ ...woredaOnlyForm, nameAm: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Code</label>
                <input className="form-control" required value={woredaOnlyForm.code} onChange={e => setWoredaOnlyForm({ ...woredaOnlyForm, code: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setWoredaOnlyError(''); setShowAddWoredaOnlyModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Commodity */}
      {showGoodModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3>{editingGoodId ? 'Edit Essential Commodity' : 'Add Essential Commodity'}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setEditingGoodId(null); setShowGoodModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateGood}>
              <div className="form-group"><label>Commodity Name</label><input className="form-control" required value={goodForm.name} onChange={e => setGoodForm({ ...goodForm, name: e.target.value })} /></div>
              <div className="form-group"><label>Amharic Name</label><input className="form-control" value={goodForm.nameAm} onChange={e => setGoodForm({ ...goodForm, nameAm: e.target.value })} /></div>
              <div className="form-group">
                <label>Unit</label>
                <select className="form-control" value={goodForm.unit} onChange={e => setGoodForm({ ...goodForm, unit: e.target.value })}>
                  <option value="kg">kg</option>
                  <option value="liter">liter</option>
                  <option value="piece">piece</option>
                  <option value="quintal">quintal</option>
                </select>
              </div>
              <div className="form-group"><label>Optional Price Ceiling (ETB)</label><input type="number" min="0" className="form-control" value={goodForm.priceCeiling} onChange={e => setGoodForm({ ...goodForm, priceCeiling: e.target.value })} /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setEditingGoodId(null); setShowGoodModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">{editingGoodId ? 'Update Commodity' : 'Save Commodity'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Set Quota Rule */}
      {showQuotaModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3>Set Monthly Quota Rule</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowQuotaModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleSaveQuotaRule}>
              <div className="form-group">
                <label>Commodity</label>
                <select className="form-control" required value={quotaForm.goodsId} onChange={e => setQuotaForm({ ...quotaForm, goodsId: e.target.value })}>
                  <option value="">Select Commodity...</option>
                  {goods.map(g => <option key={g._id} value={g._id}>{g.name} ({g.unit})</option>)}
                </select>
              </div>
              <div className="form-group"><label>Quantity Per Person (Monthly)</label><input type="number" min="0.1" step="0.1" className="form-control" required value={quotaForm.quantityPerPerson} onChange={e => setQuotaForm({ ...quotaForm, quantityPerPerson: e.target.value })} /></div>
              <div className="form-group"><label>Minimum Per Household (e.g. 2 for 1–2 members)</label><input type="number" min="0" step="0.1" className="form-control" value={quotaForm.minPerHousehold} onChange={e => setQuotaForm({ ...quotaForm, minPerHousehold: e.target.value })} /></div>
              <div className="form-group"><label>Maximum Per Household (e.g. 5 for 5+ members)</label><input type="number" min="0.1" step="0.1" className="form-control" required value={quotaForm.maxPerHousehold} onChange={e => setQuotaForm({ ...quotaForm, maxPerHousehold: e.target.value })} /></div>
              <div style={{ padding: '0.55rem 0.75rem', background: '#f8fafc', borderRadius: '6px', fontSize: '0.78rem', color: '#334155', marginBottom: '0.75rem' }}>
                <strong>Preview by Family Size:</strong>{' '}
                {[1, 2, 3, 4, 5].map(sz => {
                  const qpp = Number(quotaForm.quantityPerPerson || 0);
                  const minH = Number(quotaForm.minPerHousehold || 0);
                  const maxH = Number(quotaForm.maxPerHousehold || 0);
                  const val = Math.min(minH > 0 ? Math.max(minH, qpp * sz) : qpp * sz, maxH || Infinity);
                  return `${sz}${sz === 5 ? '+' : ''} mem: ${val}`;
                }).join(' • ')}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowQuotaModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Quota Rule</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Allocate Goods to Woredas with Family Quota & Price */}
      {showAllocModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '640px' }}>
            <div className="modal-header">
              <h3>Allocate Monthly Goods to Woredas</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowAllocModal(false)}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handlePublishAllocations}>
              <div className="form-group">
                <label>Commodity (Zone Available Stock: {getZoneStockForGood(allocForm.goodsId)})</label>
                <select className="form-control" required value={allocForm.goodsId} onChange={e => handleAllocGoodChange(e.target.value)}>
                  <option value="">Select Commodity...</option>
                  {goods.map(g => (
                    <option key={g._id} value={g._id}>
                      {g.name} ({g.unit}) — Available: {getZoneStockForGood(g._id)}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0.5rem' }}>
                <div className="form-group">
                  <label>Official Price (ETB)</label>
                  <input type="number" min="0" step="0.01" className="form-control" required value={allocForm.unitPrice} onChange={e => setAllocForm({ ...allocForm, unitPrice: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Quota / Person</label>
                  <input type="number" min="0.1" step="0.1" className="form-control" required value={allocForm.quotaPerPerson} onChange={e => setAllocForm({ ...allocForm, quotaPerPerson: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Min / Household</label>
                  <input type="number" min="0" step="0.1" className="form-control" value={allocForm.minPerHousehold} onChange={e => setAllocForm({ ...allocForm, minPerHousehold: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Max / Household</label>
                  <input type="number" min="0.1" step="0.1" className="form-control" required value={allocForm.maxPerHousehold} onChange={e => setAllocForm({ ...allocForm, maxPerHousehold: e.target.value })} />
                </div>
              </div>
              <div style={{ padding: '0.45rem 0.7rem', background: '#f8fafc', borderRadius: '6px', fontSize: '0.76rem', color: '#334155', marginBottom: '0.65rem' }}>
                <strong>Family Quota Preview:</strong>{' '}
                {[1, 2, 3, 4, 5].map(sz => {
                  const qpp = Number(allocForm.quotaPerPerson || 0);
                  const minH = Number(allocForm.minPerHousehold || 0);
                  const maxH = Number(allocForm.maxPerHousehold || 0);
                  const val = Math.min(minH > 0 ? Math.max(minH, qpp * sz) : qpp * sz, maxH || Infinity);
                  return `${sz}${sz === 5 ? '+' : ''} mem: ${val}`;
                }).join(' • ')}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  Woreda Allocations (Total Entered:{' '}
                  {Object.values(allocForm.quantities).reduce((s, v) => s + (Number(v) || 0), 0)} / {getZoneStockForGood(allocForm.goodsId)})
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleAutoDistributeEqual}>
                  Split Equally
                </button>
              </div>

              <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.5rem', marginBottom: '0.75rem' }}>
                {woredas.map(w => (
                  <div key={w._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.35rem 0.25rem', borderBottom: '1px solid #f1f5f9' }}>
                    <span><strong>{w.name}</strong> <code style={{ fontSize: '0.75rem' }}>{w.code}</code></span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="form-control"
                      style={{ width: '120px' }}
                      placeholder="Qty"
                      value={allocForm.quantities[w._id] ?? ''}
                      onChange={e => setAllocForm(prev => ({
                        ...prev,
                        quantities: { ...prev.quantities, [w._id]: e.target.value }
                      }))}
                    />
                  </div>
                ))}
              </div>

              <div className="form-group">
                <label>Allocation Note (Optional)</label>
                <input className="form-control" value={allocForm.note} onChange={e => setAllocForm({ ...allocForm, note: e.target.value })} placeholder="Monthly allocation directive..." />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAllocModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Publish Monthly Allocations</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CollectionLetterModal allocation={selectedLetter} onClose={() => setSelectedLetter(null)} />
      <ResetPasswordModal
        user={resetTargetUser}
        onClose={() => setResetTargetUser(null)}
        onSuccess={(message) => {
          setMsg(message);
          fetchData();
        }}
      />
    </div>
  );
};
