import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { extractApiErrorMessage, sanitizeDigitsOnly } from '../utils/formValidators';
import { validatePassword } from '../utils/passwordValidator';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { PasswordInput } from '../components/PasswordInput';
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
  const [woredaDistributors, setWoredaDistributors] = useState([]);
  const [staffRoleFilter, setStaffRoleFilter] = useState('all');
  const [staffWoredaFilter, setStaffWoredaFilter] = useState('');
  const [staffSearch, setStaffSearch] = useState('');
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
  const [allocDetailItem, setAllocDetailItem] = useState(null);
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
  const [fingerprintSimEnabled, setFingerprintSimEnabled] = useState(false);
  const [togglingFpSetting, setTogglingFpSetting] = useState(false);
  const [needSummary, setNeedSummary] = useState(null);
  const [selectedNeedGoodsId, setSelectedNeedGoodsId] = useState('');
  const [overrideModal, setOverrideModal] = useState({
    open: false,
    goodsId: '',
    goodsName: '',
    woredaId: '',
    reason: '',
    q1_2: '2',
    q3_5: '3',
    q6_plus: '5',
    s1_2: '1',
    s3_5: '2',
    s6_plus: '2',
    submitting: false,
    error: ''
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      const [sumRes, worRes, gRes, qRes, uRes, dirRes, ordRes, invRes, allocRes, setRes] = await Promise.all([
        api.get('/dashboard/summary'),
        api.get('/locations?type=woreda'),
        api.get('/goods'),
        api.get('/quota-rules'),
        api.get('/users'),
        api.get('/users/receiving-directory').catch(() => ({ data: { success: false } })),
        api.get('/supply-orders?status=pending'),
        api.get('/inventory?status=available'),
        api.get('/allocations').catch(() => ({ data: { success: false } })),
        api.get('/settings').catch(() => ({ data: { success: false } }))
      ]);

      if (sumRes.data.success) setSummary(sumRes.data.data);
      if (worRes.data.success) setWoredas(worRes.data.data || []);
      if (gRes.data.success) setGoods(gRes.data.data || []);
      if (qRes.data.success) setQuotaRules(qRes.data.data || []);
      if (uRes.data.success) setUsers(uRes.data.data || []);
      if (dirRes.data.success) {
        const list = (dirRes.data.data?.offices || []).flatMap(office =>
          (office.distributers || []).map(d => ({
            ...d,
            woredaName: office.name,
            woredaNameAm: office.nameAm || office.name
          }))
        );
        setWoredaDistributors(list);
      }
      if (ordRes.data.success) setPendingOrders(ordRes.data.data || []);
      if (invRes.data.success) setZoneInventory((invRes.data.data || []).filter(b => b.locationId?.type === 'zone' && b.quantity > 0));
      if (setRes.data.success) {
        const fpRow = (setRes.data.data || []).find(s => s.key === 'fingerprintSimulationEnabled');
        setFingerprintSimEnabled(fpRow?.value === true || fpRow?.value === 'true');
      }
      const firstGid = selectedNeedGoodsId || gRes.data?.data?.[0]?._id || '';
      if (firstGid) {
        setSelectedNeedGoodsId(firstGid);
        const needRes = await api.get(`/allocations/need-summary?goodsId=${firstGid}`).catch(() => ({ data: { success: false } }));
        if (needRes.data?.success) setNeedSummary(needRes.data.data);
      }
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
        if (officerRes.data.success) {
          const targetName = woredaForm.name || 'selected Woreda';
          setMsg(`Officer '${cleanUsername}' assigned to '${targetName}'.`);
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
        }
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

  const loadNeedSummary = async (gid) => {
    setSelectedNeedGoodsId(gid);
    if (!gid) {
      setNeedSummary(null);
      return null;
    }
    try {
      const res = await api.get(`/allocations/need-summary?goodsId=${gid}`);
      if (res.data.success) {
        setNeedSummary(res.data.data);
        return res.data.data;
      }
    } catch {
      setNeedSummary(null);
    }
    return null;
  };

  const openAllocModal = async (presetGoodsId = '') => {
    setModalError('');
    const gid = presetGoodsId || selectedNeedGoodsId || goods[0]?._id || '';
    const g = goods.find(item => item._id === gid);
    const rule = quotaRules.find(r => (r.goodsId?._id || r.goodsId) === gid);
    const summaryForGood = needSummary?.goods?._id === gid ? needSummary : await loadNeedSummary(gid);
    const initQuantities = {};
    woredas.forEach(w => {
      const existing = (allocationsData.outgoing || []).find(
        a =>
          a.periodKey === allocationsData.currentPeriodKey &&
          (a.toLocationId?._id || a.toLocationId) === w._id &&
          (a.goodsId?._id || a.goodsId) === gid
      );
      const needRow = (summaryForGood?.rows || []).find(r => r.locationId?.toString() === w._id?.toString());
      initQuantities[w._id] = existing
        ? String(existing.allocatedQuantity)
        : (needRow && needRow.need > 0 ? String(needRow.need) : '');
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

  const handleAllocGoodChange = async (gid) => {
    const g = goods.find(item => item._id === gid);
    const rule = quotaRules.find(r => (r.goodsId?._id || r.goodsId) === gid);
    const summaryForGood = await loadNeedSummary(gid);
    const initQuantities = {};
    woredas.forEach(w => {
      const existing = (allocationsData.outgoing || []).find(
        a =>
          a.periodKey === allocationsData.currentPeriodKey &&
          (a.toLocationId?._id || a.toLocationId) === w._id &&
          (a.goodsId?._id || a.goodsId) === gid
      );
      const needRow = (summaryForGood?.rows || []).find(r => r.locationId?.toString() === w._id?.toString());
      initQuantities[w._id] = existing
        ? String(existing.allocatedQuantity)
        : (needRow && needRow.need > 0 ? String(needRow.need) : '');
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

  const getStaffCategory = (u) => {
    if (['woreda_officer', 'WOREDA_OFFICER'].includes(u.role)) return 'woreda_officer';
    if (['distributer', 'DISTRIBUTER', 'STOREKEEPER', 'store_manager'].includes(u.role)) {
      const targetLocId = (u.locationId?._id || u.locationId)?.toString() || '';
      if (u.locationId?.type === 'zone' || targetLocId === zoneId?.toString()) {
        return 'zone_distributer';
      }
      return 'woreda_distributer';
    }
    return 'other';
  };

  const formatStaffRoleLabel = (u) => {
    const cat = getStaffCategory(u);
    if (cat === 'woreda_officer') return isAm ? 'የወረዳ ኃላፊ' : 'Woreda Officer';
    if (cat === 'woreda_distributer') return isAm ? 'የወረዳ አከፋፋይ' : 'Woreda Distributor';
    if (cat === 'zone_distributer') return isAm ? 'የዞን አከፋፋይ' : 'Zone Distributor';
    return u.role;
  };

  const staffCounts = {
    all: visibleZoneStaff.length,
    woreda_officer: visibleZoneStaff.filter(u => getStaffCategory(u) === 'woreda_officer').length,
    woreda_distributer: visibleZoneStaff.filter(u => getStaffCategory(u) === 'woreda_distributer').length,
    zone_distributer: visibleZoneStaff.filter(u => getStaffCategory(u) === 'zone_distributer').length
  };

  const filteredZoneStaff = visibleZoneStaff.filter(u => {
    if (staffRoleFilter !== 'all' && getStaffCategory(u) !== staffRoleFilter) return false;
    if (staffWoredaFilter) {
      const targetLocId = (u.locationId?._id || u.locationId)?.toString() || '';
      if (targetLocId !== staffWoredaFilter) return false;
    }
    if (staffSearch.trim()) {
      const q = staffSearch.trim().toLowerCase();
      const nameMatch = (u.fullName || '').toLowerCase().includes(q);
      const userMatch = (u.username || '').toLowerCase().includes(q);
      if (!nameMatch && !userMatch) return false;
    }
    return true;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <TrendingUp size={22} color="#2563eb" />
            {isAm ? 'የዞን መነሻ' : 'Zone Home'}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? 'ሸቀጦችን ይመድቡ እና ክምችቱን ይከታተሉ።'
              : 'Allocate goods and follow the stock.'}
          </p>
        </div>

        {pendingOrders.length > 0 && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Link to="/requests" className="btn btn-primary btn-sm">
              <ArrowRightLeft size={15} /> {isAm ? `የወረዳ ትዕዛዞችን ይገምግሙ (${pendingOrders.length})` : `Review Woreda Orders (${pendingOrders.length})`}
            </Link>
          </div>
        )}
      </div>

      {msg && <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}><CheckCircle size={16} /> {msg}</div>}
      {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}><AlertTriangle size={16} /> {errorMsg}</div>}

      <div className="tabs" style={{ marginBottom: '1rem' }}>
        <button className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}>
          {isAm ? 'አጠቃላይ እይታ' : 'Overview'}
        </button>
        <button className={`tab-btn ${activeTab === 'allocations' ? 'active' : ''}`} onClick={() => setActiveTab('allocations')}>
          {isAm ? `ድልድል (${allocationsData.outgoing?.length || 0})` : `Allocate (${allocationsData.outgoing?.length || 0})`}
        </button>
        <button className={`tab-btn ${activeTab === 'woredas' ? 'active' : ''}`} onClick={() => setActiveTab('woredas')}>
          {isAm ? `ወረዳዎች (${woredas.length})` : `Woredas (${woredas.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'catalog' ? 'active' : ''}`} onClick={() => setActiveTab('catalog')}>
          {isAm ? `ሸቀጦችና የኮታ ደንቦች (${goods.length})` : `Goods & Quota Rules (${goods.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'staff' ? 'active' : ''}`} onClick={() => setActiveTab('staff')}>
          {isAm ? `ሰራተኞች (${visibleZoneStaff.length})` : `Staff (${visibleZoneStaff.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'woredaDistributors' ? 'active' : ''}`} onClick={() => setActiveTab('woredaDistributors')}>
          {isAm ? `የወረዳ አከፋፋዮች (${woredaDistributors.length})` : `Woreda Distributors (${woredaDistributors.length})`}
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>{isAm ? 'የዞን መረጃ በመጫን ላይ...' : 'Loading Zone data...'}</div>
      ) : activeTab === 'overview' ? (
        <>
          <div className="grid-cards">
            <div className="card">
              <div className="card-title">{isAm ? 'በዞኑ ያሉ ወረዳዎች' : 'Woredas in Zone'}</div>
              <div className="card-value">{woredas.length}</div>
            </div>
            {(metrics.ordersByStatus?.pending || 0) > 0 && (
              <div className="card">
                <div className="card-title">{isAm ? 'በመጠባበቅ ላይ ያሉ ትዕዛዞች' : 'Pending Supply Orders'}</div>
                <div className="card-value">{metrics.ordersByStatus?.pending || 0}</div>
              </div>
            )}
            <div className="card">
              <div className="card-title">{isAm ? 'እጥረት ያጋጠማቸው ትዕዛዞች' : 'Shortage Orders'}</div>
              <div className="card-value" style={{ color: 'var(--danger)' }}>{metrics.shortagesCount || 0}</div>
            </div>
            <div className="card">
              <div className="card-title">{isAm ? 'ጊዜው የሚያበቃ (≤ 30 ቀናት)' : 'Expiring (≤ 30 Days)'}</div>
              <div className="card-value" style={{ color: '#d97706' }}>{metrics.expiringSoonCount || 0}</div>
            </div>
          </div>

          <div className="table-container" style={{ marginTop: '1rem' }}>
            <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid var(--border)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Package size={16} color="var(--primary)" />
              {isAm ? 'የዞን ክምችት በእቃ (ያለው ብዛት)' : 'Zone Stock by Item (Available Quantity)'}
            </div>
            <table>
              <thead>
                <tr>
                  <th>{isAm ? 'እቃ' : 'Item'}</th>
                  <th>{isAm ? 'መለኪያ' : 'Unit'}</th>
                  <th>{isAm ? 'ያለው ብዛት' : 'Available Quantity'}</th>
                </tr>
              </thead>
              <tbody>
                {goods.length === 0 ? (
                  <tr>
                    <td colSpan="3" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      {isAm ? 'እስካሁን የተመዘገበ እቃ የለም።' : 'No items registered yet.'}
                    </td>
                  </tr>
                ) : (
                  goods.map((g) => {
                    const avail = getZoneStockForGood(g._id);
                    return (
                      <tr key={g._id}>
                        <td><strong>{isAm ? g.nameAm || g.name : g.name}</strong></td>
                        <td>{g.unit}</td>
                        <td>
                          <strong style={{ color: avail > 0 ? '#15803d' : '#64748b' }}>
                            {Number(avail || 0).toLocaleString()} {g.unit}
                          </strong>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : activeTab === 'allocations' ? (() => {
        const formatAllocStatus = (st) => {
          switch (st) {
            case 'allocated':
              return isAm ? 'ደብዳቤ በመጠባበቅ' : 'Waiting for letter';
            case 'letter_issued':
              return isAm ? 'ለመላክ ዝግጁ' : 'Ready to send';
            case 'dispatched':
              return isAm ? 'ተልኳል' : 'Sent';
            case 'received':
            case 'received_with_shortage':
              return isAm ? 'ደርሷል' : 'Received';
            default:
              return st ? st.replace(/_/g, ' ') : '';
          }
        };
        const allocStatusBadge = (st) => {
          if (st === 'received') return 'badge-success';
          if (st === 'received_with_shortage') return 'badge-danger';
          if (st === 'letter_issued' || st === 'dispatched') return 'badge-info';
          return 'badge-warning';
        };

        return (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h3>{isAm ? 'የዞን መጋዘን' : 'Zone Store'}</h3>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', margin: 0 }}>
                {isAm
                  ? `ወርሃዊ የወረዳ ድልድል (${allocationsData.currentPeriodKey || 'የአሁኑ ወር'})`
                  : `Monthly Woreda Allocations (${allocationsData.currentPeriodKey || 'Current Month'})`}
              </p>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => openAllocModal()}>
              <Package size={15} /> {isAm ? 'ለወረዳዎች መድብ' : 'Allocate'}
            </button>
          </div>

          <div className="grid-cards" style={{ marginBottom: '1.25rem' }}>
            {goods.map(g => {
              const avail = getZoneStockForGood(g._id);
              const summaryRow = (allocationsData.outgoingSummaryByGoods || []).find(
                s => (s.goodsId?._id || s.goodsId)?.toString() === g._id?.toString()
              );
              const waitingToSend = summaryRow?.totalPendingPickup || 0;
              const freeToAllocate = Math.max(0, Number((avail - waitingToSend).toFixed(2)));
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
                  <div className="card-title" style={{ marginBottom: '0.35rem', fontWeight: 700 }}>
                    {isAm ? (g.nameAm || g.name) : g.name} ({g.unit})
                  </div>
                  <div style={{ fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '0.2rem', marginBottom: '0.6rem' }}>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>{isAm ? 'በመጋዘን ያለ' : 'In store'}:</span>{' '}
                      <strong style={{ color: avail > 0 ? '#15803d' : 'var(--text-muted)' }}>{avail} {g.unit}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>{isAm ? 'ለመላክ በመጠባበቅ' : 'Waiting to send'}:</span>{' '}
                      <strong>{waitingToSend} {g.unit}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>{isAm ? 'ለመመደብ ነጻ' : 'Free to allocate'}:</span>{' '}
                      <strong style={{ color: freeToAllocate > 0 ? '#1d4ed8' : 'var(--text-muted)' }}>{freeToAllocate} {g.unit}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ width: '100%' }}
                    disabled={avail <= 0}
                    onClick={() => openAllocModal(g._id)}
                  >
                    {isAm ? 'መድብ' : 'Allocate'}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Woreda Need Table (Verified Households by Family Size Group) */}
          <div style={{ marginBottom: '1.25rem', padding: '0.9rem', background: '#f8fafc', border: '1px solid var(--border)', borderRadius: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '0.95rem' }}>Woreda Household Need Summary</h4>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Calculated from verified households only (groups 1–2, 3–5, 6+ members)
                </p>
              </div>
              <select
                className="form-control"
                style={{ width: 'auto', minWidth: '180px' }}
                value={selectedNeedGoodsId}
                onChange={e => loadNeedSummary(e.target.value)}
              >
                {goods.map(g => (
                  <option key={g._id} value={g._id}>{g.name} ({g.unit})</option>
                ))}
              </select>
            </div>

            {needSummary && needSummary.exceedsStock && (
              <div className="alert-banner alert-warning" style={{ marginBottom: '0.75rem', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e' }}>
                <span>
                  <strong>Stock Warning:</strong> Total Woreda need ({needSummary.totalNeed} {needSummary.goods?.unit}) exceeds Zone stock ({needSummary.availableStock} {needSummary.goods?.unit}).
                  {!needSummary.shortageMode
                    ? ' You can activate Shortage Mode or adjust Woreda quantities.'
                    : ' Even in Shortage Mode, stock is not enough — allocations above available stock are blocked.'}
                </span>
                {!needSummary.shortageMode && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      await api.post('/quota-rules', {
                        goodsId: needSummary.goods._id,
                        useFamilyTiers: true,
                        shortageMode: true,
                        familyTiers: [
                          { minMembers: 1, maxMembers: 2, quantity: 2 },
                          { minMembers: 3, maxMembers: 5, quantity: 3 },
                          { minMembers: 6, maxMembers: null, quantity: 5 }
                        ],
                        shortageTiers: [
                          { minMembers: 1, maxMembers: 2, quantity: 1 },
                          { minMembers: 3, maxMembers: 5, quantity: 2 },
                          { minMembers: 6, maxMembers: null, quantity: 2 }
                        ]
                      });
                      await fetchData();
                      await loadNeedSummary(needSummary.goods._id);
                      setMsg('Shortage Mode activated.');
                    }}
                  >
                    Activate Shortage Mode
                  </button>
                )}
              </div>
            )}

            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Woreda</th>
                    <th>1–2</th>
                    <th>3–5</th>
                    <th>6+</th>
                    <th>Total Households</th>
                    <th>Need</th>
                    <th>Zone Stock</th>
                    <th>Quota Mode</th>
                  </tr>
                </thead>
                <tbody>
                  {!needSummary || (needSummary.rows || []).length === 0 ? (
                    <tr><td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No Woreda household data found.</td></tr>
                  ) : (
                    needSummary.rows.map(r => (
                      <tr key={r.locationId}>
                        <td><strong>{r.name}</strong></td>
                        <td>{r.group1_2}</td>
                        <td>{r.group3_5}</td>
                        <td>{r.group6_plus}</td>
                        <td><strong>{r.totalHouseholds}</strong></td>
                        <td><strong>{r.need} {needSummary.goods?.unit}</strong></td>
                        <td>{needSummary.availableStock} {needSummary.goods?.unit}</td>
                        <td>
                          <span className={`badge ${r.quotaMode === 'shortage' ? 'badge-warning' : 'badge-info'}`}>
                            {r.quotaMode}
                          </span>
                          {r.isOverride && (
                            <span className="badge badge-secondary" style={{ marginLeft: '0.3rem' }} title={r.overrideReason}>
                              Override
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>{isAm ? 'ወረዳ' : 'Woreda'}</th>
                <th>{isAm ? 'እቃ' : 'Item'}</th>
                <th>{isAm ? 'ብዛት' : 'Quantity'}</th>
                <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
                <th>{isAm ? 'ዝርዝር' : 'Details'}</th>
              </tr>
            </thead>
            <tbody>
              {(allocationsData.outgoing || []).length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {isAm
                      ? 'እስካሁን የተመደበ ወርሃዊ ድልድል የለም።'
                      : 'No monthly Woreda allocations published yet.'}
                  </td>
                </tr>
              ) : (
                (allocationsData.outgoing || []).map(a => (
                  <tr key={a._id}>
                    <td><strong>{a.toLocationId?.name || '—'}</strong></td>
                    <td>{isAm ? (a.goodsId?.nameAm || a.goodsId?.name) : a.goodsId?.name}</td>
                    <td><strong>{a.allocatedQuantity}</strong> {a.goodsId?.unit}</td>
                    <td>
                      <span className={`badge ${allocStatusBadge(a.status)}`}>
                        {formatAllocStatus(a.status)}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setAllocDetailItem(a)}
                      >
                        {isAm ? 'ዝርዝር' : 'Details'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        );
      })() : activeTab === 'woredas' ? (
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
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderLeft: '4px solid var(--primary)' }}>
            <div>
              <h3 style={{ marginBottom: '0.2rem' }}>Fingerprint Verification (Simulation)</h3>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', margin: 0 }}>
                Demo setting: when ON, Kebele Distributers must scan a simulated fingerprint test code (or get a Kebele Officer override) before giving goods.
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span className={`badge ${fingerprintSimEnabled ? 'badge-success' : 'badge-secondary'}`}>
                {fingerprintSimEnabled ? 'ON (Required)' : 'OFF'}
              </span>
              <button
                type="button"
                disabled={togglingFpSetting}
                className={`btn btn-sm ${fingerprintSimEnabled ? 'btn-secondary' : 'btn-primary'}`}
                onClick={async () => {
                  try {
                    setTogglingFpSetting(true);
                    setErrorMsg('');
                    const nextVal = !fingerprintSimEnabled;
                    const res = await api.put('/settings/fingerprintSimulationEnabled', { value: nextVal });
                    if (res.data.success) {
                      setFingerprintSimEnabled(nextVal);
                      setMsg(`Fingerprint Verification (Simulation) turned ${nextVal ? 'ON' : 'OFF'}.`);
                    }
                  } catch (err) {
                    setErrorMsg(extractApiErrorMessage(err, 'Failed to update fingerprint simulation setting'));
                  } finally {
                    setTogglingFpSetting(false);
                  }
                }}
              >
                {togglingFpSetting ? 'Saving...' : (fingerprintSimEnabled ? 'Turn Off' : 'Turn On')}
              </button>
            </div>
          </div>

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
                <tr><th>Commodity</th><th>Mode</th><th>Family Tiers (1–2 / 3–5 / 6+)</th><th>Per Person</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {quotaRules.map(q => (
                  <tr key={q._id}>
                    <td><strong>{q.goodsId?.name}</strong></td>
                    <td>
                      <button
                        type="button"
                        className={`btn btn-sm ${q.shortageMode ? 'btn-warning' : 'btn-secondary'}`}
                        onClick={async () => {
                          await api.post('/quota-rules', {
                            goodsId: q.goodsId?._id || q.goodsId,
                            shortageMode: !q.shortageMode
                          });
                          await fetchData();
                          setMsg(`Shortage mode turned ${!q.shortageMode ? 'ON' : 'OFF'} for ${q.goodsId?.name}.`);
                        }}
                      >
                        {q.shortageMode ? 'Shortage ON' : 'Normal'}
                      </button>
                    </td>
                    <td style={{ fontSize: '0.8rem' }}>
                      {Array.isArray(q.familyTiers) && q.familyTiers.length > 0
                        ? q.familyTiers.map(t => `${t.minMembers}${t.maxMembers ? `-${t.maxMembers}` : '+'}: ${t.quantity}`).join(' | ')
                        : `Formula (${q.quantityPerPerson}/person)`}
                    </td>
                    <td>{q.quantityPerPerson} {q.goodsId?.unit}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            setOverrideModal({
                              open: true,
                              goodsId: q.goodsId?._id || q.goodsId,
                              goodsName: q.goodsId?.name || 'Item',
                              woredaId: woredas[0]?._id || '',
                              reason: '',
                              q1_2: '2',
                              q3_5: '3',
                              q6_plus: '5',
                              s1_2: '1',
                              s3_5: '2',
                              s6_plus: '2',
                              submitting: false,
                              error: ''
                            })
                          }
                        >
                          Woreda Override
                        </button>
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
      ) : activeTab === 'woredaDistributors' ? (
        <div className="card">
          <div style={{ marginBottom: '1rem' }}>
            <h3>{isAm ? 'የወረዳ አከፋፋዮች (ለንባብ ብቻ)' : 'Woreda Distributors (Read Only)'}</h3>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', margin: 0 }}>
              {isAm
                ? 'በዞንዎ ውስጥ ያሉ የተመዘገቡ የወረዳ አከፋፋዮች ዝርዝር።'
                : 'Registered Woreda Distributors in your zone.'}
            </p>
          </div>
          <table>
            <thead>
              <tr>
                <th>{isAm ? 'ሙሉ ስም' : 'Full Name'}</th>
                <th>{isAm ? 'ወረዳ' : 'Woreda'}</th>
                <th>{isAm ? 'ስልክ' : 'Phone'}</th>
                <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
              </tr>
            </thead>
            <tbody>
              {woredaDistributors.length === 0 ? (
                <tr>
                  <td colSpan="4" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {isAm ? 'ምንም የወረዳ አከፋፋይ አልተገኘም።' : 'No Woreda Distributors found.'}
                  </td>
                </tr>
              ) : (
                woredaDistributors.map(d => (
                  <tr key={d._id}>
                    <td><strong>{d.fullName}</strong></td>
                    <td>{isAm ? (d.woredaNameAm || d.woredaName) : d.woredaName}</td>
                    <td>{d.phone || '—'}</td>
                    <td>
                      <span className={`badge ${d.status === 'active' ? 'badge-success' : 'badge-danger'}`}>
                        {isAm ? (d.status === 'active' ? 'ንቁ' : 'ቦዘኔ') : d.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3>{isAm ? 'በዞን ስር ያሉ ሰራተኞች' : 'Hierarchical Staff Under Zone'}</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={openAddWoredaOnlyModal}
              >
                <MapPin size={15} /> {isAm ? 'ወረዳ / ከተማ አስተዳደር ጨምር' : 'Add Woreda / City Administration'}
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setModalError('');
                  setDistForm({ role: 'woreda_officer', locationId: woredas[0]?._id || '', fullName: '', username: '', password: '', phone: '' });
                  setShowDistModal(true);
                }}
              >
                <UserPlus size={15} /> {isAm ? 'የወረዳ ኃላፊ ጨምር' : 'Add Woreda Officer'}
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setModalError('');
                  setDistForm({ role: 'distributer', locationId: '', fullName: '', username: '', password: '', phone: '' });
                  setShowDistModal(true);
                }}
              >
                <UserPlus size={15} /> {isAm ? 'የዞን አከፋፋይ ጨምር' : 'Add Zone Distributor'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {[
                { key: 'all', label: isAm ? `ሁሉም (${staffCounts.all})` : `All (${staffCounts.all})` },
                { key: 'woreda_officer', label: isAm ? `የወረዳ ኃላፊዎች (${staffCounts.woreda_officer})` : `Woreda Officers (${staffCounts.woreda_officer})` },
                { key: 'woreda_distributer', label: isAm ? `የወረዳ አከፋፋዮች (${staffCounts.woreda_distributer})` : `Woreda Distributors (${staffCounts.woreda_distributer})` },
                { key: 'zone_distributer', label: isAm ? `የዞን አከፋፋዮች (${staffCounts.zone_distributer})` : `Zone Distributors (${staffCounts.zone_distributer})` }
              ].map(btn => (
                <button
                  key={btn.key}
                  type="button"
                  className={`btn btn-sm ${staffRoleFilter === btn.key ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setStaffRoleFilter(btn.key)}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="form-control"
                style={{ width: 'auto', minWidth: '170px' }}
                value={staffWoredaFilter}
                onChange={e => setStaffWoredaFilter(e.target.value)}
              >
                <option value="">{isAm ? 'ሁሉም ወረዳዎች' : 'All Woredas'}</option>
                {woredas.map(w => (
                  <option key={w._id} value={w._id}>
                    {isAm ? (w.nameAm || w.name) : w.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                className="form-control"
                style={{ width: 'auto', minWidth: '210px' }}
                placeholder={isAm ? 'በስም ወይም በተጠቃሚ ስም ይፈልጉ...' : 'Search name or username...'}
                value={staffSearch}
                onChange={e => setStaffSearch(e.target.value)}
              />
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>{isAm ? 'ሙሉ ስም' : 'Full Name'}</th>
                <th>{isAm ? 'የተጠቃሚ ስም' : 'Username'}</th>
                <th>{isAm ? 'ሚና' : 'Role'}</th>
                <th>{isAm ? 'ቢሮ' : 'Office'}</th>
                <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
                {staffRoleFilter !== 'woreda_distributer' && (
                  <th>{isAm ? 'ተግባር' : 'Action'}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {filteredZoneStaff.length === 0 ? (
                <tr>
                  <td colSpan={staffRoleFilter !== 'woreda_distributer' ? 6 : 5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {isAm ? 'ምንም ሰራተኛ አልተገኘም' : 'No staff found'}
                  </td>
                </tr>
              ) : (
              filteredZoneStaff.map(u => (
                <tr key={u._id}>
                  <td><strong>{u.fullName}</strong></td>
                  <td><code>{u.username}</code></td>
                  <td><span className="badge badge-info">{formatStaffRoleLabel(u)}</span></td>
                  <td>{u.locationId?.name || '—'}</td>
                  <td>
                    <span className={`badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}`}>
                      {isAm ? (u.status === 'active' ? 'ንቁ' : 'ቦዘኔ') : u.status}
                    </span>
                  </td>
                  {staffRoleFilter !== 'woreda_distributer' && (
                  <td>
                    {getStaffCategory(u) === 'woreda_distributer' ? (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>—</span>
                    ) : (
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => setResetTargetUser(u)}
                        >
                          <Key size={13} /> {isAm ? 'የይለፍ ቃል ቀይር' : 'Reset Password'}
                        </button>
                        <button className="btn btn-secondary btn-sm" onClick={() => handleToggleUserStatus(u)}>
                          {u.status === 'active' ? (isAm ? 'አቦዝን' : 'Deactivate') : (isAm ? 'አንቃ' : 'Activate')}
                        </button>
                        {(() => {
                          const canDelete = (u.createdBy?._id || u.createdBy)?.toString() === currentUserId;
                          return (
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={!canDelete}
                              title={canDelete ? (isAm ? 'እርስዎ የጨመሩትን መለያ አስወግድ' : 'Remove account you added') : (isAm ? 'መለያውን የጨመረው ኃላፊ ብቻ ማስወገድ ይችላል' : 'Only the officer who added this account can remove it')}
                              onClick={() => handleDeleteUser(u)}
                            >
                              <Trash2 size={13} /> {isAm ? 'አስወግድ' : 'Remove'}
                            </button>
                          );
                        })()}
                      </div>
                    )}
                  </td>
                  )}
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
              <div className="form-group"><label>Officer Phone (Optional)</label><input type="text" inputMode="numeric" maxLength={10} className="form-control" value={woredaForm.officerPhone} onChange={e => setWoredaForm({ ...woredaForm, officerPhone: sanitizeDigitsOnly(e.target.value, 10) })} placeholder="0911223344" /></div>
              <div className="form-group"><label>Officer Email (Optional)</label><input type="email" className="form-control" value={woredaForm.officerEmail} onChange={e => setWoredaForm({ ...woredaForm, officerEmail: e.target.value })} placeholder="officer@gmail.com" /></div>
              <div className="form-group">
                <label>Officer Password</label>
                <PasswordInput required value={woredaForm.officerPassword} onChange={e => setWoredaForm({ ...woredaForm, officerPassword: e.target.value })} />
                <PasswordRequirements password={woredaForm.officerPassword} username={woredaForm.officerUsername} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setModalError(''); setShowWoredaModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Woreda &amp; Officer</button>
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
              {distForm.role === 'woreda_officer' && (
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
              <div className="form-group"><label>Phone (Optional)</label><input type="text" inputMode="numeric" maxLength={10} className="form-control" value={distForm.phone} onChange={e => setDistForm({ ...distForm, phone: sanitizeDigitsOnly(e.target.value, 10) })} placeholder="0911223344" /></div>
              <div className="form-group"><label>Email (Optional)</label><input type="email" className="form-control" value={distForm.email} onChange={e => setDistForm({ ...distForm, email: e.target.value })} placeholder="user@gmail.com" /></div>
              <div className="form-group">
                <label>Password</label>
                <PasswordInput required value={distForm.password} onChange={e => setDistForm({ ...distForm, password: e.target.value })} />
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
              <h3>{isAm ? 'ለወረዳዎች ወርሃዊ እቃ መድብ' : 'Allocate Monthly Goods to Woredas'}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowAllocModal(false)}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handlePublishAllocations}>
              <div className="form-group">
                <label>
                  {isAm
                    ? `እቃ (በዞን መጋዘን ያለ: ${getZoneStockForGood(allocForm.goodsId)})`
                    : `Item (In Zone Store: ${getZoneStockForGood(allocForm.goodsId)})`}
                </label>
                <select className="form-control" required value={allocForm.goodsId} onChange={e => handleAllocGoodChange(e.target.value)}>
                  <option value="">{isAm ? 'እቃ ይምረጡ...' : 'Select Item...'}</option>
                  {goods.map(g => (
                    <option key={g._id} value={g._id}>
                      {isAm ? (g.nameAm || g.name) : g.name} ({g.unit}) — {isAm ? 'ያለ' : 'In store'}: {getZoneStockForGood(g._id)}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  {isAm ? 'የወረዳ መጠኖች' : 'Woreda Quantities'} ({isAm ? 'ጠቅላላ' : 'Total'}:{' '}
                  {Object.values(allocForm.quantities).reduce((s, v) => s + (Number(v) || 0), 0)} / {getZoneStockForGood(allocForm.goodsId)})
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleAutoDistributeEqual}>
                  {isAm ? 'እኩል አከፋፍል' : 'Split Equally'}
                </button>
              </div>

              <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.5rem', marginBottom: '0.85rem' }}>
                {woredas.map(w => (
                  <div key={w._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.35rem 0.25rem', borderBottom: '1px solid #f1f5f9' }}>
                    <span><strong>{w.name}</strong> <code style={{ fontSize: '0.75rem' }}>{w.code}</code></span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="form-control"
                      style={{ width: '120px' }}
                      placeholder={isAm ? 'መጠን' : 'Qty'}
                      value={allocForm.quantities[w._id] ?? ''}
                      onChange={e => setAllocForm(prev => ({
                        ...prev,
                        quantities: { ...prev.quantities, [w._id]: e.target.value }
                      }))}
                    />
                  </div>
                ))}
              </div>

              <div style={{ padding: '0.75rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', marginBottom: '0.75rem' }}>
                <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: '0.5rem', color: '#0f172a' }}>
                  {isAm ? 'ዋጋ እና ኮታ' : 'Price and quota'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0.5rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>{isAm ? 'ዋጋ (ብር)' : 'Price (ETB)'}</label>
                    <input type="number" min="0" step="0.01" className="form-control" required value={allocForm.unitPrice} onChange={e => setAllocForm({ ...allocForm, unitPrice: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>{isAm ? 'ለ1 ሰው' : 'Quota / Person'}</label>
                    <input type="number" min="0.1" step="0.1" className="form-control" required value={allocForm.quotaPerPerson} onChange={e => setAllocForm({ ...allocForm, quotaPerPerson: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>{isAm ? 'ዝቅተኛ / ቤተሰብ' : 'Min / Household'}</label>
                    <input type="number" min="0" step="0.1" className="form-control" value={allocForm.minPerHousehold} onChange={e => setAllocForm({ ...allocForm, minPerHousehold: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>{isAm ? 'ከፍተኛ / ቤተሰብ' : 'Max / Household'}</label>
                    <input type="number" min="0.1" step="0.1" className="form-control" required value={allocForm.maxPerHousehold} onChange={e => setAllocForm({ ...allocForm, maxPerHousehold: e.target.value })} />
                  </div>
                </div>
                <div style={{ marginTop: '0.5rem', fontSize: '0.76rem', color: '#334155' }}>
                  <strong>{isAm ? 'የቤተሰብ ኮታ' : 'Family Quota Preview'}:</strong>{' '}
                  {[1, 2, 3, 4, 5].map(sz => {
                    const qpp = Number(allocForm.quotaPerPerson || 0);
                    const minH = Number(allocForm.minPerHousehold || 0);
                    const maxH = Number(allocForm.maxPerHousehold || 0);
                    const val = Math.min(minH > 0 ? Math.max(minH, qpp * sz) : qpp * sz, maxH || Infinity);
                    return `${sz}${sz === 5 ? '+' : ''} ${isAm ? 'ሰው' : 'mem'}: ${val}`;
                  }).join(' • ')}
                </div>
              </div>

              <div className="form-group">
                <label>{isAm ? 'ማስታወሻ (አማራጭ)' : 'Note (Optional)'}</label>
                <input className="form-control" value={allocForm.note} onChange={e => setAllocForm({ ...allocForm, note: e.target.value })} placeholder={isAm ? 'ወርሃዊ መመሪያ...' : 'Monthly allocation directive...'} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAllocModal(false)}>{isAm ? 'ሰርዝ' : 'Cancel'}</button>
                <button type="submit" className="btn btn-primary">{isAm ? 'ድልድል አትም' : 'Publish Allocations'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Allocation Details */}
      {allocDetailItem && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>{isAm ? 'የድልድል ዝርዝር' : 'Allocation Details'}</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => setAllocDetailItem(null)}><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.88rem' }}>
              <div><strong>{isAm ? 'ወረዳ' : 'Woreda'}:</strong> {allocDetailItem.toLocationId?.name || '—'}</div>
              <div>
                <strong>{isAm ? 'እቃ' : 'Item'}:</strong>{' '}
                {isAm ? (allocDetailItem.goodsId?.nameAm || allocDetailItem.goodsId?.name) : allocDetailItem.goodsId?.name} ({allocDetailItem.allocatedQuantity} {allocDetailItem.goodsId?.unit})
              </div>
              <div><strong>{isAm ? 'ወር / ጊዜ' : 'Period'}:</strong> <code>{allocDetailItem.periodKey}</code></div>
              <div><strong>{isAm ? 'ዋጋ' : 'Price'}:</strong> {allocDetailItem.unitPrice} ETB</div>
              <div>
                <strong>{isAm ? 'ኮታ' : 'Quota'}:</strong> {allocDetailItem.quotaPerPerson}/{isAm ? 'ሰው' : 'person'} ({isAm ? 'ዝቅተኛ' : 'min'} {allocDetailItem.minPerHousehold || 0}, {isAm ? 'ከፍተኛ' : 'max'} {allocDetailItem.maxPerHousehold})
              </div>
              <div>
                <strong>{isAm ? 'አከፋፋይ' : 'Distributer'}:</strong> {allocDetailItem.assignedDistributerId?.fullName || '—'}
              </div>
              <div>
                <strong>{isAm ? 'ደብዳቤ' : 'Collection Letter'}:</strong>{' '}
                {allocDetailItem.letterNo ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginLeft: '0.35rem' }}
                    onClick={() => {
                      const target = allocDetailItem;
                      setAllocDetailItem(null);
                      setSelectedLetter(target);
                    }}
                  >
                    <FileText size={13} /> {allocDetailItem.letterNo}
                  </button>
                ) : (
                  <span style={{ color: 'var(--text-muted)' }}>{isAm ? 'ደብዳቤ በመጠባበቅ ላይ' : 'Waiting for letter'}</span>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setAllocDetailItem(null)}>{isAm ? 'ዝጋ' : 'Close'}</button>
            </div>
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

      {overrideModal.open && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3>Woreda Quota Override — {overrideModal.goodsName}</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOverrideModal(prev => ({ ...prev, open: false }))}>
                <X size={16} />
              </button>
            </div>
            {overrideModal.error && <div className="alert-banner alert-danger" style={{ marginBottom: '0.75rem' }}>{overrideModal.error}</div>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setOverrideModal(prev => ({ ...prev, submitting: true, error: '' }));
                try {
                  const res = await api.put(`/quota-rules/${overrideModal.goodsId}/woreda-override`, {
                    woredaId: overrideModal.woredaId,
                    reason: overrideModal.reason,
                    familyTiers: [
                      { minMembers: 1, maxMembers: 2, quantity: Number(overrideModal.q1_2) },
                      { minMembers: 3, maxMembers: 5, quantity: Number(overrideModal.q3_5) },
                      { minMembers: 6, maxMembers: null, quantity: Number(overrideModal.q6_plus) }
                    ],
                    shortageTiers: [
                      { minMembers: 1, maxMembers: 2, quantity: Number(overrideModal.s1_2) },
                      { minMembers: 3, maxMembers: 5, quantity: Number(overrideModal.s3_5) },
                      { minMembers: 6, maxMembers: null, quantity: Number(overrideModal.s6_plus) }
                    ]
                  });
                  if (res.data.success) {
                    setMsg(res.data.message);
                    setOverrideModal(prev => ({ ...prev, open: false, submitting: false }));
                    fetchData();
                  }
                } catch (err) {
                  setOverrideModal(prev => ({
                    ...prev,
                    submitting: false,
                    error: extractApiErrorMessage(err, 'Failed to save Woreda override')
                  }));
                }
              }}
            >
              <div className="form-group">
                <label>Target Woreda *</label>
                <select className="form-control" required value={overrideModal.woredaId} onChange={e => setOverrideModal(prev => ({ ...prev, woredaId: e.target.value }))}>
                  {woredas.map(w => (
                    <option key={w._id} value={w._id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Reason (Required) *</label>
                <input className="form-control" required minLength={3} value={overrideModal.reason} onChange={e => setOverrideModal(prev => ({ ...prev, reason: e.target.value }))} placeholder="Reason for custom Woreda quota..." />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <div className="form-group"><label>Normal 1–2</label><input type="number" min="0" step="0.5" className="form-control" value={overrideModal.q1_2} onChange={e => setOverrideModal(prev => ({ ...prev, q1_2: e.target.value }))} /></div>
                <div className="form-group"><label>Normal 3–5</label><input type="number" min="0" step="0.5" className="form-control" value={overrideModal.q3_5} onChange={e => setOverrideModal(prev => ({ ...prev, q3_5: e.target.value }))} /></div>
                <div className="form-group"><label>Normal 6+</label><input type="number" min="0" step="0.5" className="form-control" value={overrideModal.q6_plus} onChange={e => setOverrideModal(prev => ({ ...prev, q6_plus: e.target.value }))} /></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem', marginBottom: '1rem' }}>
                <div className="form-group"><label>Shortage 1–2</label><input type="number" min="0" step="0.5" className="form-control" value={overrideModal.s1_2} onChange={e => setOverrideModal(prev => ({ ...prev, s1_2: e.target.value }))} /></div>
                <div className="form-group"><label>Shortage 3–5</label><input type="number" min="0" step="0.5" className="form-control" value={overrideModal.s3_5} onChange={e => setOverrideModal(prev => ({ ...prev, s3_5: e.target.value }))} /></div>
                <div className="form-group"><label>Shortage 6+</label><input type="number" min="0" step="0.5" className="form-control" value={overrideModal.s6_plus} onChange={e => setOverrideModal(prev => ({ ...prev, s6_plus: e.target.value }))} /></div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setOverrideModal(prev => ({ ...prev, open: false }))}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={overrideModal.submitting}>Save Override</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
