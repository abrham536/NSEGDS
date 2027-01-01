import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import api from '../api/client';
import {
  EXEMPT_REASON_OPTIONS,
  sanitizeDigitsOnly,
  validatePersonName,
  validateHouseholdPhone,
  validateFaydaOrKebeleId,
  extractApiErrorMessage
} from '../utils/formValidators';
import {
  Users,
  UserPlus,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Search,
  X,
  ShieldCheck,
  ShieldAlert,
  History,
  Upload,
  Download,
  Trash2
} from 'lucide-react';

export const BeneficiariesPage = () => {
  const { user, hasRole } = useAuth();
  const { t, i18n } = useTranslation();
  const isAm = i18n?.language === 'am';

  const userLocId = (user?.location?._id || user?.locationId?._id || user?.locationId || '').toString();
  const userLocType = user?.location?.type || user?.locationId?.type || '';
  const isKebeleScoped = hasRole('kebele_officer') || (hasRole('distributer') && userLocType === 'kebele');
  const isWoredaScoped = hasRole('woreda_officer') || (hasRole('distributer') && userLocType === 'woreda');

  const [beneficiaries, setBeneficiaries] = useState([]);
  const [kebeles, setKebeles] = useState([]);
  const [sameWoredaKebeles, setSameWoredaKebeles] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [kebeleFilter, setKebeleFilter] = useState(() => (isKebeleScoped && userLocId ? userLocId : ''));
  const [gotFilter, setGotFilter] = useState('');

  // Modals
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [form, setForm] = useState({
    headName: '',
    gender: 'male',
    idType: 'fayda',
    idNumber: '',
    phone: '',
    got: '',
    address: '',
    kebeleId: '',
    familySize: 1,
    familyMembers: []
  });
  const [newMember, setNewMember] = useState({
    name: '',
    relationship: 'Child',
    faydaOrBirthId: '',
    idExempt: false,
    idExemptReason: 'UNDERAGE_NO_ID',
    age: '',
    gender: 'male'
  });

  const [idChecking, setIdChecking] = useState(false);
  const [idFeedback, setIdFeedback] = useState(null);
  const [warningMsg, setWarningMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [transferModal, setTransferModal] = useState({
    open: false,
    beneficiary: null,
    targetKebeleId: '',
    reason: '',
    error: ''
  });
  const [fpEnrollModal, setFpEnrollModal] = useState({
    open: false,
    beneficiary: null,
    collectorType: 'HEAD',
    proxyName: '',
    proxyIdNumber: '',
    generatedCode: '',
    submitting: false,
    error: ''
  });
  const [successMsg, setSuccessMsg] = useState('');

  // Distribution History & Quota Modal (FR-DST-05)
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyBeneficiary, setHistoryBeneficiary] = useState(null);
  const [historyData, setHistoryData] = useState({ quotas: [], distributions: [], periodKey: '' });
  const [historyLoading, setHistoryLoading] = useState(false);

  // Bulk CSV Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importKebeleId, setImportKebeleId] = useState('');
  const [importRows, setImportRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState(null);

  // Batch Verification Selection (Woreda Officer)
  const [selectedVerifyIds, setSelectedVerifyIds] = useState([]);
  const [bulkVerifying, setBulkVerifying] = useState(false);

  // Unified Action Modal (replaces window.prompt dialogs)
  const [actionModal, setActionModal] = useState({
    open: false,
    mode: '', // 'return' | 'resubmit' | 'suspend' | 'removeMember' | 'reassignHead'
    beneficiary: null,
    member: null,
    primaryValue: '',
    secondaryValue: '',
    error: ''
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      const params = {};
      if (searchQuery) params.search = searchQuery;
      if (statusFilter) params.status = statusFilter;
      if (kebeleFilter) params.kebeleId = kebeleFilter;

      const [bRes, locRes] = await Promise.all([
        api.get('/beneficiaries', { params }),
        api.get('/locations?type=kebele')
      ]);

      if (bRes.data.success) {
        const list = bRes.data.data || [];
        setBeneficiaries(list);
        const pendingSet = new Set(list.filter(b => b.status === 'registered').map(b => b._id));
        setSelectedVerifyIds(prev => prev.filter(id => pendingSet.has(id)));
      }
      if (locRes.data.success) {
        const allKebeles = locRes.data.data || [];
        let loadedKebeles = allKebeles;
        if (isKebeleScoped && userLocId) {
          const ownKebele = allKebeles.find(k => k._id?.toString() === userLocId);
          const ownWoredaId = (ownKebele?.parentId?._id || ownKebele?.parentId || '').toString();
          if (ownWoredaId) {
            setSameWoredaKebeles(
              allKebeles.filter(k => (k.parentId?._id || k.parentId)?.toString() === ownWoredaId && k.status === 'active')
            );
          } else {
            setSameWoredaKebeles([]);
          }
          loadedKebeles = allKebeles.filter(k => k._id?.toString() === userLocId);
        } else if (isWoredaScoped && userLocId) {
          loadedKebeles = allKebeles.filter(
            k => (k.parentId?._id || k.parentId)?.toString() === userLocId
          );
          setSameWoredaKebeles(loadedKebeles.filter(k => k.status === 'active'));
        } else {
          setSameWoredaKebeles(allKebeles.filter(k => k.status === 'active'));
        }
        setKebeles(loadedKebeles);
      }
    } catch (err) {
      setErrorMsg('Failed to load beneficiary registry');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [searchQuery, statusFilter, kebeleFilter]);

  // Check ID availability debounce / trigger
  const handleCheckId = async (idNum, overrideIdType = form.idType) => {
    if (!idNum || idNum.trim().length < 4) {
      setIdFeedback(null);
      return;
    }
    setIdChecking(true);
    try {
      const params = new URLSearchParams({
        idNumber: idNum.trim(),
        idType: overrideIdType || 'fayda'
      });
      if (form.kebeleId) {
        params.set('kebeleId', form.kebeleId);
      }
      const res = await api.get(`/beneficiaries/check-id?${params.toString()}`);
      setIdFeedback(res.data.data);
    } catch {
      setIdFeedback(null);
    } finally {
      setIdChecking(false);
    }
  };

  const buildPendingMemberEntry = (existingMembers) => {
    const depNameCheck = validatePersonName(newMember.name, 'Dependent full name');
    if (!depNameCheck.isValid) {
      return { error: depNameCheck.message };
    }
    const ageNum = newMember.age === '' ? 0 : Number(newMember.age);
    if (!Number.isInteger(ageNum) || ageNum < 0 || ageNum > 130) {
      return { error: 'Dependent age must be a whole number between 0 and 130' };
    }

    if (newMember.idExempt) {
      const reason = newMember.idExemptReason || (ageNum < 18 ? 'UNDERAGE_NO_ID' : '');
      if (!reason) {
        return { error: 'Please select a special-case exemption reason when no ID is provided.' };
      }
      return {
        member: {
          name: depNameCheck.value,
          relationship: newMember.relationship,
          age: ageNum,
          gender: newMember.gender,
          idExempt: true,
          idExemptReason: reason
        }
      };
    }

    const depIdCheck = validateFaydaOrKebeleId(newMember.faydaOrBirthId, 'fayda');
    if (!depIdCheck.isValid) {
      return { error: depIdCheck.message };
    }
    const cleanDepId = depIdCheck.value.toUpperCase();
    if (form.idNumber.trim().toUpperCase() === cleanDepId) {
      return { error: `Dependent ID ${cleanDepId} cannot be the same as the household head's ID.` };
    }
    if (
      existingMembers.some(
        m => !m.idExempt && m.faydaOrBirthId && m.faydaOrBirthId.trim().toUpperCase() === cleanDepId
      )
    ) {
      return { error: `Duplicate dependent ID ${cleanDepId} already added to this household.` };
    }
    return {
      member: {
        name: depNameCheck.value,
        relationship: newMember.relationship,
        faydaOrBirthId: cleanDepId,
        age: ageNum,
        gender: newMember.gender,
        idExempt: false,
        idExemptReason: ''
      }
    };
  };

  const resetNewMemberBox = () => {
    setNewMember({
      name: '',
      relationship: 'Child',
      faydaOrBirthId: '',
      idExempt: false,
      idExemptReason: 'UNDERAGE_NO_ID',
      age: '',
      gender: 'male'
    });
  };

  const handleAddFamilyMember = () => {
    setErrorMsg('');
    const result = buildPendingMemberEntry(form.familyMembers);
    if (result.error) {
      setErrorMsg(result.error);
      return;
    }

    const updatedMembers = [...form.familyMembers, result.member];
    setForm({
      ...form,
      familyMembers: updatedMembers,
      familySize: 1 + updatedMembers.length
    });
    resetNewMemberBox();
    setErrorMsg('');
  };

  const handleRemoveFamilyMember = (idx) => {
    const updatedMembers = form.familyMembers.filter((_, i) => i !== idx);
    setForm({
      ...form,
      familyMembers: updatedMembers,
      familySize: updatedMembers.length > 0 ? 1 + updatedMembers.length : form.familySize
    });
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setWarningMsg('');
    setSuccessMsg('');

    let finalMembers = [...form.familyMembers];
    if (newMember.name.trim()) {
      const pendingResult = buildPendingMemberEntry(finalMembers);
      if (pendingResult.error) {
        setErrorMsg(pendingResult.error);
        return;
      }
      finalMembers = [...finalMembers, pendingResult.member];
    }

    if (idFeedback && !idFeedback.available) {
      setErrorMsg(idFeedback.message || 'Duplicate ID: this Fayda/Kebele ID is already registered.');
      return;
    }

    const nameCheck = validatePersonName(form.headName, 'Household head name');
    if (!nameCheck.isValid) {
      setErrorMsg(nameCheck.message);
      return;
    }

    const idCheck = validateFaydaOrKebeleId(form.idNumber, form.idType);
    if (!idCheck.isValid) {
      setErrorMsg(idCheck.message);
      return;
    }

    const phoneCheck = validateHouseholdPhone(form.phone);
    if (!phoneCheck.isValid) {
      setErrorMsg(phoneCheck.message);
      return;
    }

    const familySizeNum = finalMembers.length > 0 ? 1 + finalMembers.length : Number(form.familySize);
    if (!Number.isInteger(familySizeNum) || familySizeNum < 1 || familySizeNum > 30) {
      setErrorMsg('Family size must be a whole number between 1 and 30');
      return;
    }

    try {
      const kebeleId = form.kebeleId || userLocId || kebeles[0]?._id || '';
      const selectedKebeleObj = kebeles.find(k => k._id === kebeleId);
      const fallbackGot = (selectedKebeleObj?.gots && selectedKebeleObj.gots[0]) || '';
      const res = await api.post('/beneficiaries', {
        ...form,
        headName: nameCheck.value,
        idNumber: idCheck.value,
        phone: phoneCheck.value,
        got: form.got || fallbackGot,
        kebeleId,
        familySize: familySizeNum,
        familyMembers: finalMembers
      });

      if (res.data.success) {
        setSuccessMsg(`Household '${form.headName}' registered successfully.`);
        if (res.data.data.warning) {
          setWarningMsg(res.data.data.warning);
        }
        setShowRegisterModal(false);
        resetNewMemberBox();
        setForm({
          headName: '',
          gender: 'male',
          idType: 'fayda',
          idNumber: '',
          phone: '',
          got: '',
          address: '',
          kebeleId: '',
          familySize: 1,
          familyMembers: []
        });
        setIdFeedback(null);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to register beneficiary'));
    }
  };

  const handleVerify = async (id) => {
    try {
      setErrorMsg('');
      const res = await api.post(`/beneficiaries/${id}/verify`);
      if (res.data.success) {
        setSuccessMsg('Household verified by Woreda Officer.');
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to verify household'));
    }
  };

  const closeActionModal = () => {
    setActionModal({
      open: false,
      mode: '',
      beneficiary: null,
      member: null,
      primaryValue: '',
      secondaryValue: '',
      error: ''
    });
  };

  const handleReturnHousehold = (id) => {
    const target = beneficiaries.find(b => b._id === id) || { _id: id };
    setActionModal({
      open: true,
      mode: 'return',
      beneficiary: target,
      member: null,
      primaryValue: '',
      secondaryValue: '',
      error: ''
    });
  };

  const handleResubmit = (b) => {
    setActionModal({
      open: true,
      mode: 'resubmit',
      beneficiary: b,
      member: null,
      primaryValue: b.phone || '',
      secondaryValue: '',
      error: ''
    });
  };

  const handleSuspend = (id) => {
    const target = beneficiaries.find(b => b._id === id) || { _id: id };
    setActionModal({
      open: true,
      mode: 'suspend',
      beneficiary: target,
      member: null,
      primaryValue: 'Eligibility status change',
      secondaryValue: '',
      error: ''
    });
  };

  const handleReinstate = async (id) => {
    try {
      setErrorMsg('');
      const res = await api.post(`/beneficiaries/${id}/reinstate`);
      if (res.data.success) {
        setSuccessMsg('Household reinstated to Registered status (awaits Woreda re-verification).');
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to reinstate household'));
    }
  };

  const handleRemoveSavedMember = (beneficiaryId, memberId, memberName) => {
    setActionModal({
      open: true,
      mode: 'removeMember',
      beneficiary: { _id: beneficiaryId },
      member: { _id: memberId, name: memberName },
      primaryValue: 'deceased',
      secondaryValue: '',
      error: ''
    });
  };

  const handleReassignHead = (beneficiaryId, member) => {
    setActionModal({
      open: true,
      mode: 'reassignHead',
      beneficiary: { _id: beneficiaryId },
      member,
      primaryValue: member.faydaOrBirthId || '',
      secondaryValue: 'Head of household deceased',
      error: ''
    });
  };

  const handleActionModalSubmit = async (e) => {
    e.preventDefault();
    const { mode, beneficiary, member, primaryValue, secondaryValue } = actionModal;
    const val = (primaryValue || '').trim();

    try {
      setErrorMsg('');
      if (mode === 'return') {
        if (val.length < 3) {
          setActionModal(prev => ({ ...prev, error: 'Return reason must be at least 3 characters.' }));
          return;
        }
        const res = await api.post(`/beneficiaries/${beneficiary._id}/return`, { reason: val });
        if (res.data.success) {
          setSuccessMsg('Household returned to Kebele Officer with reason.');
          closeActionModal();
          fetchData();
        }
      } else if (mode === 'resubmit') {
        const phoneCheck = validateHouseholdPhone(val);
        if (!phoneCheck.isValid) {
          setActionModal(prev => ({ ...prev, error: phoneCheck.message }));
          return;
        }
        const res = await api.put(`/beneficiaries/${beneficiary._id}/resubmit`, { phone: phoneCheck.value });
        if (res.data.success) {
          setSuccessMsg('Household corrected and resubmitted for Woreda verification.');
          closeActionModal();
          fetchData();
        }
      } else if (mode === 'suspend') {
        if (val.length < 3) {
          setActionModal(prev => ({ ...prev, error: 'Suspension reason must be at least 3 characters.' }));
          return;
        }
        const res = await api.post(`/beneficiaries/${beneficiary._id}/suspend`, { reason: val });
        if (res.data.success) {
          setSuccessMsg('Household suspended.');
          closeActionModal();
          fetchData();
        }
      } else if (mode === 'removeMember') {
        if (val.length < 2) {
          setActionModal(prev => ({ ...prev, error: 'Removal reason must be at least 2 characters.' }));
          return;
        }
        const res = await api.post(`/beneficiaries/${beneficiary._id}/members/${member._id}/remove`, { reason: val });
        if (res.data.success) {
          setSuccessMsg(res.data.message);
          setHistoryBeneficiary(res.data.data);
          closeActionModal();
          fetchData();
        }
      } else if (mode === 'reassignHead') {
        if (!val) {
          setActionModal(prev => ({ ...prev, error: '16-digit Fayda or Kebele ID is required for the new household head.' }));
          return;
        }
        const res = await api.post(`/beneficiaries/${beneficiary._id}/reassign-head`, {
          newHeadMemberId: member._id,
          newHeadIdNumber: val,
          reason: (secondaryValue || '').trim() || 'Head of household deceased'
        });
        if (res.data.success) {
          setSuccessMsg(res.data.message);
          setHistoryBeneficiary(res.data.data);
          closeActionModal();
          fetchData();
        }
      }
    } catch (err) {
      setActionModal(prev => ({ ...prev, error: extractApiErrorMessage(err, 'Action failed') }));
    }
  };

  const handleOpenHistory = async (beneficiary) => {
    setHistoryBeneficiary(beneficiary);
    setShowHistoryModal(true);
    setHistoryLoading(true);
    try {
      const [quotaRes, distRes] = await Promise.all([
        api.get(`/quota-rules/beneficiary/${beneficiary._id}`),
        api.get(`/distributions?beneficiaryId=${beneficiary._id}`)
      ]);
      setHistoryData({
        quotas: quotaRes.data.success ? quotaRes.data.data.quotas || [] : [],
        periodKey: quotaRes.data.success ? quotaRes.data.data.periodKey || '' : '',
        distributions: distRes.data.success ? distRes.data.data || [] : []
      });
    } catch {
      setHistoryData({ quotas: [], distributions: [], periodKey: '' });
    } finally {
      setHistoryLoading(false);
    }
  };

  const parseCsvLine = (line) => {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const handleCsvFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportReport(null);
    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = String(evt.target?.result || '').replace(/^\uFEFF/, '');
      const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
      if (lines.length < 2) {
        setImportRows([]);
        setErrorMsg('CSV file must include a header row and at least one household row.');
        return;
      }
      const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase());
      const rows = lines.slice(1).map(line => {
        const cols = parseCsvLine(line);
        const get = (name) => {
          const idx = headers.indexOf(name.toLowerCase());
          return idx >= 0 ? (cols[idx] || '') : '';
        };
        return {
          headName: get('headname'),
          gender: get('gender') || 'male',
          idType: get('idtype') || 'fayda',
          idNumber: get('idnumber') || get('faydaid'),
          phone: get('phone'),
          familySize: Number(get('familysize')) || 1,
          got: get('got'),
          address: get('address')
        };
      });
      setImportRows(rows);
    };
    reader.readAsText(file);
  };

  const handleDownloadTemplate = () => {
    const csv = [
      'headName,gender,idType,idNumber,phone,familySize,got,address',
      'Abebe Kebede,male,fayda,1234567890123456,0911223344,4,Got 01,House 101',
      'Tigist Alemu,female,fayda,9876543210987654,0922334455,3,Got 02,House 205'
    ].join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'beneficiaries-import-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkImportSubmit = async (e) => {
    e.preventDefault();
    const targetKebeleId = importKebeleId || userLocId || kebeles[0]?._id || '';
    if (!targetKebeleId) {
      setErrorMsg('Please select a target Kebele office for import');
      return;
    }
    if (importRows.length === 0) return;

    setImporting(true);
    setErrorMsg('');
    try {
      const res = await api.post('/beneficiaries/bulk-import', {
        kebeleId: targetKebeleId,
        households: importRows
      });
      if (res.data.success) {
        setImportReport(res.data.data);
        setSuccessMsg(res.data.message);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Bulk CSV import failed');
    } finally {
      setImporting(false);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'verified': return <span className="badge badge-success">Verified (Eligible)</span>;
      case 'registered': return <span className="badge badge-warning">Registered (Pending Woreda)</span>;
      case 'returned': return <span className="badge badge-danger">Returned (Fix Required)</span>;
      case 'suspended': return <span className="badge badge-danger">Suspended</span>;
      default: return <span className="badge badge-default">{status}</span>;
    }
  };

  const canManage = hasRole('kebele_officer');
  const canVerify = hasRole('woreda_officer');
  const canSuspend = hasRole('kebele_officer', 'woreda_officer');

  const activeKebeleId = form.kebeleId || userLocId || kebeles[0]?._id || '';
  const activeKebeleObj = kebeles.find(k => k._id === activeKebeleId);
  const availableFormGots =
    activeKebeleObj && Array.isArray(activeKebeleObj.gots)
      ? activeKebeleObj.gots
      : ['Got 01 (መሀል ሰፈር)', 'Got 02 (አባይ ማዶ)', 'Got 03 (ወይራ ሰፈር)', 'Got 04 (ብርሃን ሰፈር)'];

  const allFilterGots = Array.from(
    new Set(kebeles.flatMap(k => k.gots || []))
  );

  const displayedBeneficiaries = gotFilter
    ? beneficiaries.filter(b => b.got === gotFilter)
    : beneficiaries;

  const pendingVisibleIds = displayedBeneficiaries.filter(b => b.status === 'registered').map(b => b._id);
  const allPendingSelected =
    pendingVisibleIds.length > 0 && pendingVisibleIds.every(id => selectedVerifyIds.includes(id));

  const toggleSelectAllPending = () => {
    if (allPendingSelected) {
      const pendingSet = new Set(pendingVisibleIds);
      setSelectedVerifyIds(prev => prev.filter(id => !pendingSet.has(id)));
    } else {
      setSelectedVerifyIds(prev => [...new Set([...prev, ...pendingVisibleIds])]);
    }
  };

  const toggleSelectPending = (id) => {
    setSelectedVerifyIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleBulkVerify = async () => {
    if (selectedVerifyIds.length === 0) return;
    try {
      setBulkVerifying(true);
      setErrorMsg('');
      const res = await api.post('/beneficiaries/bulk-verify', {
        beneficiaryIds: selectedVerifyIds
      });
      if (res.data.success) {
        setSuccessMsg(res.data.message);
        setSelectedVerifyIds([]);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to bulk verify households'));
    } finally {
      setBulkVerifying(false);
    }
  };

  const handleRemoveHousehold = async (b) => {
    if (!window.confirm(`Permanently remove household '${b.headName}'?`)) return;
    try {
      setErrorMsg('');
      setSuccessMsg('');
      const res = await api.delete(`/beneficiaries/${b._id}`);
      if (res.data.success) {
        setSuccessMsg(res.data.message || `Household '${b.headName}' removed.`);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to remove household'));
    }
  };

  const handleRemoveAllHouseholds = async () => {
    if (beneficiaries.length === 0) return;
    if (!window.confirm(`Permanently remove ALL ${beneficiaries.length} registered household(s) in your Kebele? (Households with existing distribution receipts will be kept.)`)) return;
    try {
      setErrorMsg('');
      setSuccessMsg('');
      const res = await api.delete('/beneficiaries/remove-all');
      if (res.data.success) {
        setSuccessMsg(res.data.message);
        fetchData();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to remove households'));
    }
  };

  return (
    <div>
      <div className="page-header-banner">
        <div>
          <h2 style={{ fontSize: '1.3rem', fontWeight: 700 }}>
            {t('beneficiaries.title', 'Households')}
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            {t('beneficiaries.subtitle', 'Unique Fayda/Kebele ID verification, household size, and quota eligibility')}
          </p>
        </div>

        {canManage && (
          <div className="banner-actions">
            <button
              onClick={handleRemoveAllHouseholds}
              className="btn btn-danger"
              disabled={beneficiaries.length === 0}
              title="Remove all registered households in your Kebele"
            >
              <Trash2 size={16} />
              Remove All ({beneficiaries.length})
            </button>
            <button
              onClick={() => {
                setImportRows([]);
                setImportReport(null);
                setShowImportModal(true);
              }}
              className="btn btn-secondary"
            >
              <Upload size={16} />
              Import CSV
            </button>
            <button
              onClick={() => setShowRegisterModal(true)}
              className="btn btn-primary"
            >
              <UserPlus size={16} />
              {t('beneficiaries.register', 'Register Household')}
            </button>
          </div>
        )}
      </div>

      {successMsg && (
        <div style={{ background: '#dcfce7', color: '#15803d', padding: '0.75rem', borderRadius: '6px', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle size={18} />
          {successMsg}
        </div>
      )}

      {warningMsg && (
        <div style={{ background: '#fef3c7', color: '#b45309', padding: '0.75rem', borderRadius: '6px', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertTriangle size={18} />
          {warningMsg}
        </div>
      )}

      {errorMsg && (
        <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '0.75rem', borderRadius: '6px', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertTriangle size={18} />
          {errorMsg}
        </div>
      )}

      {/* Search and Filters */}
      <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: '8px', padding: '1rem', marginBottom: '1.25rem', display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
          <Search size={16} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="form-control"
            style={{ paddingLeft: '2rem' }}
            placeholder="Search by head name, ID number, or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <select
          className="form-control"
          style={{ width: 'auto', minWidth: '180px' }}
          value={isKebeleScoped ? (kebeleFilter || userLocId || kebeles[0]?._id || '') : kebeleFilter}
          onChange={(e) => setKebeleFilter(e.target.value)}
        >
          {!isKebeleScoped && <option value="">All Kebeles</option>}
          {kebeles.map(k => (
            <option key={k._id} value={k._id}>{k.name}</option>
          ))}
        </select>

        <select
          className="form-control"
          style={{ width: 'auto', minWidth: '160px' }}
          value={gotFilter}
          onChange={(e) => setGotFilter(e.target.value)}
        >
          <option value="">All Gots</option>
          {allFilterGots.map(g => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>

        <select
          className="form-control"
          style={{ width: 'auto', minWidth: '160px' }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="verified">Verified Only</option>
          <option value="registered">Registered (Pending)</option>
          <option value="returned">Returned (Fix Required)</option>
          <option value="suspended">Suspended</option>
        </select>

        {canVerify && pendingVisibleIds.length > 0 && (
          <button
            type="button"
            className="btn btn-success btn-sm"
            disabled={selectedVerifyIds.length === 0 || bulkVerifying}
            onClick={handleBulkVerify}
          >
            <ShieldCheck size={15} />
            {bulkVerifying ? 'Verifying...' : `Verify Selected (${selectedVerifyIds.length})`}
          </button>
        )}
      </div>

      {/* Beneficiaries Table */}
      <div className="table-container">
        <table>
          <thead>
            <tr>
              {canVerify && (
                <th style={{ width: '38px' }}>
                  <input
                    type="checkbox"
                    aria-label="Select all pending households"
                    checked={allPendingSelected}
                    disabled={pendingVisibleIds.length === 0}
                    onChange={toggleSelectAllPending}
                  />
                </th>
              )}
              <th>Household Head</th>
              <th>Gender</th>
              <th>ID Type & Number</th>
              <th>Phone</th>
              <th>Kebele</th>
              <th>Family Size</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={canVerify ? 9 : 8} style={{ textAlign: 'center', padding: '2rem' }}>Loading households...</td></tr>
            ) : displayedBeneficiaries.length === 0 ? (
              <tr><td colSpan={canVerify ? 9 : 8} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No beneficiary households found matching query.</td></tr>
            ) : (
              displayedBeneficiaries.map((b) => (
                <tr key={b._id}>
                  {canVerify && (
                    <td>
                      {b.status === 'registered' ? (
                        <input
                          type="checkbox"
                          aria-label={`Select ${b.headName}`}
                          checked={selectedVerifyIds.includes(b._id)}
                          onChange={() => toggleSelectPending(b._id)}
                        />
                      ) : null}
                    </td>
                  )}
                  <td>
                    <strong>{b.headName}</strong>
                  </td>
                  <td style={{ textTransform: 'capitalize' }}>{b.gender || '—'}</td>
                  <td>
                    <code>{b.idNumber}</code>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{b.idType?.toUpperCase()}</div>
                  </td>
                  <td>{b.phone}</td>
                  <td>
                    <div>{b.kebeleId?.name}</div>
                    {b.got && <div style={{ fontSize: '0.74rem', color: 'var(--primary)', fontWeight: 600 }}>{b.got}</div>}
                  </td>
                  <td>
                    <span style={{ fontWeight: 600 }}>{b.familySize}</span> members
                  </td>
                  <td>
                    {getStatusBadge(b.status)}
                    {(b.transferHistory || []).some(t => t.status === 'pending') && (
                      <div style={{ marginTop: '4px' }}>
                        <span className="badge badge-info">
                          {isAm ? 'ዝውውር በመጠባበቅ ላይ' : 'Transfer Pending'}
                        </span>
                      </div>
                    )}
                    {b.status === 'returned' && b.returnReason && (
                      <div style={{ fontSize: '0.73rem', color: 'var(--danger)', marginTop: '2px' }}>{b.returnReason}</div>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <button
                        onClick={() => handleOpenHistory(b)}
                        className="btn btn-secondary btn-sm"
                        title="View monthly quota, members & distribution history"
                      >
                        <History size={14} /> Details / Members
                      </button>
                      {canVerify && b.status === 'registered' && (
                        <>
                          <button
                            onClick={() => handleVerify(b._id)}
                            className="btn btn-success btn-sm"
                            title="Woreda Officer: Verify household"
                          >
                            <ShieldCheck size={14} /> Verify
                          </button>
                          <button
                            onClick={() => handleReturnHousehold(b._id)}
                            className="btn btn-secondary btn-sm"
                            title="Woreda Officer: Return to Kebele with reason"
                          >
                            Return
                          </button>
                        </>
                      )}
                      {canManage && b.status === 'returned' && (
                        <button
                          onClick={() => handleResubmit(b)}
                          className="btn btn-primary btn-sm"
                          title="Correct and resubmit for Woreda verification"
                        >
                          Fix &amp; Resubmit
                        </button>
                      )}
                      {canSuspend && b.status === 'verified' && (
                        <button
                          onClick={() => handleSuspend(b._id)}
                          className="btn btn-secondary btn-sm"
                          title="Suspend household"
                        >
                          <ShieldAlert size={14} /> Suspend
                        </button>
                      )}
                      {canSuspend && b.status === 'suspended' && (
                        <button
                          onClick={() => handleReinstate(b._id)}
                          className="btn btn-primary btn-sm"
                          title="Reinstate to Registered (requires re-verification)"
                        >
                          Reinstate
                        </button>
                      )}
                      {canManage && b.status !== 'suspended' && !(b.transferHistory || []).some(t => t.status === 'pending') && (
                        <button
                          onClick={() => {
                            const currentKebeleId = (b.kebeleId?._id || b.kebeleId || '').toString();
                            const options = sameWoredaKebeles.filter(k => k._id?.toString() !== currentKebeleId);
                            setTransferModal({
                              open: true,
                              beneficiary: b,
                              targetKebeleId: options[0]?._id || '',
                              reason: '',
                              error: ''
                            });
                          }}
                          className="btn btn-secondary btn-sm"
                          title={isAm ? 'በተመሳሳይ ወረዳ ወደ ሌላ ቀበሌ አዛውር' : 'Request transfer to another Kebele in the same Woreda'}
                        >
                          {isAm ? 'ዝውውር ጠይቅ' : 'Request Transfer'}
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() =>
                            setFpEnrollModal({
                              open: true,
                              beneficiary: b,
                              collectorType: 'HEAD',
                              proxyName: b.fingerprintSimulation?.proxyName || '',
                              proxyIdNumber: b.fingerprintSimulation?.proxyIdNumber || '',
                              generatedCode: '',
                              submitting: false,
                              error: ''
                            })
                          }
                          className="btn btn-secondary btn-sm"
                          title="Enroll simulated fingerprint test code"
                        >
                          Enroll fingerprint (simulation)
                        </button>
                      )}
                      {canManage && (
                        <button
                          onClick={() => handleRemoveHousehold(b)}
                          className="btn btn-danger btn-sm"
                          title="Remove registered household"
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal: Register Beneficiary */}
      {showRegisterModal && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="page-header-banner">
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Register Beneficiary Household</h3>
              <button onClick={() => setShowRegisterModal(false)} className="btn btn-secondary btn-sm"><X size={16} /></button>
            </div>

            {errorMsg && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '0.85rem' }}>
                <AlertTriangle size={16} /> <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleRegister}>
              <div className="form-group">
                <label>Household Head Full Name</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Abebe Tesfaye"
                  value={form.headName}
                  onChange={(e) => setForm({ ...form, headName: e.target.value })}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label>Gender</label>
                  <select
                    className="form-control"
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    required
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Family Size (Auto-calculated when dependents added)</label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    className="form-control"
                    value={form.familyMembers.length > 0 ? 1 + form.familyMembers.length : form.familySize}
                    onChange={(e) => setForm({ ...form, familySize: e.target.value })}
                    disabled={form.familyMembers.length > 0}
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem' }}>
                <div className="form-group">
                  <label>ID Type</label>
                  <select
                    className="form-control"
                    value={form.idType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      const nextId = nextType === 'fayda' ? sanitizeDigitsOnly(form.idNumber, 16) : form.idNumber;
                      setForm({ ...form, idType: nextType, idNumber: nextId });
                      handleCheckId(nextId, nextType);
                    }}
                    required
                  >
                    <option value="fayda">Fayda ID (16-Digit National ID)</option>
                    <option value="kebele">Kebele ID</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>
                    {form.idType === 'fayda'
                      ? '16-Digit National ID (Numbers Only)'
                      : 'Kebele ID Number (Unique within issuing Kebele)'}
                  </label>
                  <input
                    type="text"
                    inputMode={form.idType === 'fayda' ? 'numeric' : 'text'}
                    className="form-control"
                    placeholder={form.idType === 'fayda' ? '1234567890123456 (16 digits)' : 'e.g. KEB-01-1234'}
                    maxLength={form.idType === 'fayda' ? 16 : 32}
                    value={form.idNumber}
                    onChange={(e) => {
                      const val =
                        form.idType === 'fayda'
                          ? sanitizeDigitsOnly(e.target.value, 16)
                          : e.target.value;
                      setForm({ ...form, idNumber: val });
                      handleCheckId(val);
                    }}
                    required
                  />
                  {form.idType === 'fayda' && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Numbers only ({form.idNumber.length}/16 digits)
                    </div>
                  )}
                  {idChecking && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Checking availability...</div>}
                  {idFeedback && (
                    <div style={{ fontSize: '0.75rem', marginTop: '2px', color: idFeedback.available ? 'var(--success)' : 'var(--danger)' }}>
                      {idFeedback.message}
                    </div>
                  )}
                </div>
              </div>

              <div className="form-group">
                <label>10-Digit Phone Number (Numbers Only)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-control"
                  placeholder="0911223344"
                  maxLength={10}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: sanitizeDigitsOnly(e.target.value, 10) })}
                  required
                />
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Numbers only ({form.phone.length}/10 digits, starts with 09 or 07)
                </div>
              </div>

              <div className="form-group">
                <label>Address / House Number</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. House 24, Zone 1"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label>Kebele Office</label>
                  <select
                    className="form-control"
                    value={isKebeleScoped ? (form.kebeleId || userLocId || kebeles[0]?._id || '') : form.kebeleId}
                    onChange={(e) => setForm({ ...form, kebeleId: e.target.value, got: '' })}
                  >
                    {!isKebeleScoped && <option value="">Default to current user Kebele</option>}
                    {kebeles.map(k => (
                      <option key={k._id} value={k._id}>{k.name}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Got / Sub-Village (For Fair Distribution) *</label>
                  <select
                    className="form-control"
                    value={form.got || availableFormGots[0] || ''}
                    onChange={(e) => setForm({ ...form, got: e.target.value })}
                    required={availableFormGots.length > 0}
                  >
                    {availableFormGots.length === 0 ? (
                      <option value="">No Gots configured in this Kebele</option>
                    ) : (
                      availableFormGots.map(g => (
                        <option key={g} value={g}>{g}</option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              {/* Multiple Family Members + Special-Case Exemption */}
              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.9rem', marginTop: '0.75rem' }}>
                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#1e3a8a', marginBottom: '0.4rem' }}>
                  Family Members ({form.familyMembers.length} added • Total Household Size: {form.familyMembers.length > 0 ? 1 + form.familyMembers.length : form.familySize})
                </div>

                {form.familyMembers.length > 0 && (
                  <div style={{ marginBottom: '0.65rem', fontSize: '0.8rem' }}>
                    {form.familyMembers.map((m, idx) => (
                      <div
                        key={idx}
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.3rem 0', borderBottom: '1px solid #e2e8f0' }}
                      >
                        <span>
                          <strong>{m.name}</strong> ({m.relationship}, {m.age} yrs) —{' '}
                          {m.idExempt ? (
                            <span className="badge badge-warning">Exempt: {m.idExemptReason}</span>
                          ) : (
                            <code>{m.faydaOrBirthId}</code>
                          )}
                        </span>
                        <button type="button" onClick={() => handleRemoveFamilyMember(idx)} className="btn btn-secondary btn-sm">
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', fontWeight: 600, color: '#92400e', marginBottom: '0.5rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={newMember.idExempt}
                    onChange={(e) =>
                      setNewMember({
                        ...newMember,
                        idExempt: e.target.checked,
                        faydaOrBirthId: e.target.checked ? '' : newMember.faydaOrBirthId
                      })
                    }
                  />
                  <span>Special Case: Member unable to get Kebele/National ID (underage / exemption)</span>
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Member full name"
                    value={newMember.name}
                    onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
                  />
                  <select
                    className="form-control form-control-sm"
                    value={newMember.relationship}
                    onChange={(e) => setNewMember({ ...newMember, relationship: e.target.value })}
                  >
                    <option value="Spouse">Spouse</option>
                    <option value="Child">Child</option>
                    <option value="Parent">Parent</option>
                    <option value="Sibling">Sibling</option>
                    <option value="Other">Other</option>
                  </select>
                  {!newMember.idExempt ? (
                    <div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={16}
                        className="form-control form-control-sm"
                        placeholder="16-digit Fayda ID (numbers only)"
                        value={newMember.faydaOrBirthId}
                        onChange={(e) =>
                          setNewMember({
                            ...newMember,
                            faydaOrBirthId: sanitizeDigitsOnly(e.target.value, 16)
                          })
                        }
                      />
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Numbers only ({newMember.faydaOrBirthId.length}/16 digits)
                      </div>
                    </div>
                  ) : (
                    <select
                      className="form-control form-control-sm"
                      value={newMember.idExemptReason}
                      onChange={(e) => setNewMember({ ...newMember, idExemptReason: e.target.value })}
                    >
                      {EXEMPT_REASON_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  )}
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      type="number"
                      min="0"
                      max="130"
                      className="form-control form-control-sm"
                      placeholder="Age"
                      value={newMember.age}
                      onChange={(e) => setNewMember({ ...newMember, age: e.target.value })}
                    />
                    <button type="button" onClick={handleAddFamilyMember} className="btn btn-secondary btn-sm">
                      + Add
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1.25rem' }}>
                <button type="button" onClick={() => setShowRegisterModal(false)} className="btn btn-secondary">
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={idFeedback && !idFeedback.available}
                >
                  Save Registration
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Beneficiary Quota & Distribution History (FR-DST-05) */}
      {showHistoryModal && historyBeneficiary && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '680px' }}>
            <div className="page-header-banner">
              <div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                  Distribution History — {historyBeneficiary.headName}
                </h3>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  ID: <code>{historyBeneficiary.idNumber}</code> • Family Size: <strong>{historyBeneficiary.familySize}</strong> • Cycle: <strong>{historyData.periodKey || 'Current'}</strong>
                </div>
              </div>
              <button onClick={() => setShowHistoryModal(false)} className="btn btn-secondary btn-sm">
                <X size={16} />
              </button>
            </div>

            {historyLoading ? (
              <div style={{ padding: '2rem', textAlign: 'center' }}>Loading quota & receipt history...</div>
            ) : (
              <div>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 700, marginBottom: '0.65rem', color: '#1e3a8a' }}>
                  Current Monthly Quota Allocation
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
                  {historyData.quotas.map((q, idx) => {
                    const pct = q.allowed > 0 ? Math.min(100, Math.round((q.used / q.allowed) * 100)) : 0;
                    return (
                      <div key={idx} className="card" style={{ padding: '0.85rem' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{q.goods?.name}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                          Used <strong>{q.used}</strong> / {q.allowed} {q.goods?.unit}
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${pct}%`, background: pct >= 100 ? 'var(--danger)' : 'var(--success)' }}
                          />
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--primary)', fontWeight: 600, marginTop: '0.25rem' }}>
                          Remaining: {q.remaining} {q.goods?.unit}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <h4 style={{ fontSize: '0.9rem', fontWeight: 700, marginBottom: '0.65rem', color: '#1e3a8a' }}>
                  Family Members ({(historyBeneficiary.familyMembers || []).filter(m => m.status !== 'removed').length} Active)
                </h4>
                <div className="table-container" style={{ marginBottom: '1.25rem' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Relation / Age</th>
                        <th>ID</th>
                        <th>Status</th>
                        {canManage && <th>Manage (Section 2)</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {(historyBeneficiary.familyMembers || []).length === 0 ? (
                        <tr><td colSpan={canManage ? 5 : 4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Single-person household.</td></tr>
                      ) : (
                        (historyBeneficiary.familyMembers || []).map(m => (
                          <tr key={m._id}>
                            <td><strong>{m.name}</strong></td>
                            <td>{m.relationship} ({m.age} yrs)</td>
                            <td><code>{m.faydaOrBirthId || (m.idExempt ? m.idExemptReason : 'None')}</code></td>
                            <td>
                              {m.status === 'removed' ? (
                                <span className="badge badge-danger">Removed ({m.removedReason})</span>
                              ) : (
                                <span className="badge badge-success">Active</span>
                              )}
                            </td>
                            {canManage && (
                        <button
                          type="button"
                          onClick={() =>
                            setFpEnrollModal({
                              open: true,
                              beneficiary: b,
                              collectorType: 'HEAD',
                              proxyName: b.fingerprintSimulation?.proxyName || '',
                              proxyIdNumber: b.fingerprintSimulation?.proxyIdNumber || '',
                              generatedCode: '',
                              submitting: false,
                              error: ''
                            })
                          }
                          className="btn btn-secondary btn-sm"
                          title="Enroll simulated fingerprint test code"
                        >
                          Enroll fingerprint (simulation)
                        </button>
                      )}
                      {canManage && (
                              <td>
                                {m.status !== 'removed' && (
                                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => handleRemoveSavedMember(historyBeneficiary._id, m._id, m.name)}
                                    >
                                      Remove
                                    </button>
                                    {Number(m.age || 0) >= 18 && (
                                      <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        onClick={() => handleReassignHead(historyBeneficiary._id, m)}
                                      >
                                        Make Head
                                      </button>
                                    )}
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

                <h4 style={{ fontSize: '0.9rem', fontWeight: 700, marginBottom: '0.65rem', color: '#1e3a8a' }}>
                  Recorded Distributions ({historyData.distributions.length})
                </h4>
                <div className="table-container" style={{ marginBottom: 0 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Receipt No</th>
                        <th>Period</th>
                        <th>Items & Batches</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyData.distributions.length === 0 ? (
                        <tr><td colSpan="4" style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>No distribution records for this household yet.</td></tr>
                      ) : (
                        historyData.distributions.map(d => (
                          <tr key={d._id}>
                            <td><code>{d.receiptNo}</code></td>
                            <td>{d.periodKey}</td>
                            <td>
                              {d.items?.map((item, idx) => (
                                <div key={idx} style={{ fontSize: '0.82rem' }}>
                                  • {item.goodsId?.name}: <strong>{item.quantity} {item.goodsId?.unit}</strong> (Batch <code>{item.batchNumber}</code>)
                                </div>
                              ))}
                            </td>
                            <td>{new Date(d.distributedAt).toLocaleDateString()}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Bulk CSV Household Import */}
      {showImportModal && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '720px' }}>
            <div className="page-header-banner">
              <div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Bulk Household CSV Import</h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Migrate Excel/paper census registers with automatic global Fayda ID duplicate checks
                </p>
              </div>
              <button onClick={() => setShowImportModal(false)} className="btn btn-secondary btn-sm">
                <X size={16} />
              </button>
            </div>

            <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', background: '#f8fafc', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <span style={{ fontSize: '0.82rem', color: '#475569' }}>
                Excel CSV (max 1,000 rows). Columns: <code>headName, gender, idType, idNumber, phone, familySize</code>
              </span>
              <button type="button" onClick={handleDownloadTemplate} className="btn btn-secondary btn-sm">
                <Download size={14} /> Download Template
              </button>
            </div>

            <form onSubmit={handleBulkImportSubmit}>
              <div className="form-row-2col" style={{ marginBottom: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Target Kebele Office</label>
                  <select
                    className="form-control"
                    value={isKebeleScoped ? (importKebeleId || userLocId || kebeles[0]?._id || '') : importKebeleId}
                    onChange={(e) => setImportKebeleId(e.target.value)}
                  >
                    {!isKebeleScoped && <option value="">Default to current user Kebele</option>}
                    {kebeles.map(k => (
                      <option key={k._id} value={k._id}>{k.name}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Select CSV File</label>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="form-control"
                    onChange={handleCsvFileChange}
                  />
                </div>
              </div>

              {importRows.length > 0 && (
                <div style={{ marginBottom: '1rem' }}>
                  <div style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                    Preview ({importRows.length} household row(s) ready to validate)
                  </div>
                  <div className="table-container" style={{ maxHeight: '220px', overflowY: 'auto' }}>
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Head Name</th>
                          <th>Gender</th>
                          <th>ID Number</th>
                          <th>Phone</th>
                          <th>Size</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importRows.slice(0, 20).map((r, idx) => (
                          <tr key={idx}>
                            <td>{idx + 1}</td>
                            <td>{r.headName}</td>
                            <td>{r.gender}</td>
                            <td><code>{r.idNumber}</code></td>
                            <td>{r.phone}</td>
                            <td>{r.familySize}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {importReport && (
                <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '8px', padding: '0.85rem', marginBottom: '1rem', fontSize: '0.84rem' }}>
                  <div style={{ fontWeight: 700, color: '#15803d' }}>
                    Import Complete: {importReport.importedCount} imported, {importReport.skippedCount} skipped
                  </div>
                  {importReport.skipped?.length > 0 && (
                    <div style={{ marginTop: '0.5rem', color: '#b91c1c' }}>
                      {importReport.skipped.map((s, idx) => (
                        <div key={idx}>Row {s.row} ({s.headName} / {s.idNumber}): {s.reason}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" onClick={() => setShowImportModal(false)} className="btn btn-secondary">
                  Close
                </button>
                <button type="submit" className="btn btn-primary" disabled={importing || importRows.length === 0}>
                  <Upload size={15} /> {importing ? 'Importing...' : `Import ${importRows.length} Households`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {actionModal.open && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>
                {actionModal.mode === 'return' && 'Return Household to Kebele Officer'}
                {actionModal.mode === 'resubmit' && 'Resubmit Corrected Household'}
                {actionModal.mode === 'suspend' && 'Suspend Household'}
                {actionModal.mode === 'removeMember' && `Remove Dependent: ${actionModal.member?.name}`}
                {actionModal.mode === 'reassignHead' && `Reassign Household Head: ${actionModal.member?.name}`}
              </h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={closeActionModal}>
                <X size={16} />
              </button>
            </div>
            {actionModal.error && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
                <AlertTriangle size={16} /> <span>{actionModal.error}</span>
              </div>
            )}
            <form onSubmit={handleActionModalSubmit}>
              {actionModal.mode === 'resubmit' && (
                <>
                  {actionModal.beneficiary?.returnReason && (
                    <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '0.65rem 0.8rem', borderRadius: '6px', fontSize: '0.84rem', marginBottom: '0.9rem' }}>
                      <strong>Woreda Return Note:</strong> {actionModal.beneficiary.returnReason}
                    </div>
                  )}
                  <div className="form-group">
                    <label>Confirm / Update 10-Digit Phone *</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="form-control"
                      required
                      maxLength={10}
                      value={actionModal.primaryValue}
                      onChange={e => setActionModal(prev => ({ ...prev, primaryValue: sanitizeDigitsOnly(e.target.value, 10) }))}
                      placeholder="0911223344"
                    />
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Numbers only ({actionModal.primaryValue.length}/10 digits, starts with 09 or 07)
                    </div>
                  </div>
                </>
              )}

              {(actionModal.mode === 'return' || actionModal.mode === 'suspend' || actionModal.mode === 'removeMember') && (
                <div className="form-group">
                  <label>
                    {actionModal.mode === 'return' && 'Mandatory Return Reason *'}
                    {actionModal.mode === 'suspend' && 'Mandatory Suspension Reason *'}
                    {actionModal.mode === 'removeMember' && 'Removal Reason (e.g. deceased, marriage, left) *'}
                  </label>
                  <textarea
                    className="form-control"
                    rows={3}
                    required
                    value={actionModal.primaryValue}
                    onChange={e => setActionModal(prev => ({ ...prev, primaryValue: e.target.value }))}
                    placeholder={
                      actionModal.mode === 'return'
                        ? 'Explain what the Kebele Officer needs to correct...'
                        : actionModal.mode === 'suspend'
                        ? 'Enter reason for suspending this household...'
                        : 'e.g. deceased, marriage, moved away'
                    }
                  />
                </div>
              )}

              {actionModal.mode === 'reassignHead' && (
                <>
                  <div className="form-group">
                    <label>16-Digit Fayda ID for New Head (Numbers Only) *</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={16}
                      className="form-control"
                      required
                      value={actionModal.primaryValue}
                      onChange={e =>
                        setActionModal(prev => ({
                          ...prev,
                          primaryValue: sanitizeDigitsOnly(e.target.value, 16)
                        }))
                      }
                      placeholder="1234567890123456 (16 digits)"
                    />
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Numbers only ({actionModal.primaryValue.length}/16 digits)
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Reassignment Reason</label>
                    <input
                      type="text"
                      className="form-control"
                      value={actionModal.secondaryValue}
                      onChange={e => setActionModal(prev => ({ ...prev, secondaryValue: e.target.value }))}
                      placeholder="Head of household deceased"
                    />
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn btn-secondary" onClick={closeActionModal}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`btn ${actionModal.mode === 'return' || actionModal.mode === 'suspend' || actionModal.mode === 'removeMember' ? 'btn-danger' : 'btn-primary'}`}
                >
                  {actionModal.mode === 'return' && 'Return Household'}
                  {actionModal.mode === 'resubmit' && 'Resubmit for Verification'}
                  {actionModal.mode === 'suspend' && 'Confirm Suspension'}
                  {actionModal.mode === 'removeMember' && 'Remove Member'}
                  {actionModal.mode === 'reassignHead' && 'Confirm Head Reassignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Request Same-Woreda Household Transfer */}
      {transferModal.open && transferModal.beneficiary && (() => {
        const currentKebeleId = (transferModal.beneficiary.kebeleId?._id || transferModal.beneficiary.kebeleId || '').toString();
        const targetOptions = sameWoredaKebeles.filter(k => k._id?.toString() !== currentKebeleId);

        const handleSubmitTransfer = async (e) => {
          e.preventDefault();
          if (!transferModal.targetKebeleId) {
            setTransferModal(prev => ({
              ...prev,
              error: isAm ? 'እባክዎ አዲሱን ቀበሌ ይምረጡ።' : 'Please select the new Kebele.'
            }));
            return;
          }
          try {
            const res = await api.post(`/beneficiaries/${transferModal.beneficiary._id}/transfer-request`, {
              targetKebeleId: transferModal.targetKebeleId,
              reason: transferModal.reason.trim()
            });
            if (res.data.success) {
              setTransferModal({ open: false, beneficiary: null, targetKebeleId: '', reason: '', error: '' });
              setWarningMsg(
                isAm
                  ? 'የአባወራ ዝውውር ጥያቄ ለወረዳ ኃላፊ ተልኳል።'
                  : 'Household transfer request sent to Woreda Officer.'
              );
              fetchData();
            }
          } catch (err) {
            setTransferModal(prev => ({
              ...prev,
              error: extractApiErrorMessage(err, isAm ? 'የዝውውር ጥያቄ መላክ አልተቻለም' : 'Failed to request transfer')
            }));
          }
        };

        return (
          <div className="modal-backdrop">
            <div className="modal-content" style={{ maxWidth: '460px' }}>
              <div className="page-header-banner" style={{ marginBottom: '0.75rem' }}>
                <h3 style={{ fontSize: '1.08rem', fontWeight: 700 }}>
                  {isAm ? 'የአባወራ ዝውውር ጠይቅ' : 'Request Household Transfer'}
                </h3>
                <button
                  type="button"
                  onClick={() => setTransferModal({ open: false, beneficiary: null, targetKebeleId: '', reason: '', error: '' })}
                  className="btn btn-secondary btn-sm"
                >
                  <X size={16} />
                </button>
              </div>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
                {isAm ? 'አባወራ' : 'Household'}: <strong>{transferModal.beneficiary.headName}</strong> ({transferModal.beneficiary.rationCardId})
              </p>
              {transferModal.error && (
                <div className="alert-banner alert-danger" style={{ marginBottom: '0.85rem' }}>
                  <AlertTriangle size={16} /> <span>{transferModal.error}</span>
                </div>
              )}
              <form onSubmit={handleSubmitTransfer}>
                <div className="form-group">
                  <label>{isAm ? 'አዲሱ ቀበሌ (በተመሳሳይ ወረዳ)' : 'New Kebele (Same Woreda)'}</label>
                  <select
                    className="form-control"
                    required
                    value={transferModal.targetKebeleId}
                    onChange={e => setTransferModal(prev => ({ ...prev, targetKebeleId: e.target.value }))}
                  >
                    <option value="">{isAm ? 'ቀበሌ ይምረጡ...' : 'Select Kebele...'}</option>
                    {targetOptions.map(k => (
                      <option key={k._id} value={k._id}>
                        {isAm ? (k.nameAm || k.name) : k.name} ({k.code})
                      </option>
                    ))}
                  </select>
                  {targetOptions.length === 0 && (
                    <small style={{ color: 'var(--danger)' }}>
                      {isAm ? 'በዚህ ወረዳ ውስጥ ሌላ ቀበሌ የለም።' : 'No other active Kebeles found in your Woreda.'}
                    </small>
                  )}
                </div>
                <div className="form-group">
                  <label>{isAm ? 'የዝውውር ምክንያት *' : 'Transfer Reason *'}</label>
                  <textarea
                    className="form-control"
                    rows={3}
                    required
                    value={transferModal.reason}
                    onChange={e => setTransferModal(prev => ({ ...prev, reason: e.target.value }))}
                    placeholder={isAm ? 'ምክንያቱን ይጻፉ...' : 'Reason for moving to the new Kebele...'}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setTransferModal({ open: false, beneficiary: null, targetKebeleId: '', reason: '', error: '' })}
                  >
                    {isAm ? 'ሰርዝ' : 'Cancel'}
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={targetOptions.length === 0}>
                    {isAm ? 'ዝውውር ጠይቅ' : 'Request Transfer'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {fpEnrollModal.open && fpEnrollModal.beneficiary && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>Enroll Fingerprint (Simulation)</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFpEnrollModal(prev => ({ ...prev, open: false }))}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
              Simulation only (no real biometrics). Household: <strong>{fpEnrollModal.beneficiary.headName}</strong>.
              A random test code will be generated and shown once; only its hash is stored.
            </p>
            {fpEnrollModal.error && (
              <div className="alert-banner alert-danger" style={{ marginBottom: '0.75rem' }}>{fpEnrollModal.error}</div>
            )}

            {fpEnrollModal.generatedCode ? (
              <div style={{ padding: '1rem', background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '8px', marginBottom: '0.75rem' }}>
                <div style={{ fontSize: '0.82rem', color: '#166534', fontWeight: 700, marginBottom: '0.35rem' }}>
                  Test Code Generated (Simulation — Shown Once):
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <code data-no-translate="true" style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '0.06em', color: '#14532d' }}>
                    {fpEnrollModal.generatedCode}
                  </code>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(fpEnrollModal.generatedCode);
                    }}
                  >
                    Copy Code
                  </button>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#166534', marginTop: '0.45rem' }}>
                  Save this test code to enter on the Give Goods screen during the simulation scan.
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.75rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setFpEnrollModal(prev => ({ ...prev, open: false }))}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setFpEnrollModal(prev => ({ ...prev, submitting: true, error: '' }));
                  try {
                    const res = await api.post('/fingerprints/enroll', {
                      beneficiaryId: fpEnrollModal.beneficiary._id,
                      collectorType: fpEnrollModal.collectorType,
                      proxyName: fpEnrollModal.proxyName,
                      proxyIdNumber: fpEnrollModal.proxyIdNumber
                    });
                    if (res.data.success) {
                      setFpEnrollModal(prev => ({
                        ...prev,
                        generatedCode: res.data.data.testCode,
                        submitting: false
                      }));
                      fetchData();
                    }
                  } catch (err) {
                    setFpEnrollModal(prev => ({
                      ...prev,
                      submitting: false,
                      error: extractApiErrorMessage(err, 'Failed to enroll simulated fingerprint')
                    }));
                  }
                }}
              >
                <div className="form-group">
                  <label>Who is enrolling?</label>
                  <select
                    className="form-control"
                    value={fpEnrollModal.collectorType}
                    onChange={e => setFpEnrollModal(prev => ({ ...prev, collectorType: e.target.value }))}
                  >
                    <option value="HEAD">Household Head ({fpEnrollModal.beneficiary.headName})</option>
                    <option value="PROXY">Authorized Proxy Collector</option>
                  </select>
                </div>
                {fpEnrollModal.collectorType === 'PROXY' && (
                  <>
                    <div className="form-group">
                      <label>Authorized Proxy Full Name *</label>
                      <input
                        className="form-control"
                        required
                        value={fpEnrollModal.proxyName}
                        onChange={e => setFpEnrollModal(prev => ({ ...prev, proxyName: e.target.value }))}
                        placeholder="Enter authorized proxy full name"
                      />
                    </div>
                    <div className="form-group">
                      <label>Authorized Proxy ID Number *</label>
                      <input
                        className="form-control"
                        required
                        value={fpEnrollModal.proxyIdNumber}
                        onChange={e => setFpEnrollModal(prev => ({ ...prev, proxyIdNumber: e.target.value }))}
                        placeholder="Enter proxy Fayda or Kebele ID"
                      />
                    </div>
                  </>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setFpEnrollModal(prev => ({ ...prev, open: false }))}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={fpEnrollModal.submitting}>
                    {fpEnrollModal.submitting ? 'Generating...' : 'Generate Test Code'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
