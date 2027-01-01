import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { extractApiErrorMessage, sanitizeDigitsOnly } from '../utils/formValidators';
import { validatePassword } from '../utils/passwordValidator';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { PasswordInput } from '../components/PasswordInput';
import {
  Building2,
  MapPin,
  UserPlus,
  ShieldCheck,
  ArrowRightLeft,
  CheckCircle,
  AlertTriangle,
  FileText,
  Package,
  X,
  Trash2,
  Key
} from 'lucide-react';
import { CollectionLetterModal } from '../components/CollectionLetterModal';
import { ResetPasswordModal } from '../components/ResetPasswordModal';

export const WoredaOfficerPage = () => {
  const { user, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const currentUserId = (user?._id || user?.id)?.toString() || '';
  const woredaId = user?.location?._id || user?.locationId?._id || user?.locationId || '';

  const [activeTab, setActiveTab] = useState('verify'); // 'verify' | 'allocations' | 'kebeles' | 'staff'
  const [pendingHouseholds, setPendingHouseholds] = useState([]);
  const [pendingTransfers, setPendingTransfers] = useState([]);
  const [kebeles, setKebeles] = useState([]);
  const [users, setUsers] = useState([]);
  const [goods, setGoods] = useState([]);
  const [quotaRules, setQuotaRules] = useState([]);
  const [woredaInventory, setWoredaInventory] = useState([]);
  const [allocationsData, setAllocationsData] = useState({ currentPeriodKey: '', incoming: [], outgoing: [], outgoingSummaryByGoods: [] });
  const [pendingOrders, setPendingOrders] = useState([]);
  const [approvedPickupOrders, setApprovedPickupOrders] = useState([]);
  const [selectedLetter, setSelectedLetter] = useState(null);
  const [issueLetterModal, setIssueLetterModal] = useState({ open: false, allocation: null, assignedDistributerId: '', letterNote: '', error: '' });
  const [showKebeleAllocModal, setShowKebeleAllocModal] = useState(false);
  const [kebeleAllocForm, setKebeleAllocForm] = useState({ goodsId: '', unitPrice: '', quotaPerPerson: '', minPerHousehold: '0', maxPerHousehold: '', note: '', quantities: {} });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [modalError, setModalError] = useState('');

  const [showKebeleModal, setShowKebeleModal] = useState(false);
  const [selectedExistingKebeleId, setSelectedExistingKebeleId] = useState('');
  const [showAddKebeleOnlyModal, setShowAddKebeleOnlyModal] = useState(false);
  const [kebeleOnlyForm, setKebeleOnlyForm] = useState({ name: '', nameAm: '', code: '' });
  const [kebeleOnlyError, setKebeleOnlyError] = useState('');
  const [kebeleForm, setKebeleForm] = useState({
    name: '',
    nameAm: '',
    code: '',
    officerFullName: '',
    officerUsername: '',
    officerPassword: '',
    officerPhone: '',
    officerEmail: ''
  });

  const [showDistModal, setShowDistModal] = useState(false);
  const [distForm, setDistForm] = useState({ role: 'distributer', locationId: '', fullName: '', username: '', email: '', password: '', phone: '' });
  const [resetTargetUser, setResetTargetUser] = useState(null);
  const [returnModal, setReturnModal] = useState({ open: false, beneficiaryId: null, reason: '', error: '' });
  const [verifyKebeleFilter, setVerifyKebeleFilter] = useState('');
  const [selectedVerifyIds, setSelectedVerifyIds] = useState([]);
  const [bulkVerifying, setBulkVerifying] = useState(false);
  const [staffRoleFilter, setStaffRoleFilter] = useState('all'); // 'all' | 'kebele_officer' | 'woreda_distributer' | 'kebele_distributer'
  const [staffKebeleFilter, setStaffKebeleFilter] = useState('');
  const [staffSearch, setStaffSearch] = useState('');
  const [kebeleNeedSummary, setKebeleNeedSummary] = useState(null);
  const [selectedNeedGoodsId, setSelectedNeedGoodsId] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      const [hhRes, allHhRes, kebRes, uRes, ordRes, apprRes, gRes, qRes, invRes, allocRes] = await Promise.all([
        api.get('/beneficiaries?status=registered'),
        api.get('/beneficiaries').catch(() => ({ data: { success: false } })),
        api.get(`/locations?type=kebele${woredaId ? `&parentId=${woredaId}` : ''}`),
        api.get('/users'),
        api.get('/supply-orders?status=pending'),
        api.get('/supply-orders?status=approved'),
        api.get('/goods'),
        api.get('/quota-rules'),
        api.get('/inventory?status=available'),
        api.get('/allocations').catch(() => ({ data: { success: false } }))
      ]);

      if (hhRes.data.success) {
        const list = hhRes.data.data || [];
        setPendingHouseholds(list);
        const validIds = new Set(list.map(h => h._id));
        setSelectedVerifyIds(prev => prev.filter(id => validIds.has(id)));
      }
      if (allHhRes.data.success) {
        const allList = allHhRes.data.data || [];
        setPendingTransfers(
          allList.filter(b => Array.isArray(b.transferHistory) && b.transferHistory.some(t => t.status === 'pending'))
        );
      }
      if (kebRes.data.success) setKebeles(kebRes.data.data || []);
      if (uRes.data.success) setUsers(uRes.data.data || []);
      if (ordRes.data.success) setPendingOrders(ordRes.data.data || []);
      if (apprRes.data.success) {
        const mine = (apprRes.data.data || []).filter(
          o => (o.fromLocationId?._id || o.fromLocationId)?.toString() === woredaId?.toString()
        );
        setApprovedPickupOrders(mine);
      }
      if (gRes.data.success) setGoods(gRes.data.data || []);
      if (qRes.data.success) setQuotaRules(qRes.data.data || []);
      if (invRes.data.success) {
        setWoredaInventory(
          (invRes.data.data || []).filter(
            b => (b.locationId?._id || b.locationId)?.toString() === woredaId?.toString() && b.quantity > 0
          )
        );
      }
      if (allocRes.data.success) {
        setAllocationsData(allocRes.data.data || { currentPeriodKey: '', incoming: [], outgoing: [], outgoingSummaryByGoods: [] });
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to load Woreda workstation'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleVerifyHousehold = async (id) => {
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.post(`/beneficiaries/${id}/verify`);
      if (res.data.success) {
        setMsg('Household verified and eligible for Kebele distribution.');
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to verify household'));
    }
  };

  const filteredPendingHouseholds = verifyKebeleFilter
    ? pendingHouseholds.filter(b => (b.kebeleId?._id || b.kebeleId)?.toString() === verifyKebeleFilter)
    : pendingHouseholds;

  const visiblePendingIds = filteredPendingHouseholds.map(b => b._id);
  const allVisibleSelected =
    visiblePendingIds.length > 0 && visiblePendingIds.every(id => selectedVerifyIds.includes(id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visiblePendingIds);
      setSelectedVerifyIds(prev => prev.filter(id => !visibleSet.has(id)));
    } else {
      setSelectedVerifyIds(prev => [...new Set([...prev, ...visiblePendingIds])]);
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedVerifyIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleBulkVerify = async () => {
    if (selectedVerifyIds.length === 0) return;
    try {
      setBulkVerifying(true);
      setMsg('');
      setErrorMsg('');
      const res = await api.post('/beneficiaries/bulk-verify', {
        beneficiaryIds: selectedVerifyIds
      });
      if (res.data.success) {
        setMsg(res.data.message || `Verified ${res.data.data?.verifiedCount || selectedVerifyIds.length} household(s).`);
        setSelectedVerifyIds([]);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to bulk verify households'));
    } finally {
      setBulkVerifying(false);
    }
  };

  const handleReturnHousehold = (id) => {
    setReturnModal({ open: true, beneficiaryId: id, reason: '', error: '' });
  };

  const handleApproveTransfer = async (beneficiaryId) => {
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.post(`/beneficiaries/${beneficiaryId}/transfer-approve`);
      if (res.data.success) {
        setMsg(
          res.data.message ||
            (isAm ? 'የአባወራ ዝውውር ጸድቋል።' : 'Household transfer approved.')
        );
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, isAm ? 'ዝውውሩን ማጽደቅ አልተቻለም' : 'Failed to approve transfer'));
    }
  };

  const handleSubmitReturnHousehold = async (e) => {
    e.preventDefault();
    const trimmed = returnModal.reason.trim();
    if (trimmed.length < 3) {
      setReturnModal(prev => ({ ...prev, error: 'Return reason must be at least 3 characters.' }));
      return;
    }
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.post(`/beneficiaries/${returnModal.beneficiaryId}/return`, { reason: trimmed });
      if (res.data.success) {
        setMsg('Household returned to Kebele Officer.');
        setReturnModal({ open: false, beneficiaryId: null, reason: '', error: '' });
        fetchData();
      }
    } catch (err) {
      setReturnModal(prev => ({ ...prev, error: extractApiErrorMessage(err, 'Failed to return household') }));
    }
  };

  const openKebeleModal = async () => {
    setErrorMsg('');
    setModalError('');
    setSelectedExistingKebeleId('');
    try {
      const res = await api.get(`/locations/next-code?type=kebele&parentId=${woredaId}`);
      setKebeleForm(prev => ({ ...prev, code: res.data.data?.nextCode || '' }));
    } catch {
      // ignore
    }
    setShowKebeleModal(true);
  };

  const handleSelectExistingKebele = async (id) => {
    setSelectedExistingKebeleId(id);
    if (!id) {
      let nextCode = '';
      try {
        const res = await api.get(`/locations/next-code?type=kebele&parentId=${woredaId}`);
        nextCode = res.data.data?.nextCode || '';
      } catch {
        // ignore
      }
      setKebeleForm(prev => ({ ...prev, name: '', nameAm: '', code: nextCode }));
      return;
    }
    const found = kebeles.find(k => k._id === id);
    if (found) {
      setKebeleForm(prev => ({
        ...prev,
        name: found.name || '',
        nameAm: found.nameAm || '',
        code: found.code || ''
      }));
    }
  };

  const openAddKebeleOnlyModal = async () => {
    setErrorMsg('');
    setKebeleOnlyError('');
    let nextCode = '';
    try {
      const res = await api.get(`/locations/next-code?type=kebele&parentId=${woredaId}`);
      nextCode = res.data.data?.nextCode || '';
    } catch {
      // ignore
    }
    setKebeleOnlyForm({ name: '', nameAm: '', code: nextCode });
    setShowAddKebeleOnlyModal(true);
  };

  const handleCreateKebeleOnly = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setKebeleOnlyError('');
    try {
      const res = await api.post('/locations', {
        name: kebeleOnlyForm.name.trim(),
        nameAm: kebeleOnlyForm.nameAm.trim() || undefined,
        code: kebeleOnlyForm.code.trim(),
        type: 'kebele',
        parentId: woredaId || undefined
      });
      if (res.data.success) {
        const created = res.data.data;
        setMsg(`Kebele '${created.name}' (${created.code}) added. You can now select it as Target Kebele when adding a Kebele Officer.`);
        setShowAddKebeleOnlyModal(false);
        setKebeleOnlyForm({ name: '', nameAm: '', code: '' });
        await fetchData();
        setDistForm(prev => ({ ...prev, locationId: created._id }));
      }
    } catch (err) {
      setKebeleOnlyError(extractApiErrorMessage(err, 'Failed to add Kebele'));
    }
  };

  const handleCreateKebele = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    setModalError('');
    const cleanUsername = kebeleForm.officerUsername.trim().toLowerCase();
    const pwCheck = validatePassword(kebeleForm.officerPassword, cleanUsername);
    if (!pwCheck.isValid) {
      setModalError(pwCheck.message);
      return;
    }

    try {
      if (selectedExistingKebeleId) {
        const officerRes = await api.post('/users', {
          fullName: kebeleForm.officerFullName.trim(),
          username: cleanUsername,
          password: kebeleForm.officerPassword,
          phone: kebeleForm.officerPhone.trim() || undefined,
          email: kebeleForm.officerEmail.trim() || undefined,
          role: 'kebele_officer',
          locationId: selectedExistingKebeleId,
          mustChangePassword: false
        });
        if (officerRes.data.success) {
          setMsg(`Kebele Officer '${cleanUsername}' assigned to '${kebeleForm.name || 'selected Kebele'}'.`);
          setShowKebeleModal(false);
          setSelectedExistingKebeleId('');
          setKebeleForm({ name: '', nameAm: '', code: '', officerFullName: '', officerUsername: '', officerPassword: '', officerPhone: '', officerEmail: '' });
          fetchData();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      const res = await api.post('/locations/kebele-with-officer', {
        name: kebeleForm.name.trim(),
        nameAm: kebeleForm.nameAm.trim(),
        code: kebeleForm.code.trim(),
        woredaId: woredaId || undefined,
        officer: {
          fullName: kebeleForm.officerFullName.trim(),
          username: cleanUsername,
          password: kebeleForm.officerPassword,
          phone: kebeleForm.officerPhone.trim() || undefined,
          email: kebeleForm.officerEmail.trim() || undefined
        }
      });
      if (res.data.success) {
        setMsg(res.data.message || `Kebele '${kebeleForm.name}' and Officer '${cleanUsername}' created successfully.`);
        setShowKebeleModal(false);
        setKebeleForm({ name: '', nameAm: '', code: '', officerFullName: '', officerUsername: '', officerPassword: '', officerPhone: '', officerEmail: '' });
        fetchData();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to create Kebele and Officer'));
    }
  };

  const handleCreateWoredaDistributer = async (e) => {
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

    const needsKebele = distForm.role === 'kebele_officer';
    if (needsKebele && !distForm.locationId) {
      setModalError('Please select a target Kebele.');
      return;
    }

    try {
      const apiRole = distForm.role || 'distributer';
      const payload = {
        fullName: distForm.fullName.trim(),
        username: cleanUsername,
        password: distForm.password,
        phone: distForm.phone.trim() || undefined,
        email: distForm.email.trim() || undefined,
        role: apiRole,
        mustChangePassword: false
      };
      if (needsKebele) {
        payload.locationId = distForm.locationId;
      }

      const res = await api.post('/users', payload);
      if (res.data.success) {
        const roleLabel =
          distForm.role === 'kebele_officer'
            ? 'Kebele Officer'
            : 'Woreda Distributer';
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

  const woredaDistributers = users.filter(
    u =>
      ['distributer', 'STOREKEEPER', 'store_manager'].includes(u.role) &&
      u.status === 'active' &&
      (u.locationId?._id || u.locationId)?.toString() === woredaId?.toString()
  );

  const myAddedStaff = users.filter(u => {
    const uid = (u._id || u.id)?.toString() || '';
    const creatorId = (u.createdBy?._id || u.createdBy)?.toString() || '';
    return uid !== currentUserId && creatorId === currentUserId;
  });

  const kebeleIdSet = new Set(kebeles.map(k => k._id?.toString()));
  const getStaffCategory = (u) => {
    const roleLower = (u.role || '').toLowerCase();
    if (roleLower === 'kebele_officer') return 'kebele_officer';
    if (['distributer', 'storekeeper', 'store_manager'].includes(roleLower)) {
      const targetLocId = (u.locationId?._id || u.locationId)?.toString() || '';
      if (u.locationId?.type === 'kebele' || kebeleIdSet.has(targetLocId)) {
        return 'kebele_distributer';
      }
      return 'woreda_distributer';
    }
    return 'other';
  };

  const visibleWoredaStaff = users.filter(u => {
    const uid = (u._id || u.id)?.toString() || '';
    if (uid === currentUserId) return false;
    const cat = getStaffCategory(u);
    return ['kebele_officer', 'woreda_distributer', 'kebele_distributer'].includes(cat);
  });

  const staffCounts = {
    all: visibleWoredaStaff.length,
    kebele_officer: visibleWoredaStaff.filter(u => getStaffCategory(u) === 'kebele_officer').length,
    woreda_distributer: visibleWoredaStaff.filter(u => getStaffCategory(u) === 'woreda_distributer').length,
    kebele_distributer: visibleWoredaStaff.filter(u => getStaffCategory(u) === 'kebele_distributer').length
  };

  const filteredWoredaStaff = visibleWoredaStaff.filter(u => {
    const cat = getStaffCategory(u);
    if (staffRoleFilter !== 'all' && cat !== staffRoleFilter) return false;
    const targetLocId = (u.locationId?._id || u.locationId)?.toString() || '';
    if (staffKebeleFilter && targetLocId !== staffKebeleFilter) return false;
    if (staffSearch.trim()) {
      const q = staffSearch.trim().toLowerCase();
      const nameMatch = (u.fullName || '').toLowerCase().includes(q);
      const userMatch = (u.username || '').toLowerCase().includes(q);
      const gotMatch = Array.isArray(u.assignedGots) && u.assignedGots.some(g => g.toLowerCase().includes(q));
      const locMatch = (u.locationId?.name || '').toLowerCase().includes(q);
      if (!nameMatch && !userMatch && !gotMatch && !locMatch) return false;
    }
    return true;
  });

  const formatStaffRoleLabel = (u) => {
    const cat = getStaffCategory(u);
    if (cat === 'kebele_officer') return isAm ? 'የቀበሌ ኃላፊ' : 'Kebele Officer';
    if (cat === 'woreda_distributer') return isAm ? 'የወረዳ አከፋፋይ' : 'Woreda Distributer';
    if (cat === 'kebele_distributer') return isAm ? 'የቀበሌ አከፋፋይ' : 'Kebele Distributer';
    return u.role;
  };

  const getWoredaStockForGood = (gid) => {
    const now = new Date();
    return woredaInventory
      .filter(b => (b.goodsId?._id || b.goodsId)?.toString() === gid?.toString() && new Date(b.expiryDate) > now)
      .reduce((sum, b) => sum + (b.quantity || 0), 0);
  };

  const openIssueLetterModal = (alloc) => {
    setIssueLetterModal({
      open: true,
      allocation: alloc,
      assignedDistributerId: woredaDistributers[0]?._id || '',
      letterNote: '',
      error: ''
    });
  };

  const handleIssueLetter = async (e) => {
    e.preventDefault();
    if (!issueLetterModal.allocation || !issueLetterModal.assignedDistributerId) {
      setIssueLetterModal(prev => ({ ...prev, error: 'Please select a registered Woreda Distributer.' }));
      return;
    }
    try {
      setMsg('');
      const res = await api.post(`/allocations/${issueLetterModal.allocation._id}/issue-letter`, {
        assignedDistributerId: issueLetterModal.assignedDistributerId,
        letterNote: issueLetterModal.letterNote.trim()
      });
      if (res.data.success) {
        setMsg(res.data.message);
        setIssueLetterModal({ open: false, allocation: null, assignedDistributerId: '', letterNote: '', error: '' });
        setSelectedLetter(res.data.data);
        fetchData();
      }
    } catch (err) {
      setIssueLetterModal(prev => ({ ...prev, error: extractApiErrorMessage(err, 'Failed to issue collection letter') }));
    }
  };

  const getZoneRuleForGood = (gid) => {
    const g = goods.find(item => item._id === gid);
    const rule = quotaRules.find(r => (r.goodsId?._id || r.goodsId) === gid);
    return {
      unitPrice: String(g?.priceCeiling ?? 0),
      quotaPerPerson: String(rule?.quantityPerPerson ?? g?.defaultQuotaPerPerson ?? 2),
      minPerHousehold: String(rule?.minPerHousehold ?? g?.defaultMinPerHousehold ?? 0),
      maxPerHousehold: String(rule?.maxPerHousehold ?? g?.defaultMaxPerHousehold ?? 10)
    };
  };

  const loadKebeleNeedSummary = async (gid) => {
    setSelectedNeedGoodsId(gid);
    if (!gid) {
      setKebeleNeedSummary(null);
      return null;
    }
    try {
      const res = await api.get(`/allocations/need-summary?goodsId=${gid}`);
      if (res.data.success) {
        setKebeleNeedSummary(res.data.data);
        return res.data.data;
      }
    } catch {
      setKebeleNeedSummary(null);
    }
    return null;
  };

  const openKebeleAllocModal = async () => {
    setModalError('');
    const gid = selectedNeedGoodsId || goods[0]?._id || '';
    const zoneRule = getZoneRuleForGood(gid);
    const summaryForGood = kebeleNeedSummary?.goods?._id === gid ? kebeleNeedSummary : await loadKebeleNeedSummary(gid);
    const initQ = {};
    kebeles.forEach(k => {
      const existing = (allocationsData.outgoing || []).find(
        a =>
          a.periodKey === allocationsData.currentPeriodKey &&
          (a.toLocationId?._id || a.toLocationId) === k._id &&
          (a.goodsId?._id || a.goodsId) === gid
      );
      const needRow = (summaryForGood?.rows || []).find(r => r.locationId?.toString() === k._id?.toString());
      initQ[k._id] = existing
        ? String(existing.allocatedQuantity)
        : (needRow && needRow.need > 0 ? String(needRow.need) : '');
    });
    setKebeleAllocForm({
      goodsId: gid,
      ...zoneRule,
      note: '',
      quantities: initQ
    });
    setShowKebeleAllocModal(true);
  };

  const handlePublishKebeleAllocations = async (e) => {
    e.preventDefault();
    setMsg('');
    setModalError('');
    const entries = Object.entries(kebeleAllocForm.quantities)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([toLocationId, qty]) => ({ toLocationId, allocatedQuantity: Number(qty) }));
    if (!kebeleAllocForm.goodsId || entries.length === 0) {
      setModalError('Select a commodity and enter a positive quantity for at least one Kebele.');
      return;
    }
    try {
      const res = await api.post('/allocations/publish', {
        goodsId: kebeleAllocForm.goodsId,
        note: kebeleAllocForm.note.trim(),
        allocations: entries
      });
      if (res.data.success) {
        setMsg(res.data.message);
        setShowKebeleAllocModal(false);
        fetchData();
      }
    } catch (err) {
      setModalError(extractApiErrorMessage(err, 'Failed to allocate to Kebeles'));
    }
  };

  const handleToggleUserStatus = async (u) => {
    const nextStatus = u.status === 'active' ? 'inactive' : 'active';
    try {
      setMsg('');
      setErrorMsg('');
      const res = await api.patch(`/users/${u._id}/status`, { status: nextStatus });
      if (res.data.success) {
        setMsg(`Account '${u.username}' set to ${nextStatus}.`);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to update account status'));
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
      setErrorMsg(extractApiErrorMessage(err, 'Failed to delete account'));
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Building2 size={22} color="#d97706" />
            {isAm ? 'የወረዳ ኃላፊ የስራ ገጽ' : 'Woreda Officer Workstation'}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? 'ከዞን ይዘዙ፣ የቀበሌ ትዕዛዞችን ያጽድቁ፣ አባወራዎችን ያረጋግጡ/ይመልሱ (BR-11) እና ቀበሌዎችንና የወረዳ አከፋፋዮችን ያስተዳድሩ።'
              : 'Order from Zone, approve Kebele orders, verify/return households (BR-11), and manage Kebeles & Woreda Distributers.'}
          </p>
        </div>

        <Link to="/requests" className="btn btn-primary btn-sm">
          <ArrowRightLeft size={15} /> {isAm ? `የአቅርቦት ትዕዛዞች (${pendingOrders.length} በመጠባበቅ ላይ)` : `Supply Orders (${pendingOrders.length} pending)`}
        </Link>
      </div>

      {msg && <div className="alert-banner alert-success" style={{ marginBottom: '1rem' }}><CheckCircle size={16} /> {msg}</div>}
      {errorMsg && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}><AlertTriangle size={16} /> {errorMsg}</div>}
      {approvedPickupOrders.length > 0 && (
        <div className="alert-banner alert-success" style={{ marginBottom: '1rem', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle size={16} />
            <span>
              <strong>{approvedPickupOrders.length}</strong> supply order(s) approved by Zone! Print the Approval Document for your Woreda Distributer to collect goods from Zone Store.
            </span>
          </div>
          <Link to="/requests?status=approved" className="btn btn-primary btn-sm">
            Print Approval Document &rarr;
          </Link>
        </div>
      )}

      {allocationsData.incoming?.some(a => a.status === 'allocated') && (
        <div className="alert-banner alert-info" style={{ marginBottom: '1rem', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', background: '#eff6ff', borderColor: '#bfdbfe', color: '#1e40af' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={16} />
            <span>
              <strong>{allocationsData.incoming.filter(a => a.status === 'allocated').length}</strong> monthly Zone allocation(s) ready! Issue a Collection Letter to your Woreda Distributer so they can collect from the Zone Distributer.
            </span>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('allocations')}>
            Issue Collection Letter &rarr;
          </button>
        </div>
      )}

      <div className="tabs" style={{ marginBottom: '1rem' }}>
        <button className={`tab-btn ${activeTab === 'verify' ? 'active' : ''}`} onClick={() => setActiveTab('verify')}>
          <ShieldCheck size={15} /> {isAm ? `አባወራዎችን ያረጋግጡ (${pendingHouseholds.length})` : `Verify Households (${pendingHouseholds.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'allocations' ? 'active' : ''}`} onClick={() => setActiveTab('allocations')}>
          <FileText size={15} /> {isAm ? `ወርሃዊ ድልድልና ደብዳቤዎች (${allocationsData.incoming?.length || 0})` : `Monthly Allocations & Letters (${allocationsData.incoming?.length || 0})`}
        </button>
        <button className={`tab-btn ${activeTab === 'kebeles' ? 'active' : ''}`} onClick={() => setActiveTab('kebeles')}>
          <MapPin size={15} /> {isAm ? `ቀበሌዎች (${kebeles.length})` : `Kebeles (${kebeles.length})`}
        </button>
        <button className={`tab-btn ${activeTab === 'staff' ? 'active' : ''}`} onClick={() => setActiveTab('staff')}>
          <UserPlus size={15} /> {isAm ? `የወረዳና ቀበሌ ሰራተኞች (${visibleWoredaStaff.length})` : `Woreda & Kebele Staff (${visibleWoredaStaff.length})`}
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>{isAm ? 'የወረዳ የስራ ገጽ በመጫን ላይ...' : 'Loading Woreda workstation...'}</div>
      ) : activeTab === 'allocations' ? (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <div className="card">
            <h3 style={{ marginBottom: '0.5rem' }}>1. Monthly Goods Allocated to Your Woreda by Zone Officer</h3>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
              Issue a one-time official Collection Letter to a valid Woreda Distributer to collect your monthly allocation from the Zone Distributer.
            </p>
            <table>
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Commodity</th>
                  <th>Allocated Qty</th>
                  <th>Price / Family Quota</th>
                  <th>Authorized Distributer</th>
                  <th>Status</th>
                  <th>Collection Letter</th>
                </tr>
              </thead>
              <tbody>
                {(allocationsData.incoming || []).length === 0 ? (
                  <tr><td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No monthly Zone allocations published for your Woreda yet.</td></tr>
                ) : (
                  (allocationsData.incoming || []).map(a => (
                    <tr key={a._id}>
                      <td><code>{a.periodKey}</code></td>
                      <td><strong>{a.goodsId?.name}</strong></td>
                      <td><strong>{a.allocatedQuantity}</strong> {a.goodsId?.unit}</td>
                      <td style={{ fontSize: '0.8rem' }}>{a.unitPrice} ETB • {a.quotaPerPerson}/person (max {a.maxPerHousehold})</td>
                      <td>{a.assignedDistributerId?.fullName || '—'}</td>
                      <td><span className="badge badge-info">{a.status.replace(/_/g, ' ')}</span></td>
                      <td>
                        {a.status === 'allocated' ? (
                          <div>
                            {a.collectionRejectionReason && (
                              <div style={{ fontSize: '0.75rem', color: 'var(--danger)', marginBottom: '0.3rem', fontWeight: 600 }}>
                                {isAm ? 'የተመለሰ ምክንያት፡' : 'Rejected:'} {a.collectionRejectionReason}
                              </div>
                            )}
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => openIssueLetterModal(a)}>
                              <FileText size={13} /> {isAm ? 'አዲስ ደብዳቤ ስጥ' : 'Issue Letter'}
                            </button>
                          </div>
                        ) : (
                          <button type="button" className="btn btn-success btn-sm" onClick={() => setSelectedLetter(a)}>
                            <FileText size={13} /> Print {a.letterNo}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3>2. Allocate Woreda Stock to Kebeles</h3>
                <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', margin: 0 }}>
                  Kebele Officers will see their monthly allocation and issue Collection Letters to Kebele Distributers.
                </p>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={openKebeleAllocModal}>
                <Package size={14} /> Allocate to Kebeles
              </button>
            </div>

            <div style={{ marginBottom: '1rem', padding: '0.85rem', background: '#f8fafc', border: '1px solid var(--border)', borderRadius: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
                <div>
                  <strong style={{ fontSize: '0.9rem' }}>Kebele Household Need (Zone Quota — Read Only)</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Verified households per Kebele; pre-fills Kebele allocation from Woreda stock
                  </div>
                </div>
                <select
                  className="form-control"
                  style={{ width: 'auto', minWidth: '170px' }}
                  value={selectedNeedGoodsId}
                  onChange={e => loadKebeleNeedSummary(e.target.value)}
                >
                  <option value="">Select Commodity...</option>
                  {goods.map(g => (
                    <option key={g._id} value={g._id}>{g.name} ({g.unit})</option>
                  ))}
                </select>
              </div>
              {kebeleNeedSummary && (
                <table>
                  <thead>
                    <tr>
                      <th>Kebele</th>
                      <th>1–2</th>
                      <th>3–5</th>
                      <th>6+</th>
                      <th>Total Households</th>
                      <th>Need</th>
                      <th>Woreda Stock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(kebeleNeedSummary.rows || []).map(r => (
                      <tr key={r.locationId}>
                        <td><strong>{r.name}</strong></td>
                        <td>{r.group1_2}</td>
                        <td>{r.group3_5}</td>
                        <td>{r.group6_plus}</td>
                        <td><strong>{r.totalHouseholds}</strong></td>
                        <td><strong>{r.need} {kebeleNeedSummary.goods?.unit}</strong></td>
                        <td>{kebeleNeedSummary.availableStock} {kebeleNeedSummary.goods?.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <table>
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Kebele</th>
                  <th>Commodity</th>
                  <th>Allocated</th>
                  <th>Letter No</th>
                  <th>Kebele Distributer</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(allocationsData.outgoing || []).length === 0 ? (
                  <tr><td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No Kebele allocations published yet.</td></tr>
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
                        ) : 'Pending'}
                      </td>
                      <td>{a.assignedDistributerId?.fullName || '—'}</td>
                      <td><span className="badge badge-info">{a.status.replace(/_/g, ' ')}</span></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'verify' ? (
        <>
          {pendingTransfers.length > 0 && (
            <div className="card" style={{ marginBottom: '1rem', borderLeft: '4px solid #0284c7' }}>
              <h3 style={{ marginBottom: '0.65rem', fontSize: '1rem' }}>
                {isAm
                  ? `በመጠባበቅ ላይ ያሉ የአባወራ ዝውውር ጥያቄዎች (${pendingTransfers.length})`
                  : `Pending Household Transfers (${pendingTransfers.length})`}
              </h3>
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>{isAm ? 'አባወራ' : 'Household Head'}</th>
                      <th>{isAm ? 'አሁን ያለበት ቀበሌ' : 'From Kebele'}</th>
                      <th>{isAm ? 'ወደ አዲሱ ቀበሌ' : 'To Kebele'}</th>
                      <th>{isAm ? 'ምክንያት' : 'Reason'}</th>
                      <th>{isAm ? 'ድርጊት' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingTransfers.map(b => {
                      const req = (b.transferHistory || []).find(t => t.status === 'pending');
                      const fromName = req?.fromKebeleId?.name || b.kebeleId?.name || '—';
                      const toName = req?.toKebeleId?.name || '—';
                      return (
                        <tr key={b._id}>
                          <td>
                            <strong>{b.headName}</strong>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              <code>{b.rationCardId}</code>
                            </div>
                          </td>
                          <td>{fromName}</td>
                          <td><strong>{toName}</strong></td>
                          <td style={{ fontSize: '0.84rem' }}>{req?.reason || '—'}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              onClick={() => handleApproveTransfer(b._id)}
                            >
                              <CheckCircle size={14} /> {isAm ? 'አጽድቅ' : 'Approve'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <select
                className="form-control"
                style={{ width: 'auto', minWidth: '200px' }}
                value={verifyKebeleFilter}
                onChange={(e) => setVerifyKebeleFilter(e.target.value)}
              >
                <option value="">All Kebeles ({pendingHouseholds.length} pending)</option>
                {kebeles.map(k => (
                  <option key={k._id} value={k._id}>{k.name}</option>
                ))}
              </select>
              {selectedVerifyIds.length > 0 && (
                <span style={{ fontSize: '0.85rem', color: 'var(--primary)', fontWeight: 600 }}>
                  {selectedVerifyIds.length} selected
                </span>
              )}
            </div>

            <button
              type="button"
              className="btn btn-success btn-sm"
              disabled={selectedVerifyIds.length === 0 || bulkVerifying}
              onClick={handleBulkVerify}
            >
              <ShieldCheck size={15} />
              {bulkVerifying ? 'Verifying...' : `Verify Selected (${selectedVerifyIds.length})`}
            </button>
          </div>

          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>
                    <input
                      type="checkbox"
                      aria-label="Select all visible pending households"
                      checked={allVisibleSelected}
                      disabled={filteredPendingHouseholds.length === 0}
                      onChange={toggleSelectAllVisible}
                    />
                  </th>
                  <th>Ration ID</th>
                  <th>Household Head</th>
                  <th>Fayda / Kebele ID</th>
                  <th>Kebele</th>
                  <th>Family Size</th>
                  <th>Actions (W3 Step 2)</th>
                </tr>
              </thead>
              <tbody>
                {filteredPendingHouseholds.length === 0 ? (
                  <tr><td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No households awaiting Woreda verification.</td></tr>
                ) : (
                  filteredPendingHouseholds.map(b => (
                    <tr key={b._id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${b.headName}`}
                          checked={selectedVerifyIds.includes(b._id)}
                          onChange={() => toggleSelectOne(b._id)}
                        />
                      </td>
                      <td><code>{b.rationCardId}</code></td>
                      <td><strong>{b.headName}</strong></td>
                      <td><code>{b.faydaId || b.idNumber}</code></td>
                      <td>{b.kebeleId?.name}</td>
                      <td>{b.familySize}</td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <button className="btn btn-success btn-sm" onClick={() => handleVerifyHousehold(b._id)}>Verify</button>
                          <button className="btn btn-secondary btn-sm" onClick={() => handleReturnHousehold(b._id)}>Return with Reason</button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </>
      ) : activeTab === 'kebeles' ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3>Kebeles in Your Woreda</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button className="btn btn-secondary btn-sm" onClick={openAddKebeleOnlyModal}>
                <MapPin size={15} /> Add Kebele
              </button>
              <button className="btn btn-primary btn-sm" onClick={openKebeleModal}>
                <MapPin size={15} /> Add Kebele + Kebele Officer
              </button>
            </div>
          </div>
          <table>
            <thead>
              <tr><th>Code</th><th>Kebele Name</th><th>Amharic</th><th>Status</th></tr>
            </thead>
            <tbody>
              {kebeles.map(k => (
                <tr key={k._id}>
                  <td><strong>{k.code}</strong></td>
                  <td>{k.name}</td>
                  <td>{k.nameAm || '—'}</td>
                  <td><span className="badge badge-success">{k.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3>Woreda Distributers &amp; Kebele Staff</h3>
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
                onClick={openAddKebeleOnlyModal}
              >
                <MapPin size={15} /> Add Kebele
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setModalError('');
                  setDistForm({ role: 'kebele_officer', locationId: kebeles[0]?._id || '', fullName: '', username: '', password: '', phone: '' });
                  setShowDistModal(true);
                }}
              >
                <UserPlus size={15} /> Add Kebele Officer
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setModalError('');
                  setDistForm({ role: 'distributer', locationId: '', fullName: '', username: '', password: '', phone: '' });
                  setShowDistModal(true);
                }}
              >
                <UserPlus size={15} /> Add Woreda Distributer
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {[
                { key: 'all', label: isAm ? `ሁሉም (${staffCounts.all})` : `All (${staffCounts.all})` },
                { key: 'kebele_officer', label: isAm ? `የቀበሌ ኃላፊዎች (${staffCounts.kebele_officer})` : `Kebele Officers (${staffCounts.kebele_officer})` },
                { key: 'woreda_distributer', label: isAm ? `የወረዳ አከፋፋዮች (${staffCounts.woreda_distributer})` : `Woreda Distributers (${staffCounts.woreda_distributer})` },
                { key: 'kebele_distributer', label: isAm ? `የቀበሌ አከፋፋዮች (${staffCounts.kebele_distributer})` : `Kebele Distributers (${staffCounts.kebele_distributer})` }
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
                value={staffKebeleFilter}
                onChange={e => setStaffKebeleFilter(e.target.value)}
              >
                <option value="">{isAm ? 'ሁሉም ቀበሌዎች' : 'All Kebeles'}</option>
                {kebeles.map(k => (
                  <option key={k._id} value={k._id}>
                    {isAm ? (k.nameAm || k.name) : k.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                className="form-control"
                style={{ width: 'auto', minWidth: '210px' }}
                placeholder={isAm ? 'በስም፣ በተጠቃሚ ስም ወይም በጎጥ ይፈልጉ...' : 'Search name, username, or Got...'}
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
                <th>
                  {staffRoleFilter === 'kebele_officer' || staffRoleFilter === 'kebele_distributer'
                    ? (isAm ? 'ቀበሌ' : 'Kebele')
                    : (isAm ? 'ቀበሌ / ቢሮ' : 'Kebele / Office')}
                </th>
                <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
                {staffRoleFilter !== 'kebele_distributer' && (
                  <th>{isAm ? 'ተግባር' : 'Action'}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {filteredWoredaStaff.length === 0 ? (
                <tr>
                  <td colSpan={staffRoleFilter !== 'kebele_distributer' ? 6 : 5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {isAm ? 'ምንም ሰራተኛ አልተገኘም።' : 'No staff accounts match the current filter.'}
                  </td>
                </tr>
              ) : (
              filteredWoredaStaff.map(u => {
                const cat = getStaffCategory(u);
                const gotsList = Array.isArray(u.assignedGots) ? u.assignedGots.filter(Boolean) : [];
                return (
                <tr key={u._id}>
                  <td><strong>{u.fullName}</strong></td>
                  <td><code>{u.username}</code></td>
                  <td><span className="badge badge-info">{formatStaffRoleLabel(u)}</span></td>
                  <td>
                    {(() => {
                      const targetLocId = (u.locationId?._id || u.locationId)?.toString() || '';
                      const matchedKebele = kebeles.find(k => k._id?.toString() === targetLocId);
                      const locName = isAm
                        ? (u.locationId?.nameAm || matchedKebele?.nameAm || u.locationId?.name || matchedKebele?.name || '—')
                        : (u.locationId?.name || matchedKebele?.name || '—');
                      return (
                        <>
                          <div><strong>{locName}</strong></div>
                          {cat === 'kebele_distributer' && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {gotsList.length > 0 ? gotsList.join(', ') : (isAm ? 'ሁሉም ጎጦች' : 'All Gots in Kebele')}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </td>
                  <td>
                    <span className={`badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}`}>
                      {isAm ? (u.status === 'active' ? 'ንቁ' : 'ቦዘኔ') : u.status}
                    </span>
                  </td>
                  {staffRoleFilter !== 'kebele_distributer' && (
                  <td>
                    {cat === 'kebele_distributer' ? (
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
                );
              })
              )}
            </tbody>
          </table>
        </div>
      )}

      {returnModal.open && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>Return Household to Kebele Officer</h3>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setReturnModal({ open: false, beneficiaryId: null, reason: '', error: '' })}
              >
                <X size={16} />
              </button>
            </div>
            {returnModal.error && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{returnModal.error}</span>
              </div>
            )}
            <form onSubmit={handleSubmitReturnHousehold}>
              <div className="form-group">
                <label>Mandatory Return Reason</label>
                <textarea
                  className="form-control"
                  rows={3}
                  required
                  value={returnModal.reason}
                  onChange={e => setReturnModal(prev => ({ ...prev, reason: e.target.value }))}
                  placeholder="Specify what the Kebele Officer needs to correct..."
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReturnModal({ open: false, beneficiaryId: null, reason: '', error: '' })}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-danger">
                  Return Household
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showKebeleModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3>Create Kebele &amp; Kebele Officer</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowKebeleModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateKebele}>
              <div className="form-group">
                <label>Choose Added Kebele (or create new)</label>
                <select
                  className="form-control"
                  value={selectedExistingKebeleId}
                  onChange={e => handleSelectExistingKebele(e.target.value)}
                >
                  <option value="">— Create New Kebele —</option>
                  {kebeles.map(k => (
                    <option key={k._id} value={k._id}>
                      {k.name} ({k.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Kebele Name</label>
                <input
                  className="form-control"
                  required
                  readOnly={Boolean(selectedExistingKebeleId)}
                  value={kebeleForm.name}
                  onChange={e => setKebeleForm({ ...kebeleForm, name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Kebele Code</label>
                <input
                  className="form-control"
                  required
                  readOnly={Boolean(selectedExistingKebeleId)}
                  value={kebeleForm.code}
                  onChange={e => setKebeleForm({ ...kebeleForm, code: e.target.value })}
                />
              </div>
              <div className="form-group"><label>Kebele Officer Name</label><input className="form-control" required value={kebeleForm.officerFullName} onChange={e => setKebeleForm({ ...kebeleForm, officerFullName: e.target.value })} /></div>
              <div className="form-group"><label>Officer Username</label><input className="form-control" required value={kebeleForm.officerUsername} onChange={e => setKebeleForm({ ...kebeleForm, officerUsername: e.target.value })} /></div>
              <div className="form-group"><label>Officer Phone (Optional)</label><input type="text" inputMode="numeric" maxLength={10} className="form-control" value={kebeleForm.officerPhone} onChange={e => setKebeleForm({ ...kebeleForm, officerPhone: sanitizeDigitsOnly(e.target.value, 10) })} placeholder="0911223344" /></div>
              <div className="form-group"><label>Officer Email (Optional)</label><input type="email" className="form-control" value={kebeleForm.officerEmail} onChange={e => setKebeleForm({ ...kebeleForm, officerEmail: e.target.value })} placeholder="officer@gmail.com" /></div>
              <div className="form-group">
                <label>Password</label>
                <PasswordInput required value={kebeleForm.officerPassword} onChange={e => setKebeleForm({ ...kebeleForm, officerPassword: e.target.value })} />
                <PasswordRequirements password={kebeleForm.officerPassword} username={kebeleForm.officerUsername} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setModalError(''); setShowKebeleModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Kebele &amp; Officer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDistModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>
                {distForm.role === 'kebele_officer'
                  ? 'Add Kebele Officer'
                  : 'Add Woreda Distributer'}
              </h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setShowDistModal(false); }}><X size={16} /></button>
            </div>
            {modalError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateWoredaDistributer}>
              {distForm.role === 'kebele_officer' && (
                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                    <label style={{ margin: 0 }}>Target Kebele</label>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={openAddKebeleOnlyModal}>
                      <MapPin size={12} /> + Add Kebele
                    </button>
                  </div>
                  <select className="form-control" required value={distForm.locationId} onChange={e => setDistForm({ ...distForm, locationId: e.target.value })}>
                    <option value="">Select Kebele...</option>
                    {kebeles.map(k => <option key={k._id} value={k._id}>{k.name} ({k.code})</option>)}
                  </select>
                  {kebeles.length === 0 && (
                    <small style={{ color: 'var(--danger)' }}>No Kebeles added yet. Click &ldquo;+ Add Kebele&rdquo; first, then select it here.</small>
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
                  {distForm.role === 'kebele_officer'
                    ? 'Create Kebele Officer'
                    : distForm.role === 'kebele_distributer'
                      ? 'Create Kebele Distributer'
                      : 'Create Woreda Distributer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAddKebeleOnlyModal && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-card" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3>Add Kebele</h3>
              <button className="btn btn-secondary btn-sm" onClick={() => { setKebeleOnlyError(''); setShowAddKebeleOnlyModal(false); }}><X size={16} /></button>
            </div>
            {kebeleOnlyError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{kebeleOnlyError}</span>
              </div>
            )}
            <form onSubmit={handleCreateKebeleOnly}>
              <div className="form-group">
                <label>Kebele Name (English)</label>
                <input className="form-control" required value={kebeleOnlyForm.name} onChange={e => setKebeleOnlyForm({ ...kebeleOnlyForm, name: e.target.value })} placeholder="e.g. Tebassie Kebele" />
              </div>
              <div className="form-group">
                <label>Kebele Name (Amharic, Optional)</label>
                <input className="form-control" value={kebeleOnlyForm.nameAm} onChange={e => setKebeleOnlyForm({ ...kebeleOnlyForm, nameAm: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Kebele Code</label>
                <input className="form-control" required value={kebeleOnlyForm.code} onChange={e => setKebeleOnlyForm({ ...kebeleOnlyForm, code: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setKebeleOnlyError(''); setShowAddKebeleOnlyModal(false); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Kebele</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {issueLetterModal.open && issueLetterModal.allocation && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>Issue Collection Letter</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIssueLetterModal({ open: false, allocation: null, assignedDistributerId: '', letterNote: '', error: '' })}><X size={16} /></button>
            </div>
            {issueLetterModal.error && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{issueLetterModal.error}</div>}
            <form onSubmit={handleIssueLetter}>
              <div style={{ padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', marginBottom: '0.85rem', fontSize: '0.85rem' }}>
                <div><strong>Commodity:</strong> {issueLetterModal.allocation.goodsId?.name} ({issueLetterModal.allocation.allocatedQuantity} {issueLetterModal.allocation.goodsId?.unit})</div>
                <div><strong>Period:</strong> {issueLetterModal.allocation.periodKey} • <strong>Price:</strong> {issueLetterModal.allocation.unitPrice} ETB</div>
              </div>
              <div className="form-group">
                <label>Select Valid Woreda Distributer *</label>
                <select className="form-control" required value={issueLetterModal.assignedDistributerId} onChange={e => setIssueLetterModal(prev => ({ ...prev, assignedDistributerId: e.target.value }))}>
                  <option value="">Select Woreda Distributer...</option>
                  {woredaDistributers.map(d => (
                    <option key={d._id} value={d._id}>{d.fullName} ({d.username})</option>
                  ))}
                </select>
                {woredaDistributers.length === 0 && (
                  <small style={{ color: 'var(--danger)' }}>No active Woreda Distributer registered yet. Add one in the Staff tab first.</small>
                )}
              </div>
              <div className="form-group">
                <label>Letter Note (Optional)</label>
                <input className="form-control" value={issueLetterModal.letterNote} onChange={e => setIssueLetterModal(prev => ({ ...prev, letterNote: e.target.value }))} placeholder="Authorize collection from Zone store..." />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIssueLetterModal({ open: false, allocation: null, assignedDistributerId: '', letterNote: '', error: '' })}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={woredaDistributers.length === 0}>Issue One-Time Letter</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showKebeleAllocModal && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h3>Allocate Woreda Stock to Kebeles</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowKebeleAllocModal(false)}><X size={16} /></button>
            </div>
            {modalError && <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>{modalError}</div>}
            <form onSubmit={handlePublishKebeleAllocations}>
              <div className="form-group">
                <label>Commodity (Woreda Available: {getWoredaStockForGood(kebeleAllocForm.goodsId)})</label>
                <select className="form-control" required value={kebeleAllocForm.goodsId} onChange={e => {
                  const gid = e.target.value;
                  const zoneRule = getZoneRuleForGood(gid);
                  setKebeleAllocForm(prev => ({
                    ...prev,
                    goodsId: gid,
                    ...zoneRule
                  }));
                }}>
                  <option value="">Select Commodity...</option>
                  {goods.map(g => <option key={g._id} value={g._id}>{g.name} ({g.unit}) — Avail: {getWoredaStockForGood(g._id)}</option>)}
                </select>
              </div>
              <div style={{ padding: '0.55rem 0.75rem', background: '#f1f5f9', borderRadius: '6px', marginBottom: '0.75rem', fontSize: '0.8rem', color: '#334155', border: '1px solid #cbd5e1' }}>
                <strong>Zone-Configured Rules (Read-Only):</strong>{' '}
                Price: <strong>{kebeleAllocForm.unitPrice} ETB</strong> •{' '}
                Per Person: <strong>{kebeleAllocForm.quotaPerPerson}</strong> •{' '}
                Min Household: <strong>{kebeleAllocForm.minPerHousehold}</strong> •{' '}
                Max Household: <strong>{kebeleAllocForm.maxPerHousehold}</strong>
              </div>
              <div style={{ maxHeight: '210px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.5rem', marginBottom: '0.75rem' }}>
                {kebeles.map(k => (
                  <div key={k._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.35rem 0.25rem', borderBottom: '1px solid #f1f5f9' }}>
                    <span><strong>{k.name}</strong> <code style={{ fontSize: '0.75rem' }}>{k.code}</code></span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="form-control"
                      style={{ width: '120px' }}
                      placeholder="Qty"
                      value={kebeleAllocForm.quantities[k._id] ?? ''}
                      onChange={e => setKebeleAllocForm(prev => ({ ...prev, quantities: { ...prev.quantities, [k._id]: e.target.value } }))}
                    />
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowKebeleAllocModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Publish Kebele Allocations</button>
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
