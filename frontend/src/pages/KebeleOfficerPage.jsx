import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  Users,
  UserPlus,
  Edit3,
  Printer,
  Calendar,
  Search,
  CheckCircle,
  AlertTriangle,
  Plus,
  Trash2,
  MapPin,
  Clock,
  QrCode
} from 'lucide-react';
import { formatEthiopianDate } from '../utils/ethiopianDate';
import {
  EXEMPT_REASON_OPTIONS,
  sanitizeDigitsOnly,
  validatePersonName,
  validateHouseholdPhone,
  validateNationalId16,
  validateFaydaOrKebeleId,
  extractApiErrorMessage
} from '../utils/formValidators';

export const KebeleOfficerPage = () => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language || 'en';

  const [activeTab, setActiveTab] = useState('census'); // 'census' | 'register' | 'updates' | 'slips' | 'schedule'
  const [households, setHouseholds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Dynamically resolve Kebele from logged-in Officer
  const userKebele = user?.location;
  const currentKebele = userKebele ? {
    _id: userKebele._id || user?.locationId,
    name: userKebele.name || 'Kebele Administration',
    nameAm: userKebele.nameAm || userKebele.name || '',
    code: userKebele.code || 'KEBELE',
    gots: (userKebele.gots && userKebele.gots.length) ? userKebele.gots : [
      'Got 01 (መሀል ሰፈር)',
      'Got 02 (አባይ ማዶ)',
      'Got 03 (ወይራ ሰፈር)',
      'Got 04 (ብርሃን ሰፈር)'
    ]
  } : {
    _id: 'kebele_baso_id',
    name: 'Baso Kebele',
    nameAm: 'ባሶ ቀበሌ',
    code: 'NSZ-W01-K04',
    gots: ['Got 01 (መሀል ሰፈር)', 'Got 02 (አባይ ማዶ)', 'Got 03 (ወይራ ሰፈር)', 'Got 04 (ብርሃን ሰፈር)']
  };

  // Registration Form
  const [regForm, setRegForm] = useState({
    headName: '',
    gender: 'male',
    maritalStatus: 'Married',
    faydaId: '',
    phone: '',
    got: 'Got 01 (መሀል ሰፈር)',
    houseNumber: '',
    familyMembers: []
  });

  const [newDep, setNewDep] = useState({
    name: '',
    relationship: 'Child',
    faydaOrBirthId: '',
    idExempt: false,
    idExemptReason: 'UNDERAGE_NO_ID',
    age: '',
    gender: 'male'
  });

  // Live ID duplicate check & family update state
  const [faydaCheck, setFaydaCheck] = useState(null);
  const [checkingFayda, setCheckingFayda] = useState(false);
  const [updateDep, setUpdateDep] = useState({
    name: '',
    relationship: 'Child',
    faydaOrBirthId: '',
    idExempt: false,
    idExemptReason: 'UNDERAGE_NO_ID',
    age: '',
    gender: 'male'
  });
  const [savingUpdate, setSavingUpdate] = useState(false);

  // Selected slip for printing
  const [selectedHouseholdForSlip, setSelectedHouseholdForSlip] = useState(null);

  // Search in updates tab
  const [searchQuery, setSearchQuery] = useState('');
  const [searchedHousehold, setSearchedHousehold] = useState(null);

  // Got Schedules
  const [schedules, setSchedules] = useState([]);
  const [scheduleForm, setScheduleForm] = useState({
    got: 'Got 01 (መሀል ሰፈር)',
    distributionDate: new Date().toISOString().slice(0, 10),
    timeSlot: '08:30 AM - 12:30 PM',
    notes: 'Priority for seniors in the morning'
  });

  const loadHouseholds = async () => {
    try {
      setLoading(true);
      const res = await api.get('/beneficiaries');
      if (res.data.success) {
        setHouseholds(res.data.data);
        if (res.data.data.length > 0 && !selectedHouseholdForSlip) {
          setSelectedHouseholdForSlip(res.data.data[0]);
        }
      }

      // Load Got schedules
      const schedRes = await api.get('/distribution-management/schedules');
      if (schedRes.data.success) {
        setSchedules(schedRes.data.data);
      }
    } catch (err) {
      setErrorMsg('Failed to load Kebele households census');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHouseholds();
  }, []);

  const handleCheckFaydaId = async (idVal) => {
    const trimmed = String(idVal || '').trim();
    if (trimmed.length < 4) {
      setFaydaCheck(null);
      return;
    }
    setCheckingFayda(true);
    try {
      const res = await api.get(`/beneficiaries/check-id?faydaId=${encodeURIComponent(trimmed)}`);
      if (res.data.success) {
        setFaydaCheck(res.data.data);
      }
    } catch {
      setFaydaCheck(null);
    } finally {
      setCheckingFayda(false);
    }
  };

  const handleAddDependent = () => {
    const depNameCheck = validatePersonName(newDep.name, 'Dependent name');
    if (!depNameCheck.isValid) {
      setErrorMsg(depNameCheck.message);
      return;
    }

    const ageNum = newDep.age === '' ? 0 : Number(newDep.age);
    if (!Number.isInteger(ageNum) || ageNum < 0 || ageNum > 130) {
      setErrorMsg('Dependent age must be a whole number between 0 and 130');
      return;
    }

    if (newDep.idExempt) {
      const reason = newDep.idExemptReason || (ageNum < 18 ? 'UNDERAGE_NO_ID' : '');
      if (!reason) {
        setErrorMsg('Please select a special-case reason for why this family member has no ID.');
        return;
      }
      setRegForm({
        ...regForm,
        familyMembers: [
          ...regForm.familyMembers,
          {
            name: depNameCheck.value,
            relationship: newDep.relationship,
            age: ageNum,
            gender: newDep.gender,
            idExempt: true,
            idExemptReason: reason
          }
        ]
      });
    } else {
      const depIdCheck = validateFaydaOrKebeleId(newDep.faydaOrBirthId, 'kebele');
      if (!depIdCheck.isValid) {
        setErrorMsg(depIdCheck.message);
        return;
      }
      const cleanDepId = depIdCheck.value.toUpperCase();
      const headIdUpper = regForm.faydaId.trim().toUpperCase();
      if (headIdUpper && cleanDepId === headIdUpper) {
        setErrorMsg(`Dependent ID ${cleanDepId} cannot be the same as the household head's National ID.`);
        return;
      }
      if (
        regForm.familyMembers.some(
          m => !m.idExempt && m.faydaOrBirthId && m.faydaOrBirthId.trim().toUpperCase() === cleanDepId
        )
      ) {
        setErrorMsg(`Duplicate dependent ID ${cleanDepId} already added to this household.`);
        return;
      }

      setRegForm({
        ...regForm,
        familyMembers: [
          ...regForm.familyMembers,
          {
            name: depNameCheck.value,
            relationship: newDep.relationship,
            faydaOrBirthId: cleanDepId,
            age: ageNum,
            gender: newDep.gender,
            idExempt: false,
            idExemptReason: ''
          }
        ]
      });
    }

    setNewDep({
      name: '',
      relationship: 'Child',
      faydaOrBirthId: '',
      idExempt: false,
      idExemptReason: 'UNDERAGE_NO_ID',
      age: '',
      gender: 'male'
    });
    setErrorMsg('');
  };

  const handleRemoveDependent = (idx) => {
    const updated = [...regForm.familyMembers];
    updated.splice(idx, 1);
    setRegForm({ ...regForm, familyMembers: updated });
  };

  const handleRegisterHousehold = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (newDep.name.trim()) {
      setErrorMsg('You entered a family member in the add box—please click "+ Add Family Member" before submitting (or clear the name).');
      return;
    }

    const headCheck = validatePersonName(regForm.headName, 'Household head name');
    if (!headCheck.isValid) {
      setErrorMsg(headCheck.message);
      return;
    }
    const idCheck = validateNationalId16(regForm.faydaId);
    if (!idCheck.isValid) {
      setErrorMsg(idCheck.message);
      return;
    }
    if (faydaCheck && !faydaCheck.available) {
      setErrorMsg(faydaCheck.message || 'This 16-digit National ID is already registered.');
      return;
    }
    const phoneCheck = validateHouseholdPhone(regForm.phone);
    if (!phoneCheck.isValid) {
      setErrorMsg(phoneCheck.message);
      return;
    }

    try {
      // Find Kebele ObjectId from user profile or loaded households
      const targetKebeleId = currentKebele._id !== 'kebele_baso_id'
        ? currentKebele._id
        : (households[0]?.kebeleId?._id || households[0]?.kebeleId);

      const payload = {
        headName: headCheck.value,
        gender: regForm.gender,
        maritalStatus: regForm.maritalStatus,
        idType: 'fayda',
        faydaId: idCheck.value,
        phone: phoneCheck.value,
        got: regForm.got,
        houseNumber: regForm.houseNumber,
        kebeleId: targetKebeleId,
        familyMembers: regForm.familyMembers
      };

      const res = await api.post('/beneficiaries', payload);
      if (res.data.success) {
        const created = res.data.data.beneficiary;
        setSuccessMsg(
          `Household successfully registered! Auto-generated Ration ID: ${created.rationCardId}`
        );
        setSelectedHouseholdForSlip(created);
        setFaydaCheck(null);
        setRegForm({
          headName: '',
          gender: 'male',
          maritalStatus: 'Married',
          faydaId: '',
          phone: '',
          got: 'Got 01 (መሀል ሰፈር)',
          houseNumber: '',
          familyMembers: []
        });
        await loadHouseholds();
        setActiveTab('slips');
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Registration failed'));
    }
  };

  const handleAddDependentToExisting = async (e) => {
    e.preventDefault();
    if (!searchedHousehold) return;
    setErrorMsg('');
    setSuccessMsg('');

    const depNameCheck = validatePersonName(updateDep.name, 'Dependent name');
    if (!depNameCheck.isValid) {
      setErrorMsg(depNameCheck.message);
      return;
    }
    const ageNum = updateDep.age === '' ? 0 : Number(updateDep.age);
    if (!Number.isInteger(ageNum) || ageNum < 0 || ageNum > 130) {
      setErrorMsg('Dependent age must be a whole number between 0 and 130');
      return;
    }

    let newMember;
    if (updateDep.idExempt) {
      const reason = updateDep.idExemptReason || (ageNum < 18 ? 'UNDERAGE_NO_ID' : '');
      if (!reason) {
        setErrorMsg('Please select a special-case reason for why this family member has no ID.');
        return;
      }
      newMember = {
        name: depNameCheck.value,
        relationship: updateDep.relationship,
        age: ageNum,
        gender: updateDep.gender,
        idExempt: true,
        idExemptReason: reason
      };
    } else {
      const depIdCheck = validateFaydaOrKebeleId(updateDep.faydaOrBirthId, 'kebele');
      if (!depIdCheck.isValid) {
        setErrorMsg(depIdCheck.message);
        return;
      }
      newMember = {
        name: depNameCheck.value,
        relationship: updateDep.relationship,
        faydaOrBirthId: depIdCheck.value.toUpperCase(),
        age: ageNum,
        gender: updateDep.gender,
        idExempt: false,
        idExemptReason: ''
      };
    }

    const updatedMembers = [...(searchedHousehold.familyMembers || []), newMember];

    try {
      setSavingUpdate(true);
      const res = await api.put(`/beneficiaries/${searchedHousehold._id}/family`, {
        familyMembers: updatedMembers
      });
      if (res.data.success) {
        setSearchedHousehold(res.data.data);
        setUpdateDep({
          name: '',
          relationship: 'Child',
          faydaOrBirthId: '',
          idExempt: false,
          idExemptReason: 'UNDERAGE_NO_ID',
          age: '',
          gender: 'male'
        });
        setSuccessMsg(`Dependent added! Updated family size: ${res.data.data.familySize}.`);
        await loadHouseholds();
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to update household dependents'));
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleSearchHousehold = async () => {
    if (!searchQuery.trim()) return;
    setErrorMsg('');
    try {
      const res = await api.get(`/beneficiaries?search=${encodeURIComponent(searchQuery.trim())}`);
      if (res.data.success && res.data.data.length > 0) {
        setSearchedHousehold(res.data.data[0]);
      } else {
        setErrorMsg('No household found with that ID or name.');
      }
    } catch (err) {
      setErrorMsg('Search error occurred');
    }
  };

  const handleSaveSchedule = async (e) => {
    e.preventDefault();
    try {
      const sampleKebeleId = households[0]?.kebeleId?._id || households[0]?.kebeleId;
      const res = await api.post('/distribution-management/schedules', {
        kebeleId: sampleKebeleId,
        cycleId: '65e000000000000000000001',
        got: scheduleForm.got,
        distributionDate: scheduleForm.distributionDate,
        timeSlot: scheduleForm.timeSlot,
        notes: scheduleForm.notes
      });
      if (res.data.success) {
        setSuccessMsg('Got pickup schedule posted successfully!');
        loadHouseholds();
      }
    } catch (err) {
      setErrorMsg('Failed to save got schedule');
    }
  };

  const totalLivePopulation = households.reduce((sum, h) => sum + (Number(h.familySize) || 1), 0);
  const avgFamilySize = households.length > 0 ? (totalLivePopulation / households.length).toFixed(1) : '0.0';

  return (
    <div>
      {/* Hero Workstation Header */}
      <div className="hero-banner" style={{ background: 'linear-gradient(135deg, #14532d 0%, #15803d 55%, #16a34a 100%)' }}>
        <div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
            <span className="hero-pill">KEBELE RECORD OFFICER</span>
            <span className="hero-pill">
              {currentKebele.name} ({currentKebele.code})
            </span>
          </div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.2rem' }}>
            {currentLang === 'am' ? `${currentKebele.nameAm || currentKebele.name} የህዝብ መዝገብና የደብተር አስተዳደር` : `${currentKebele.name} Census & Booklet Administration`}
          </h1>
          <p style={{ color: '#dcfce7', fontSize: '0.88rem' }}>
            {currentLang === 'am'
              ? 'ፀረ-ማባዛት የአባወራ ምዝገባ፣ የቤተሰብ ብዛት ማሻሻያ፣ የሸማቾች ደብተር ስሊፕ ማተሚያ እና የጎጥ ሰሌዳ'
              : 'Anti-duplicate household census, 12-digit Fayda verification, paper booklet slip printing, and Got schedules'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setActiveTab('register')} className="btn" style={{ background: '#ffffff', color: '#15803d', fontWeight: 700 }}>
            <UserPlus size={15} /> {currentLang === 'am' ? 'አዲስ አባወራ' : 'Register Household'}
          </button>
          <button type="button" onClick={() => setActiveTab('slips')} className="btn" style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.28)' }}>
            <Printer size={15} /> {currentLang === 'am' ? 'ደብተር አትም' : 'Print Booklet'}
          </button>
          <button type="button" onClick={() => setActiveTab('schedule')} className="btn" style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', borderColor: 'rgba(255,255,255,0.28)' }}>
            <Calendar size={15} /> {currentLang === 'am' ? 'የጎጥ ሰሌዳ' : 'Got Schedule'}
          </button>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="tab-bar">
        <button
          type="button"
          onClick={() => setActiveTab('census')}
          className={`tab-pill ${activeTab === 'census' ? 'active' : ''}`}
        >
          <Users size={15} />
          <span>1. {currentLang === 'am' ? 'የቀበሌ የህዝብ ቆጠራ' : 'Kebele Census Overview'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('register')}
          className={`tab-pill ${activeTab === 'register' ? 'active' : ''}`}
        >
          <UserPlus size={15} />
          <span>2. {currentLang === 'am' ? 'አዲስ አባወራ መመዝገቢያ' : 'Household Registration'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('updates')}
          className={`tab-pill ${activeTab === 'updates' ? 'active' : ''}`}
        >
          <Edit3 size={15} />
          <span>3. {currentLang === 'am' ? 'የቤተሰብ ብዛት ማሻሻያ' : 'Family Size & Updates'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('slips')}
          className={`tab-pill ${activeTab === 'slips' ? 'active' : ''}`}
        >
          <Printer size={15} />
          <span>4. {currentLang === 'am' ? 'የደብተር ስሊፕ ማተሚያ' : 'Booklet Slip Printing'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('schedule')}
          className={`tab-pill ${activeTab === 'schedule' ? 'active' : ''}`}
        >
          <Calendar size={15} />
          <span>5. {currentLang === 'am' ? 'የጎጥ የስርጭት ሰሌዳ' : 'Got Pickup Schedule'}</span>
        </button>
      </div>

      {/* Messages */}
      {errorMsg && (
        <div className="alert alert-danger" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertTriangle size={18} />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="alert alert-success" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle size={18} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Module 1: Census Overview */}
      {activeTab === 'census' && (
        <div>
          <div className="grid-cards" style={{ marginBottom: '1.5rem' }}>
            <div className="card">
              <span className="card-label">Registered Population</span>
              <div className="card-value" style={{ color: '#1e3a8a' }}>
                {totalLivePopulation.toLocaleString()}
              </div>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{currentKebele.name} live members</span>
            </div>

            <div className="card">
              <span className="card-label">Registered Households</span>
              <div className="card-value" style={{ color: '#16a34a' }}>
                {households.length.toLocaleString()}
              </div>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Holding Unique Ration IDs</span>
            </div>

            <div className="card">
              <span className="card-label">Village Blocks (Got)</span>
              <div className="card-value" style={{ color: '#d97706' }}>
                {currentKebele.gots.length}
              </div>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{currentKebele.gots.slice(0, 2).join(', ')}...</span>
            </div>

            <div className="card">
              <span className="card-label">Average Family Size</span>
              <div className="card-value" style={{ color: '#2563eb' }}>
                {avgFamilySize}
              </div>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Persons per household</span>
            </div>
          </div>

          <div className="card" style={{ padding: '1.5rem', background: '#fff' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem' }}>
              Registered {currentKebele.name} Households ({households.length})
            </h3>
            <div className="table-responsive">
              <table className="table">
                <thead>
                  <tr>
                    <th>Ration ID (ደብተር ቁጥር)</th>
                    <th>Household Head</th>
                    <th>National Fayda ID</th>
                    <th>Marital Status</th>
                    <th>Phone</th>
                    <th>Got (ጎጥ)</th>
                    <th>Family Size</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {households.map((h) => (
                    <tr key={h._id}>
                      <td>
                        <span className="badge badge-info" style={{ fontWeight: 800 }}>
                          {h.rationCardId || 'NSZ-W01-K04-000125'}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700 }}>{h.headName}</td>
                      <td>
                        <code>{h.faydaId || h.idNumber}</code>
                      </td>
                      <td>{h.maritalStatus || 'Married'}</td>
                      <td>{h.phone}</td>
                      <td>{h.got || 'Got 01'}</td>
                      <td>
                        <strong>{h.familySize} members</strong>
                      </td>
                      <td>
                        <button
                          onClick={() => {
                            setSelectedHouseholdForSlip(h);
                            setActiveTab('slips');
                          }}
                          className="btn btn-secondary btn-sm"
                        >
                          Print Slip
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Module 2: Anti-Duplicate Household Registration */}
      {activeTab === 'register' && (
        <div className="card" style={{ padding: '1.5rem', background: '#fff' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#1e3a8a', marginBottom: '0.25rem' }}>
            Anti-Duplicate Household Census Registration
          </h3>
          <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '1.5rem' }}>
            Enforces 12-digit Fayda ID verification, cross-dependent duplicate collision prevention, and generates the Unique Hierarchical Ration ID (NSZ-W01-K04-XXXXXX).
          </p>

          <form onSubmit={handleRegisterHousehold}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
              <div className="form-group">
                <label>Household Head Full Name (የአባወራ ሙሉ ስም) *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Abebe Kebede Tessema"
                  value={regForm.headName}
                  onChange={(e) => setRegForm({ ...regForm, headName: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label>Gender (ጾታ) *</label>
                <select
                  className="form-control"
                  value={regForm.gender}
                  onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })}
                >
                  <option value="male">Male (ወንድ)</option>
                  <option value="female">Female (ሴት)</option>
                </select>
              </div>

              <div className="form-group">
                <label>Marital Status (የጋብቻ ሁኔታ) *</label>
                <select
                  className="form-control"
                  value={regForm.maritalStatus}
                  onChange={(e) => setRegForm({ ...regForm, maritalStatus: e.target.value })}
                >
                  <option value="Married">Married (ያገባ/ች)</option>
                  <option value="Single">Single (ያላገባ/ች)</option>
                  <option value="Widowed">Widowed (የሞተበት/ባት)</option>
                  <option value="Divorced">Divorced (የፈታ/ች)</option>
                </select>
              </div>

              <div className="form-group">
                <label>16-Digit National ID (Fayda / ፋይዳ) *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-control"
                  placeholder="e.g. 1234567890123456 (16 digits)"
                  value={regForm.faydaId}
                  onChange={(e) => {
                    const digits = sanitizeDigitsOnly(e.target.value, 16);
                    setRegForm({ ...regForm, faydaId: digits });
                    handleCheckFaydaId(digits);
                  }}
                  maxLength={16}
                  pattern="\d{16}"
                  required
                />
                {checkingFayda && (
                  <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block', marginTop: '2px' }}>
                    Checking Zone-wide ID availability...
                  </span>
                )}
                {faydaCheck ? (
                  <span
                    style={{
                      fontSize: '0.72rem',
                      display: 'block',
                      marginTop: '2px',
                      color: faydaCheck.available ? '#16a34a' : '#dc2626',
                      fontWeight: faydaCheck.available ? 500 : 700
                    }}
                  >
                    {faydaCheck.message}
                  </span>
                ) : (
                  <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    Numbers only ({regForm.faydaId.length}/16 digits). Enforces global uniqueness across North Shewa Zone.
                  </span>
                )}
              </div>

              <div className="form-group">
                <label>10-Digit Phone Number (ስልክ ቁጥር) *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-control"
                  placeholder="e.g. 0911223344 (10 digits)"
                  value={regForm.phone}
                  onChange={(e) => setRegForm({ ...regForm, phone: sanitizeDigitsOnly(e.target.value, 10) })}
                  maxLength={10}
                  pattern="0[79]\d{8}"
                  required
                />
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Numbers only ({regForm.phone.length}/10 digits, starts with 09 or 07).
                </span>
              </div>

              <div className="form-group">
                <label>Village Block (Got / ጎጥ) *</label>
                <select
                  className="form-control"
                  value={regForm.got}
                  onChange={(e) => setRegForm({ ...regForm, got: e.target.value })}
                >
                  {currentKebele.gots.map((g, idx) => (
                    <option key={idx} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>House Number (የቤት ቁጥር)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. H-104"
                  value={regForm.houseNumber}
                  onChange={(e) => setRegForm({ ...regForm, houseNumber: e.target.value })}
                />
              </div>
            </div>

            {/* Dependents Section */}
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '1.25rem',
                marginBottom: '1.5rem'
              }}
            >
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#1e3a8a', marginBottom: '0.75rem' }}>
                Family Dependents (የቤተሰብ አባላት) - Total Count: {1 + regForm.familyMembers.length}
              </h4>
              <p style={{ fontSize: '0.8rem', color: '#64748b', marginBottom: '1rem' }}>
                Add one or more family members below. Each member requires a unique ID unless exempted due to age (underage) or special case.
              </p>

              {/* Dependents Table */}
              {regForm.familyMembers.length > 0 && (
                <div className="table-responsive" style={{ marginBottom: '1rem' }}>
                  <table className="table" style={{ background: '#fff' }}>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Dependent Full Name</th>
                        <th>Relationship</th>
                        <th>Fayda / Birth Cert ID or Exemption</th>
                        <th>Gender</th>
                        <th>Age</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {regForm.familyMembers.map((m, idx) => (
                        <tr key={idx}>
                          <td>{idx + 1}</td>
                          <td style={{ fontWeight: 600 }}>{m.name}</td>
                          <td>{m.relationship}</td>
                          <td>
                            {m.idExempt ? (
                              <span className="badge badge-warning">
                                Exempt ({m.idExemptReason || 'UNDERAGE_NO_ID'})
                              </span>
                            ) : (
                              <code>{m.faydaOrBirthId}</code>
                            )}
                          </td>
                          <td style={{ textTransform: 'capitalize' }}>{m.gender}</td>
                          <td>{m.age} yrs</td>
                          <td>
                            <button
                              type="button"
                              onClick={() => handleRemoveDependent(idx)}
                              className="btn btn-secondary btn-sm"
                              style={{ color: '#dc2626' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Add Dependent Inline Inputs */}
              <div style={{ marginBottom: '0.65rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', fontWeight: 600, color: '#92400e', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={newDep.idExempt}
                    onChange={(e) =>
                      setNewDep({
                        ...newDep,
                        idExempt: e.target.checked,
                        faydaOrBirthId: e.target.checked ? '' : newDep.faydaOrBirthId
                      })
                    }
                  />
                  <span>Special Case: Family member cannot obtain Kebele/National ID (e.g. underage child)</span>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.5rem', alignItems: 'flex-end' }}>
                <div>
                  <label style={{ fontSize: '0.75rem' }}>Dependent Name</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Full name"
                    value={newDep.name}
                    onChange={(e) => setNewDep({ ...newDep, name: e.target.value })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem' }}>Relationship</label>
                  <select
                    className="form-control form-control-sm"
                    value={newDep.relationship}
                    onChange={(e) => setNewDep({ ...newDep, relationship: e.target.value })}
                  >
                    <option value="Spouse">Spouse (የትዳር አጋር)</option>
                    <option value="Child">Child (ልጅ)</option>
                    <option value="Parent">Parent (ወላጅ)</option>
                    <option value="Sibling">Sibling (ወንድም/እህት)</option>
                    <option value="Other">Other (ሌላ)</option>
                  </select>
                </div>

                {!newDep.idExempt ? (
                  <div>
                    <label style={{ fontSize: '0.75rem' }}>Fayda (16 digits) or Birth ID</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="ID number"
                      value={newDep.faydaOrBirthId}
                      onChange={(e) => setNewDep({ ...newDep, faydaOrBirthId: e.target.value })}
                    />
                  </div>
                ) : (
                  <div>
                    <label style={{ fontSize: '0.75rem' }}>Exemption Reason *</label>
                    <select
                      className="form-control form-control-sm"
                      value={newDep.idExemptReason}
                      onChange={(e) => setNewDep({ ...newDep, idExemptReason: e.target.value })}
                    >
                      {EXEMPT_REASON_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label style={{ fontSize: '0.75rem' }}>Gender</label>
                  <select
                    className="form-control form-control-sm"
                    value={newDep.gender}
                    onChange={(e) => setNewDep({ ...newDep, gender: e.target.value })}
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem' }}>Age</label>
                  <input
                    type="number"
                    min="0"
                    max="130"
                    className="form-control form-control-sm"
                    placeholder="Years"
                    value={newDep.age}
                    onChange={(e) => setNewDep({ ...newDep, age: e.target.value })}
                  />
                </div>

                <div>
                  <button
                    type="button"
                    onClick={handleAddDependent}
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%' }}
                  >
                    <Plus size={14} />
                    <span>+ Add Family Member</span>
                  </button>
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ padding: '0.75rem 1.75rem', fontWeight: 700 }}
              disabled={faydaCheck && !faydaCheck.available}
            >
              <CheckCircle size={18} />
              <span>Register Household & Generate Unique Ration ID</span>
            </button>
          </form>
        </div>
      )}

      {/* Module 3: Family Size & Status Updates */}
      {activeTab === 'updates' && (
        <div className="card" style={{ padding: '1.5rem', background: '#fff' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            Household Census & Family Size Updates
          </h3>
          <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '1.5rem' }}>
            Search registered household to add newborn dependents, update marital status, or change contact information.
          </p>

          <div style={{ display: 'flex', gap: '0.5rem', maxWidth: '500px', marginBottom: '1.5rem' }}>
            <input
              type="text"
              className="form-control"
              placeholder="Search by Ration ID, Fayda ID, or Name"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button onClick={handleSearchHousehold} className="btn btn-primary">
              <Search size={16} />
              <span>Search</span>
            </button>
          </div>

          {searchedHousehold && (
            <div style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <h4 style={{ fontSize: '1rem', fontWeight: 800, color: '#1e3a8a', marginBottom: '0.5rem' }}>
                {searchedHousehold.headName} — {searchedHousehold.rationCardId}
              </h4>
              <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '1rem' }}>
                Current Family Size: <strong>{searchedHousehold.familySize} members</strong> • Marital Status: <strong>{searchedHousehold.maritalStatus}</strong>
              </p>

              <div style={{ marginBottom: '1rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, display: 'block', marginBottom: '0.4rem' }}>
                  Registered Dependents:
                </span>
                {searchedHousehold.familyMembers?.map((m, idx) => (
                  <div key={idx} style={{ fontSize: '0.85rem', padding: '0.3rem 0', borderBottom: '1px solid #e2e8f0' }}>
                    • {m.name} ({m.relationship}, {m.age} yrs) —{' '}
                    {m.idExempt ? (
                      <span className="badge badge-warning">Exempt ({m.idExemptReason || 'UNDERAGE_NO_ID'})</span>
                    ) : (
                      <code>{m.faydaOrBirthId}</code>
                    )}
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddDependentToExisting} style={{ borderTop: '1px solid #cbd5e1', paddingTop: '1rem' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.5rem', color: '#1e3a8a' }}>
                  + Add Dependent / Newborn Member
                </div>
                <div style={{ marginBottom: '0.5rem' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: 600, color: '#92400e', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={updateDep.idExempt}
                      onChange={(e) =>
                        setUpdateDep({
                          ...updateDep,
                          idExempt: e.target.checked,
                          faydaOrBirthId: e.target.checked ? '' : updateDep.faydaOrBirthId
                        })
                      }
                    />
                    <span>Special Case: Member unable to get Kebele/National ID (underage / exemption)</span>
                  </label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.5rem', alignItems: 'flex-end' }}>
                  <div>
                    <label style={{ fontSize: '0.75rem' }}>Full Name *</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={updateDep.name}
                      onChange={(e) => setUpdateDep({ ...updateDep, name: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem' }}>Relationship</label>
                    <select
                      className="form-control form-control-sm"
                      value={updateDep.relationship}
                      onChange={(e) => setUpdateDep({ ...updateDep, relationship: e.target.value })}
                    >
                      <option value="Spouse">Spouse</option>
                      <option value="Child">Child</option>
                      <option value="Parent">Parent</option>
                      <option value="Sibling">Sibling</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  {!updateDep.idExempt ? (
                    <div>
                      <label style={{ fontSize: '0.75rem' }}>Fayda / Birth ID *</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={updateDep.faydaOrBirthId}
                        onChange={(e) => setUpdateDep({ ...updateDep, faydaOrBirthId: e.target.value })}
                        required
                      />
                    </div>
                  ) : (
                    <div>
                      <label style={{ fontSize: '0.75rem' }}>Exemption Reason *</label>
                      <select
                        className="form-control form-control-sm"
                        value={updateDep.idExemptReason}
                        onChange={(e) => setUpdateDep({ ...updateDep, idExemptReason: e.target.value })}
                      >
                        {EXEMPT_REASON_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label style={{ fontSize: '0.75rem' }}>Gender</label>
                    <select
                      className="form-control form-control-sm"
                      value={updateDep.gender}
                      onChange={(e) => setUpdateDep({ ...updateDep, gender: e.target.value })}
                    >
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.75rem' }}>Age</label>
                    <input
                      type="number"
                      min="0"
                      max="130"
                      className="form-control form-control-sm"
                      value={updateDep.age}
                      onChange={(e) => setUpdateDep({ ...updateDep, age: e.target.value })}
                    />
                  </div>
                  <div>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={savingUpdate} style={{ width: '100%' }}>
                      {savingUpdate ? 'Saving...' : 'Save Dependent'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Module 4: Booklet Slip Printing */}
      {activeTab === 'slips' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }} className="no-print">
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                {currentLang === 'am' ? 'የሸማቾች ደብተር መለያ ስሊፕ' : 'Physical Paper Booklet ID Slip'}
              </h3>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                {currentLang === 'am'
                  ? 'ተቆርጦ በባህላዊው የወረቀት ደብተር (ደብተር) ውስጥ የሚለጠፍ ይፋዊ ስሊፕ'
                  : 'Official slip ready to be cut out and pasted inside the citizen physical paper booklet'}
              </p>
            </div>

            <button onClick={() => window.print()} className="btn btn-primary">
              <Printer size={16} />
              <span>{currentLang === 'am' ? 'ስሊፕ አትም (Print Slip)' : 'Print Booklet Slip'}</span>
            </button>
          </div>

          {/* Printable Slip Paper */}
          {selectedHouseholdForSlip ? (
            <div
              className="printable-document booklet-slip-paper"
              style={{
                maxWidth: '520px',
                margin: '1.5rem auto',
                padding: '1.5rem',
                border: '2px dashed #1e3a8a',
                background: '#ffffff',
                borderRadius: '8px',
                boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)',
                position: 'relative'
              }}
            >
              {/* Scissors cut banner */}
              <div
                style={{
                  fontSize: '0.72rem',
                  color: '#64748b',
                  textAlign: 'center',
                  borderBottom: '1px dashed #94a3b8',
                  paddingBottom: '0.4rem',
                  marginBottom: '1rem'
                }}
              >
                ✂ ----------------- በዚህ መስመር ቆርጠው በሸማቾች ደብተር ውስጥ ይለጥፉ / Cut & paste inside booklet -----------------
              </div>

              {/* Header */}
              <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: '#1e3a8a' }}>
                  የሰሜን ሸዋ ዞን • የደብረ ብርሃን ከተማ አስተዳደር
                </div>
                <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>
                  የባሶ ቀበሌ ሸማቾች ኅብረት ሥራ ማኅበር መደብር
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Baso Kebele Consumer Cooperative Store
                </div>
              </div>

              {/* Big Ration ID Box */}
              <div
                style={{
                  border: '2px solid #1e3a8a',
                  background: '#f0fdf4',
                  borderRadius: '6px',
                  padding: '0.75rem',
                  textAlign: 'center',
                  marginBottom: '1rem'
                }}
              >
                <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase' }}>
                  Unique Household Ration ID (የደብተር መለያ ቁጥር)
                </div>
                <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#15803d', letterSpacing: '0.05em' }}>
                  {selectedHouseholdForSlip.rationCardId || 'NSZ-W01-K04-000125'}
                </div>
              </div>

              {/* Household Info Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', fontSize: '0.85rem', marginBottom: '1rem' }}>
                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Household Head:</span>
                  <strong>{selectedHouseholdForSlip.headName}</strong>
                </div>

                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>National Fayda ID:</span>
                  <strong>{selectedHouseholdForSlip.faydaId || selectedHouseholdForSlip.idNumber}</strong>
                </div>

                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Village Block (Got):</span>
                  <strong>{selectedHouseholdForSlip.got || 'Got 01 (መሀል ሰፈር)'}</strong>
                </div>

                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Verified Family Size:</span>
                  <strong>{selectedHouseholdForSlip.familySize} Members</strong>
                </div>

                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Phone Number:</span>
                  <strong>{selectedHouseholdForSlip.phone}</strong>
                </div>

                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Issue Date:</span>
                  <strong>
                    {new Date().toLocaleDateString()} • {formatEthiopianDate(new Date(), currentLang)}
                  </strong>
                </div>
              </div>

              {/* Barcode/QR Code style footer */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <QrCode size={36} color="#1e3a8a" />
                  <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                    Digitally Verified<br />Baso Kebele Record Office
                  </div>
                </div>

                <div style={{ textAlign: 'right', fontSize: '0.75rem' }}>
                  <p style={{ margin: 0 }}><strong>የመዝጋቢው ፊርማ፡</strong> ____________</p>
                  <p style={{ margin: 0, color: '#94a3b8' }}>Official Kebele Seal</p>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
              Select a registered household to print their Ration ID slip.
            </div>
          )}
        </div>
      )}

      {/* Module 5: Got Pickup Schedule */}
      {activeTab === 'schedule' && (
        <div className="card" style={{ padding: '1.5rem', background: '#fff' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.25rem' }}>
            Baso Kebele Village Block (Got) Pickup Scheduling
          </h3>
          <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '1.5rem' }}>
            Assign specific distribution dates and morning/afternoon pickup windows to each Got to prevent queue congestion.
          </p>

          <form onSubmit={handleSaveSchedule} style={{ maxWidth: '600px', marginBottom: '1.5rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
              <div className="form-group">
                <label>Select Village Block (Got)</label>
                <select
                  className="form-control"
                  value={scheduleForm.got}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, got: e.target.value })}
                >
                  {currentKebele.gots.map((g, idx) => (
                    <option key={idx} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Pickup Date (ቀን)</label>
                <input
                  type="date"
                  className="form-control"
                  value={scheduleForm.distributionDate}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, distributionDate: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label>Time Slot (የስራ ሰዓት)</label>
                <select
                  className="form-control"
                  value={scheduleForm.timeSlot}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, timeSlot: e.target.value })}
                >
                  <option value="08:30 AM - 12:30 PM">Morning (08:30 AM - 12:30 PM)</option>
                  <option value="01:30 PM - 05:00 PM">Afternoon (01:30 PM - 05:00 PM)</option>
                  <option value="08:30 AM - 05:00 PM">Full Day (08:30 AM - 05:00 PM)</option>
                </select>
              </div>

              <div className="form-group">
                <label>Notes / Priority</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Priority for seniors"
                  value={scheduleForm.notes}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, notes: e.target.value })}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary">
              <Calendar size={16} />
              <span>Publish Got Schedule</span>
            </button>
          </form>

          {/* Schedule Table */}
          <div className="table-responsive">
            <table className="table">
              <thead>
                <tr>
                  <th>Village Block (Got)</th>
                  <th>Distribution Date</th>
                  <th>Time Slot</th>
                  <th>Notes</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {schedules.map((s, idx) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 700 }}>{s.got}</td>
                    <td>{new Date(s.distributionDate).toLocaleDateString()}</td>
                    <td>{s.timeSlot}</td>
                    <td>{s.notes || '-'}</td>
                    <td>
                      <span className={`badge ${s.status === 'active_today' ? 'badge-success' : 'badge-info'}`}>
                        {s.status === 'active_today' ? 'ACTIVE TODAY' : 'Scheduled'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
