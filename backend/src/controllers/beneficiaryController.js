const Beneficiary = require('../models/Beneficiary');
const Location = require('../models/Location');
const Counter = require('../models/Counter');
const Distribution = require('../models/Distribution');
const { successResponse, errorResponse } = require('../utils/response');
const { getAccessibleLocationIds, canAccessLocation } = require('../utils/locationScope');
const { logAudit } = require('../middleware/audit');
const { notifyUsers, resolveNotificationsForRef } = require('../utils/notify');
const {
  escapeRegex,
  HOUSEHOLD_PHONE_REGEX,
  normalizeHouseholdPhone
} = require('../validators/common');

const normalizeIdKey = (idValue) => String(idValue || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();

const computeAgeFromDob = (dob, fallbackAge = 0) => {
  if (!dob) return Number(fallbackAge || 0);
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return Number(fallbackAge || 0);
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) {
    age--;
  }
  return Math.max(0, age);
};

/**
 * BR-08: Checks ID uniqueness across household heads and ACTIVE family members.
 * - Fayda IDs: system-wide check on the 16-digit number.
 * - Kebele (or any non-Fayda) IDs: duplicate only when idType, normalized ID number, and issuing kebeleId all match.
 * Removed members (e.g. marriage/left) are excluded so they can join another household.
 */
const checkGlobalIdCollision = async (
  idValue,
  excludeHouseholdId = null,
  { idType = null, kebeleId = null, issuingKebeleId = null } = {}
) => {
  if (!idValue) return null;
  const cleanId = idValue.trim().toUpperCase();
  const normId = normalizeIdKey(idValue);
  const effectiveIdType = idType ? String(idType).trim().toLowerCase() : 'fayda';
  const targetIssuingKebeleId = issuingKebeleId || kebeleId || null;

  // 1. Check Household Head IDs
  let headMatch = null;
  if (effectiveIdType === 'fayda') {
    headMatch = await Beneficiary.findOne({
      _id: { $ne: excludeHouseholdId },
      $or: [
        { faydaId: cleanId },
        { idNumber: cleanId },
        ...(normId ? [{ normalizedId: normId }] : [])
      ]
    }).populate('kebeleId woredaId');
  } else if (targetIssuingKebeleId) {
    headMatch = await Beneficiary.findOne({
      _id: { $ne: excludeHouseholdId },
      idType: effectiveIdType,
      $and: [
        {
          $or: [
            ...(normId ? [{ normalizedId: normId }] : []),
            { idNumber: cleanId }
          ]
        },
        {
          $or: [
            { issuingKebeleId: targetIssuingKebeleId },
            { issuingKebeleId: null, kebeleId: targetIssuingKebeleId },
            { issuingKebeleId: { $exists: false }, kebeleId: targetIssuingKebeleId }
          ]
        }
      ]
    }).populate('kebeleId woredaId');
  }

  if (headMatch) {
    return {
      type: 'HEAD_COLLISION',
      id: cleanId,
      headName: headMatch.headName,
      rationCardId: headMatch.rationCardId,
      kebeleName: headMatch.kebeleId ? headMatch.kebeleId.name : 'Unknown Kebele',
      kebeleCode: headMatch.kebeleId ? headMatch.kebeleId.code : 'Unknown',
      woredaName: headMatch.woredaId ? headMatch.woredaId.name : 'Unknown Woreda'
    };
  }

  // 2. Check ACTIVE family members across all households
  const depOrConditions = [{ 'familyMembers.faydaOrBirthId': cleanId }];
  if (normId && normId !== cleanId) {
    const spacedRegex = new RegExp(`^${normId.split('').join('[^A-Z0-9]*')}$`, 'i');
    depOrConditions.push({ 'familyMembers.faydaOrBirthId': spacedRegex });
  }

  const depMatches = await Beneficiary.find({
    _id: { $ne: excludeHouseholdId },
    $or: depOrConditions
  }).populate('kebeleId woredaId');

  for (const depMatch of depMatches) {
    const activeMember = (depMatch.familyMembers || []).find(
      m =>
        m.status !== 'removed' &&
        m.faydaOrBirthId &&
        normalizeIdKey(m.faydaOrBirthId) === normId
    );
    if (activeMember) {
      return {
        type: 'DEPENDENT_COLLISION',
        id: cleanId,
        memberName: activeMember.name,
        headName: depMatch.headName,
        rationCardId: depMatch.rationCardId,
        kebeleName: depMatch.kebeleId ? depMatch.kebeleId.name : 'Unknown Kebele',
        kebeleCode: depMatch.kebeleId ? depMatch.kebeleId.code : 'Unknown',
        woredaName: depMatch.woredaId ? depMatch.woredaId.name : 'Unknown Woreda'
      };
    }
  }

  return null;
};

const getBeneficiaries = async (req, res) => {
  try {
    const { kebeleId, woredaId, status, search, got } = req.query;
    const filter = {};

    const accessible = await getAccessibleLocationIds(req.user);
    if (kebeleId) {
      if (accessible && !accessible.some(id => id.toString() === kebeleId.toString())) {
        return errorResponse(res, 'Access denied for this Kebele households', 403);
      }
      filter.kebeleId = kebeleId;
    } else if (woredaId) {
      if (accessible && !accessible.some(id => id.toString() === woredaId.toString())) {
        return errorResponse(res, 'Access denied for this Woreda households', 403);
      }
      filter.woredaId = woredaId;
    } else if (accessible) {
      filter.$or = [
        { kebeleId: { $in: accessible } },
        { woredaId: { $in: accessible } }
      ];
    }

    if (status) filter.status = status;
    if (got) filter.got = got;

    if (search) {
      const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
      const searchCond = [
        { headName: searchRegex },
        { faydaId: searchRegex },
        { idNumber: searchRegex },
        { rationCardId: searchRegex },
        { phone: searchRegex }
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
        delete filter.$or;
      } else {
        filter.$or = searchCond;
      }
    }

    const beneficiaries = await Beneficiary.find(filter)
      .populate('kebeleId', 'name nameAm code gots')
      .populate('woredaId', 'name nameAm code')
      .populate('registeredBy', 'fullName username')
      .populate('verifiedBy', 'fullName username')
      .populate('transferHistory.fromKebeleId', 'name nameAm code')
      .populate('transferHistory.toKebeleId', 'name nameAm code')
      .sort({ createdAt: -1 });

    return successResponse(res, beneficiaries, 'Beneficiaries retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch beneficiaries', 500);
  }
};

const getBeneficiaryById = async (req, res) => {
  try {
    const beneficiary = await Beneficiary.findById(req.params.id)
      .populate('kebeleId')
      .populate('woredaId')
      .populate('registeredBy', 'fullName username')
      .populate('verifiedBy', 'fullName username');

    if (!beneficiary) {
      return errorResponse(res, 'Beneficiary not found', 404);
    }

    const allowed = await canAccessLocation(req.user, [
      beneficiary.kebeleId?._id || beneficiary.kebeleId,
      beneficiary.woredaId?._id || beneficiary.woredaId
    ]);
    if (!allowed) {
      return errorResponse(res, 'Access denied for this household record', 403);
    }

    return successResponse(res, beneficiary, 'Beneficiary retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch beneficiary', 500);
  }
};

const checkIdAvailability = async (req, res) => {
  try {
    const { idNumber, faydaId, idType, kebeleId, excludeId } = req.query;
    const targetId = faydaId || idNumber;
    if (!targetId) {
      return errorResponse(res, 'ID number or Fayda ID is required', 400);
    }

    const callerKebeleId =
      req.user?.locationId?.type === 'kebele'
        ? req.user.locationId._id || req.user.locationId
        : null;
    const resolvedKebeleId = kebeleId || callerKebeleId;
    const resolvedIdType = idType ? String(idType).trim().toLowerCase() : 'fayda';

    const collision = await checkGlobalIdCollision(targetId, excludeId || null, {
      idType: resolvedIdType,
      kebeleId: resolvedKebeleId
    });

    if (collision) {
      const msg =
        collision.type === 'HEAD_COLLISION'
          ? `ID (${collision.id}) is already registered as Household Head to "${collision.headName}" [Ration ID: ${collision.rationCardId || 'N/A'}] in ${collision.kebeleName} (${collision.kebeleCode}), Woreda: ${collision.woredaName}.`
          : `ID (${collision.id}) is already active as a dependent ("${collision.memberName}") under Household Head "${collision.headName}" [Ration ID: ${collision.rationCardId || 'N/A'}] in ${collision.kebeleName} (${collision.kebeleCode}), Woreda: ${collision.woredaName}.`;

      return successResponse(res, {
        available: false,
        collision,
        message: msg
      });
    }

    return successResponse(res, {
      available: true,
      message:
        resolvedIdType === 'fayda'
          ? 'ID number is available across North Shewa Zone'
          : 'Kebele ID number is available in this Kebele'
    });
  } catch (err) {
    return errorResponse(res, 'Failed to check ID availability', 500);
  }
};

/**
 * W3 Step 1: Kebele Officer registers household -> status starts as 'registered', notifies Woreda Officer.
 */
const registerBeneficiary = async (req, res) => {
  try {
    const {
      headName,
      gender,
      maritalStatus,
      idType,
      idNumber,
      faydaId,
      phone,
      got,
      houseNumber,
      address,
      kebeleId: bodyKebeleId,
      familyMembers = []
    } = req.body;

    const callerKebeleId = req.user?.locationId ? (req.user.locationId._id || req.user.locationId) : null;
    const kebeleId = bodyKebeleId || callerKebeleId;
    const primaryFayda = (faydaId || idNumber || '').trim();

    if (!headName || !gender || !primaryFayda || !phone || !kebeleId) {
      return errorResponse(
        res,
        'Household head name, gender, Fayda/National ID, phone number, and Kebele office are required',
        400
      );
    }

    const normalizedIdType = idType ? String(idType).trim().toLowerCase() : 'fayda';
    const isFayda = normalizedIdType === 'fayda';
    if (isFayda && !/^\d{16}$/.test(primaryFayda)) {
      return errorResponse(
        res,
        'Ethiopian National ID (Fayda / ፋይዳ) must consist of exactly 16 numeric digits (e.g. 1234567890123456).',
        400
      );
    }
    if (isFayda && /^\d+$/.test(primaryFayda) && primaryFayda.length !== 16) {
      return errorResponse(
        res,
        'Ethiopian National ID (Fayda / ፋይዳ) must consist of exactly 16 numeric digits (e.g. 1234567890123456).',
        400
      );
    }

    const rawPhone = String(phone || '').trim();
    if (!HOUSEHOLD_PHONE_REGEX.test(rawPhone)) {
      return errorResponse(
        res,
        'Household phone number must be exactly 10 digits starting with 09 or 07 (e.g. 0911223344).',
        400
      );
    }
    const cleanPhone = normalizeHouseholdPhone(rawPhone);

    const existingPhone = await Beneficiary.findOne({ phone: cleanPhone })
      .populate('kebeleId', 'name code')
      .lean();
    if (existingPhone) {
      return errorResponse(
        res,
        `Duplicate registration blocked: Phone number ${cleanPhone} is already registered under household "${existingPhone.headName}" (${existingPhone.kebeleId?.name || 'another Kebele'}).`,
        409
      );
    }

    // 1. Unique ID check (BR-08: Fayda system-wide; Kebele/non-Fayda scoped to idType + normalizedId + issuing kebeleId)
    const headCollision = await checkGlobalIdCollision(primaryFayda, null, {
      idType: normalizedIdType,
      kebeleId
    });
    if (headCollision) {
      await logAudit(req, 'FRAUD_DUPLICATE_HEAD_BLOCKED', 'Beneficiary', null, {
        attemptedFayda: primaryFayda,
        attemptedName: headName,
        collision: headCollision
      });

      return errorResponse(
        res,
        `Duplicate registration blocked: ID ${primaryFayda} is already active in ${headCollision.kebeleName} (${headCollision.kebeleCode}), Woreda: ${headCollision.woredaName} under Household Head "${headCollision.headName}".`,
        409
      );
    }

    // 2. Validate Family Members (optional member ID, unique across system if provided)
    const seenDepIds = new Set([normalizeIdKey(primaryFayda)]);
    const sanitizedFamilyMembers = [];

    for (let i = 0; i < familyMembers.length; i++) {
      const dep = familyMembers[i];
      if (!dep.name) {
        return errorResponse(res, `Dependent #${i + 1} requires a valid name.`, 400);
      }

      const depAge = computeAgeFromDob(dep.dateOfBirth, dep.age);

      if (dep.idExempt || !dep.faydaOrBirthId) {
        const exemptReason = dep.idExemptReason || (depAge < 18 ? 'UNDERAGE_NO_ID' : '');
        if (dep.idExempt === false && !dep.faydaOrBirthId) {
          return errorResponse(
            res,
            `Dependent #${i + 1} requires a Fayda / Birth Certificate ID (or mark as underage/special-case ID exempt).`,
            400
          );
        }
        if (!exemptReason) {
          return errorResponse(
            res,
            `Dependent #${i + 1} ("${dep.name}") requires an exemption reason when no ID is provided.`,
            400
          );
        }
        sanitizedFamilyMembers.push({
          name: dep.name.trim(),
          relationship: dep.relationship || 'Child',
          age: depAge,
          dateOfBirth: dep.dateOfBirth || null,
          gender: dep.gender || 'male',
          idExempt: true,
          idExemptReason: exemptReason,
          status: 'active'
        });
        continue;
      }

      const cleanDepId = dep.faydaOrBirthId.trim().toUpperCase();
      const normDepId = normalizeIdKey(cleanDepId);

      if (seenDepIds.has(normDepId)) {
        return errorResponse(
          res,
          `Duplicate ID within this registration: ID ${cleanDepId} appears more than once in the household form.`,
          400
        );
      }
      seenDepIds.add(normDepId);

      const depCollision = await checkGlobalIdCollision(cleanDepId);
      if (depCollision) {
        await logAudit(req, 'FRAUD_DUPLICATE_DEPENDENT_BLOCKED', 'Beneficiary', null, {
          dependentName: dep.name,
          attemptedId: cleanDepId,
          collision: depCollision
        });

        return errorResponse(
          res,
          `Duplicate dependent registration blocked: ID ${cleanDepId} for "${dep.name}" is already registered in ${depCollision.kebeleName} (${depCollision.kebeleCode}), Woreda: ${depCollision.woredaName} under household head "${depCollision.headName}".`,
          409
        );
      }

      sanitizedFamilyMembers.push({
        name: dep.name.trim(),
        relationship: dep.relationship || 'Child',
        faydaOrBirthId: cleanDepId,
        age: depAge,
        dateOfBirth: dep.dateOfBirth || null,
        gender: dep.gender || 'male',
        idExempt: false,
        idExemptReason: '',
        status: 'active'
      });
    }

    // 3. Resolve Kebele & verify caller belongs to this Kebele
    const kebele = await Location.findById(kebeleId);
    if (!kebele || kebele.type !== 'kebele') {
      return errorResponse(res, 'Invalid Kebele office selected', 400);
    }
    if (!callerKebeleId || callerKebeleId.toString() !== kebele._id.toString()) {
      return errorResponse(res, 'Access denied: Kebele Officer can only register households in their own Kebele', 403);
    }
    const woredaId = kebele.parentId;

    // 4. BR-08 Soft Warning: Matching headName + phone in the same Kebele gives a warning, allowed
    const sameKebeleMatch = await Beneficiary.findOne({
      kebeleId: kebele._id,
      headName: new RegExp(`^${escapeRegex(headName.trim())}$`, 'i'),
      phone: cleanPhone
    });
    const phoneMatch = !sameKebeleMatch
      ? await Beneficiary.findOne({ kebeleId: kebele._id, phone: cleanPhone })
      : null;

    let warning = null;
    if (sameKebeleMatch) {
      warning = `Warning: A household with matching name "${sameKebeleMatch.headName}" and phone "${cleanPhone}" is already registered in ${kebele.name} (Ration ID: ${sameKebeleMatch.rationCardId}).`;
    } else if (phoneMatch) {
      warning = `Warning: Phone number "${cleanPhone}" is already associated with household "${phoneMatch.headName}" in ${kebele.name}.`;
    }

    const activeMembers = sanitizedFamilyMembers.filter(m => m.status !== 'removed');
    const calculatedFamilySize = activeMembers.length > 0
      ? 1 + activeMembers.length
      : (Number(req.body.familySize) || 1);

    if (
      activeMembers.length > 0 &&
      req.body.familySize !== undefined &&
      Number(req.body.familySize) !== 1 + activeMembers.length
    ) {
      return errorResponse(
        res,
        `Family size (${req.body.familySize}) must equal 1 + number of active members (${1 + activeMembers.length})`,
        400
      );
    }

    const kebeleCode = kebele.code.replace(/[^A-Z0-9-]/gi, '').toUpperCase();
    const seq = await Counter.getNextSequence(`RATION-${kebeleCode}`);
    const rationCardId = `${kebeleCode}-${String(seq).padStart(6, '0')}`;

    // W3 Step 1 & BR-11: New household starts as 'registered' — must be verified by Woreda Officer
    const beneficiary = await Beneficiary.create({
      rationCardId,
      ...(isFayda ? { faydaId: primaryFayda } : {}),
      idNumber: primaryFayda,
      normalizedId: normalizeIdKey(primaryFayda),
      idType: isFayda ? 'fayda' : normalizedIdType,
      headName: headName.trim(),
      gender,
      maritalStatus: maritalStatus || 'Married',
      phone: cleanPhone,
      got: got || (kebele.gots && kebele.gots[0]) || 'Got 01',
      houseNumber: houseNumber ? houseNumber.trim() : '',
      address: address ? address.trim() : '',
      kebeleId: kebele._id,
      issuingKebeleId: kebele._id,
      woredaId,
      familyMembers: sanitizedFamilyMembers,
      familySize: calculatedFamilySize,
      status: 'registered',
      registeredBy: req.user._id,
      verifiedBy: null,
      verifiedAt: null
    });

    await Location.findByIdAndUpdate(kebele._id, {
      $inc: { householdCount: 1, population: calculatedFamilySize }
    });
    if (woredaId) {
      await Location.findByIdAndUpdate(woredaId, {
        $inc: { householdCount: 1, population: calculatedFamilySize }
      });
    }

    // Notify Woreda Officer for verification (Section 8)
    if (woredaId) {
      await notifyUsers({
        locationId: woredaId,
        roles: ['woreda_officer'],
        category: 'workflow',
        type: 'household_registered',
        refType: 'Beneficiary',
        refId: beneficiary._id,
        message: `New household "${beneficiary.headName}" (${beneficiary.rationCardId}) registered in ${kebele.name} and awaiting Woreda verification.`
      });
    }

    await logAudit(req, 'BENEFICIARY_REGISTER', 'Beneficiary', beneficiary._id, {
      headName: beneficiary.headName,
      rationCardId: beneficiary.rationCardId,
      faydaId: beneficiary.faydaId,
      kebeleCode,
      familySize: calculatedFamilySize
    });

    return successResponse(
      res,
      { beneficiary, warning },
      'Household registered and submitted to Woreda Officer for verification',
      201
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to register beneficiary', 500);
  }
};

/**
 * W3 Step 3: Kebele Officer corrects a returned household registration and resubmits -> 'registered'.
 */
const resubmitBeneficiary = async (req, res) => {
  try {
    const beneficiary = await Beneficiary.findById(req.params.id);
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    const canModify = await canAccessLocation(req.user, beneficiary.kebeleId);
    if (!canModify) {
      return errorResponse(res, 'Access denied for this household record', 403);
    }

    if (beneficiary.status !== 'returned') {
      return errorResponse(res, `Only 'returned' households can be resubmitted (current: ${beneficiary.status})`, 400);
    }

    const { headName, phone, got, houseNumber, address, maritalStatus } = req.body;
    if (headName) beneficiary.headName = headName.trim();
    if (phone) {
      const rawPhone = String(phone || '').trim();
      if (!HOUSEHOLD_PHONE_REGEX.test(rawPhone)) {
        return errorResponse(
          res,
          'Household phone number must be exactly 10 digits starting with 09 or 07 (e.g. 0911223344).',
          400
        );
      }
      const cleanPhone = normalizeHouseholdPhone(rawPhone);
      const existingPhone = await Beneficiary.findOne({
        phone: cleanPhone,
        _id: { $ne: beneficiary._id }
      }).lean();
      if (existingPhone) {
        return errorResponse(
          res,
          `Duplicate phone number blocked: ${cleanPhone} is already registered under household "${existingPhone.headName}".`,
          409
        );
      }
      beneficiary.phone = cleanPhone;
    }
    if (got) beneficiary.got = got.trim();
    if (houseNumber !== undefined) beneficiary.houseNumber = houseNumber.trim();
    if (address !== undefined) beneficiary.address = address.trim();
    if (maritalStatus) beneficiary.maritalStatus = maritalStatus;

    beneficiary.status = 'registered';
    beneficiary.returnReason = '';
    await beneficiary.save();

    if (beneficiary.woredaId) {
      await notifyUsers({
        locationId: beneficiary.woredaId,
        roles: ['woreda_officer'],
        category: 'workflow',
        type: 'household_registered',
        refType: 'Beneficiary',
        refId: beneficiary._id,
        message: `Household "${beneficiary.headName}" (${beneficiary.rationCardId}) was corrected by Kebele Officer and resubmitted for verification.`
      });
    }

    await logAudit(req, 'BENEFICIARY_RESUBMIT', 'Beneficiary', beneficiary._id, {
      rationCardId: beneficiary.rationCardId
    });

    return successResponse(res, beneficiary, 'Household corrected and resubmitted for Woreda verification');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to resubmit household', 500);
  }
};

/**
 * Section 4.4 & Defense Plan Section 2:
 * - Adding a member to a verified household sends it back to 'registered' for Woreda re-verification.
 * - Removing a member applies immediately without triggering re-verification.
 */
const updateFamilyMembers = async (req, res) => {
  try {
    const { id } = req.params;
    const { familyMembers = [], maritalStatus, phone, got, houseNumber } = req.body;

    const beneficiary = await Beneficiary.findById(id);
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    const canModify = await canAccessLocation(req.user, beneficiary.kebeleId);
    if (!canModify) {
      return errorResponse(res, 'Access denied for this household record', 403);
    }

    const primaryFayda = beneficiary.faydaId || beneficiary.idNumber;
    const seenDepIds = new Set([normalizeIdKey(primaryFayda)]);
    const sanitizedFamilyMembers = [];

    for (let i = 0; i < familyMembers.length; i++) {
      const dep = familyMembers[i];
      if (!dep.name) {
        return errorResponse(res, `Dependent #${i + 1} requires a valid name.`, 400);
      }

      const memberStatus = dep.status === 'removed' ? 'removed' : 'active';
      const depAge = computeAgeFromDob(dep.dateOfBirth, dep.age);

      if (memberStatus === 'removed') {
        sanitizedFamilyMembers.push({
          name: dep.name.trim(),
          relationship: dep.relationship || 'Child',
          faydaOrBirthId: dep.faydaOrBirthId ? dep.faydaOrBirthId.trim().toUpperCase() : undefined,
          age: depAge,
          dateOfBirth: dep.dateOfBirth || null,
          gender: dep.gender || 'male',
          idExempt: !!dep.idExempt,
          idExemptReason: dep.idExemptReason || '',
          status: 'removed',
          removedReason: dep.removedReason || 'Removed',
          removedAt: dep.removedAt || new Date()
        });
        continue;
      }

      if (dep.idExempt || !dep.faydaOrBirthId) {
        const exemptReason = dep.idExemptReason || (depAge < 18 ? 'UNDERAGE_NO_ID' : '');
        if (!dep.idExempt && !dep.faydaOrBirthId) {
          return errorResponse(
            res,
            `Dependent #${i + 1} requires a Fayda / Birth Certificate ID (or mark as underage/special-case ID exempt).`,
            400
          );
        }
        if (!exemptReason) {
          return errorResponse(
            res,
            `Dependent #${i + 1} ("${dep.name}") requires an exemption reason when no ID is provided.`,
            400
          );
        }
        sanitizedFamilyMembers.push({
          name: dep.name.trim(),
          relationship: dep.relationship || 'Child',
          age: depAge,
          dateOfBirth: dep.dateOfBirth || null,
          gender: dep.gender || 'male',
          idExempt: true,
          idExemptReason: exemptReason,
          status: 'active'
        });
        continue;
      }

      const cleanDepId = dep.faydaOrBirthId.trim().toUpperCase();
      const normDepId = normalizeIdKey(cleanDepId);

      if (seenDepIds.has(normDepId)) {
        return errorResponse(res, `Duplicate ID ${cleanDepId} within the household members list.`, 400);
      }
      seenDepIds.add(normDepId);

      const collision = await checkGlobalIdCollision(cleanDepId, beneficiary._id);
      if (collision) {
        return errorResponse(
          res,
          `ID collision for "${dep.name}": ID ${cleanDepId} is already active in ${collision.kebeleName} under household head "${collision.headName}".`,
          409
        );
      }

      sanitizedFamilyMembers.push({
        name: dep.name.trim(),
        relationship: dep.relationship || 'Child',
        faydaOrBirthId: cleanDepId,
        age: depAge,
        dateOfBirth: dep.dateOfBirth || null,
        gender: dep.gender || 'male',
        idExempt: false,
        idExemptReason: '',
        status: 'active'
      });
    }

    const oldActiveCount = (beneficiary.familyMembers || []).filter(m => m.status !== 'removed').length;
    const newActiveCount = sanitizedFamilyMembers.filter(m => m.status !== 'removed').length;
    const oldFamilySize = beneficiary.familySize;
    const newFamilySize = 1 + newActiveCount;
    const diff = newFamilySize - oldFamilySize;

    const memberAdded = newActiveCount > oldActiveCount;
    let triggeredReverification = false;

    beneficiary.familyMembers = sanitizedFamilyMembers;
    beneficiary.familySize = newFamilySize;
    if (maritalStatus) beneficiary.maritalStatus = maritalStatus;
    if (phone) {
      const rawPhone = String(phone || '').trim();
      if (!HOUSEHOLD_PHONE_REGEX.test(rawPhone)) {
        return errorResponse(
          res,
          'Household phone number must be exactly 10 digits starting with 09 or 07 (e.g. 0911223344).',
          400
        );
      }
      const cleanPhone = normalizeHouseholdPhone(rawPhone);
      const existingPhone = await Beneficiary.findOne({
        phone: cleanPhone,
        _id: { $ne: beneficiary._id }
      }).lean();
      if (existingPhone) {
        return errorResponse(
          res,
          `Duplicate phone number blocked: ${cleanPhone} is already registered under household "${existingPhone.headName}".`,
          409
        );
      }
      beneficiary.phone = cleanPhone;
    }
    if (got) beneficiary.got = got.trim();
    if (houseNumber !== undefined) beneficiary.houseNumber = houseNumber.trim();

    if (memberAdded && beneficiary.status === 'verified') {
      beneficiary.status = 'registered';
      beneficiary.verifiedBy = null;
      beneficiary.verifiedAt = null;
      triggeredReverification = true;
    }

    await beneficiary.save();

    if (diff !== 0) {
      await Location.findByIdAndUpdate(beneficiary.kebeleId, { $inc: { population: diff } });
      await Location.findByIdAndUpdate(beneficiary.woredaId, { $inc: { population: diff } });
    }

    if (triggeredReverification && beneficiary.woredaId) {
      await notifyUsers({
        locationId: beneficiary.woredaId,
        roles: ['woreda_officer'],
        category: 'workflow',
        type: 'household_registered',
        refType: 'Beneficiary',
        refId: beneficiary._id,
        message: `Household "${beneficiary.headName}" (${beneficiary.rationCardId}) added a family member and requires Woreda re-verification.`
      });
    }

    await logAudit(req, 'BENEFICIARY_FAMILY_UPDATE', 'Beneficiary', beneficiary._id, {
      rationCardId: beneficiary.rationCardId,
      oldFamilySize,
      newFamilySize,
      triggeredReverification
    });

    return successResponse(
      res,
      beneficiary,
      triggeredReverification
        ? 'Member added: household returned to Registered status for Woreda re-verification'
        : 'Household family members updated successfully'
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to update family members', 500);
  }
};

/**
 * Real-life case: Death or Marriage/Member Leaves -> mark member removed with reason, applies immediately.
 */
const removeFamilyMember = async (req, res) => {
  try {
    const { id, memberId } = req.params;
    const { reason } = req.body;

    const beneficiary = await Beneficiary.findById(id);
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    const canModify = await canAccessLocation(req.user, beneficiary.kebeleId);
    if (!canModify) {
      return errorResponse(res, 'Access denied for this household record', 403);
    }

    const member = (beneficiary.familyMembers || []).find(
      m => m._id && m._id.toString() === memberId.toString()
    );
    if (!member) {
      return errorResponse(res, 'Family member not found in this household', 404);
    }
    if (member.status === 'removed') {
      return errorResponse(res, 'Family member has already been removed', 400);
    }

    member.status = 'removed';
    member.removedReason = reason.trim();
    member.removedAt = new Date();

    const oldFamilySize = beneficiary.familySize;
    const activeMembers = beneficiary.familyMembers.filter(m => m.status !== 'removed');
    beneficiary.familySize = 1 + activeMembers.length;
    const diff = beneficiary.familySize - oldFamilySize;

    await beneficiary.save();

    if (diff !== 0) {
      await Location.findByIdAndUpdate(beneficiary.kebeleId, { $inc: { population: diff } });
      await Location.findByIdAndUpdate(beneficiary.woredaId, { $inc: { population: diff } });
    }

    await logAudit(req, 'BENEFICIARY_MEMBER_REMOVED', 'Beneficiary', beneficiary._id, {
      rationCardId: beneficiary.rationCardId,
      memberName: member.name,
      reason: member.removedReason,
      newFamilySize: beneficiary.familySize
    });

    return successResponse(res, beneficiary, `Member "${member.name}" removed (${member.removedReason}). Applies immediately.`);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to remove family member', 500);
  }
};

/**
 * Real-life case: Head of household dies -> reassign head to an existing active adult member, triggers re-verification.
 */
const reassignHead = async (req, res) => {
  try {
    const { id } = req.params;
    const { newHeadMemberId, reason = 'Head of household deceased', newHeadIdNumber, idType } = req.body;

    const beneficiary = await Beneficiary.findById(id);
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    const canModify = await canAccessLocation(req.user, beneficiary.kebeleId);
    if (!canModify) {
      return errorResponse(res, 'Access denied for this household record', 403);
    }

    const newHead = (beneficiary.familyMembers || []).find(
      m => m._id && m._id.toString() === newHeadMemberId.toString() && m.status !== 'removed'
    );
    if (!newHead) {
      return errorResponse(res, 'Selected active household member not found', 404);
    }

    const age = computeAgeFromDob(newHead.dateOfBirth, newHead.age);
    if (age < 18) {
      return errorResponse(res, 'New household head must be an adult (18 years or older)', 400);
    }

    const candidateId = (newHeadIdNumber || newHead.faydaOrBirthId || '').trim().toUpperCase();
    if (!candidateId) {
      return errorResponse(res, 'A valid ID number is required for the new household head', 400);
    }

    const resolvedHeadIdType = idType
      ? String(idType).trim().toLowerCase()
      : /^\d{16}$/.test(candidateId)
      ? 'fayda'
      : 'kebele';
    const collision = await checkGlobalIdCollision(candidateId, beneficiary._id, {
      idType: resolvedHeadIdType,
      kebeleId: beneficiary.kebeleId
    });
    if (collision) {
      return errorResponse(res, `ID ${candidateId} is already active in another household`, 409);
    }

    const oldHeadName = beneficiary.headName;
    beneficiary.headName = newHead.name;
    beneficiary.gender = newHead.gender || beneficiary.gender;
    beneficiary.idType = resolvedHeadIdType;
    if (resolvedHeadIdType === 'fayda') {
      beneficiary.faydaId = candidateId;
    } else {
      beneficiary.faydaId = undefined;
      beneficiary.issuingKebeleId = beneficiary.kebeleId;
    }
    beneficiary.idNumber = candidateId;
    beneficiary.normalizedId = normalizeIdKey(candidateId);

    // Mark promoted member entry as removed from dependents list so they are not double-counted
    newHead.status = 'removed';
    newHead.removedReason = `Promoted to household head (${reason})`;
    newHead.removedAt = new Date();

    const oldSize = beneficiary.familySize;
    const remainingActive = beneficiary.familyMembers.filter(m => m.status !== 'removed');
    beneficiary.familySize = 1 + remainingActive.length;
    const diff = beneficiary.familySize - oldSize;

    // Trigger Woreda re-verification
    beneficiary.status = 'registered';
    beneficiary.verifiedBy = null;
    beneficiary.verifiedAt = null;
    await beneficiary.save();

    if (diff !== 0) {
      await Location.findByIdAndUpdate(beneficiary.kebeleId, { $inc: { population: diff } });
      await Location.findByIdAndUpdate(beneficiary.woredaId, { $inc: { population: diff } });
    }

    if (beneficiary.woredaId) {
      await notifyUsers({
        locationId: beneficiary.woredaId,
        roles: ['woreda_officer'],
        category: 'workflow',
        type: 'household_registered',
        refType: 'Beneficiary',
        refId: beneficiary._id,
        message: `Household head reassigned from "${oldHeadName}" to "${beneficiary.headName}" (${beneficiary.rationCardId}). Requires Woreda re-verification.`
      });
    }

    await logAudit(req, 'BENEFICIARY_HEAD_REASSIGNED', 'Beneficiary', beneficiary._id, {
      oldHeadName,
      newHeadName: beneficiary.headName,
      reason
    });

    return successResponse(res, beneficiary, 'Household head reassigned and sent for Woreda re-verification');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to reassign household head', 500);
  }
};

/**
 * W3 Step 2 & BR-11: Only Woreda Officer verifies a registered household.
 */
const verifyBeneficiary = async (req, res) => {
  try {
    const beneficiary = await Beneficiary.findById(req.params.id);
    if (!beneficiary) {
      return errorResponse(res, 'Beneficiary not found', 404);
    }

    const canVerify = await canAccessLocation(req.user, beneficiary.kebeleId);
    if (!canVerify) {
      return errorResponse(res, 'Access denied: household is outside your Woreda jurisdiction', 403);
    }

    if (beneficiary.status === 'suspended') {
      return errorResponse(res, 'Cannot verify a suspended household. Reinstate it first.', 400);
    }

    beneficiary.status = 'verified';
    beneficiary.returnReason = '';
    beneficiary.verifiedBy = req.user._id;
    beneficiary.verifiedAt = new Date();
    await beneficiary.save();

    await resolveNotificationsForRef({ refType: 'Beneficiary', refId: beneficiary._id });

    await notifyUsers({
      userIds: [beneficiary.registeredBy],
      locationId: beneficiary.kebeleId,
      roles: ['kebele_officer'],
      category: 'workflow',
      type: 'household_verified',
      refType: 'Beneficiary',
      refId: beneficiary._id,
      message: `Household "${beneficiary.headName}" (${beneficiary.rationCardId}) has been verified by the Woreda Officer.`
    });

    await logAudit(req, 'BENEFICIARY_VERIFY', 'Beneficiary', beneficiary._id, {
      headName: beneficiary.headName,
      rationCardId: beneficiary.rationCardId
    });

    return successResponse(res, beneficiary, 'Beneficiary verified successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to verify beneficiary', 500);
  }
};

/**
 * Batch verification of registered households by Woreda Officer (BR-11).
 * Preserves separation of duties while allowing 100-1000 households to be approved in one batch.
 */
const bulkVerifyBeneficiaries = async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.beneficiaryIds) ? req.body.beneficiaryIds : [];
    const uniqueIds = [...new Set(rawIds.map(id => String(id).trim()).filter(Boolean))];
    if (uniqueIds.length === 0) {
      return errorResponse(res, 'Select at least one household to verify', 400);
    }
    if (uniqueIds.length > 1000) {
      return errorResponse(res, 'Maximum 1000 households can be verified per batch', 400);
    }

    const accessible = await getAccessibleLocationIds(req.user);
    const accessibleSet = accessible ? new Set(accessible.map(id => id.toString())) : null;

    const households = await Beneficiary.find({ _id: { $in: uniqueIds } });
    if (households.length === 0) {
      return errorResponse(res, 'No matching households found', 404);
    }

    if (accessibleSet) {
      const hasOutOfScope = households.some(
        h => !h.kebeleId || !accessibleSet.has(h.kebeleId.toString())
      );
      if (hasOutOfScope) {
        return errorResponse(
          res,
          'Access denied: one or more selected households are outside your Woreda jurisdiction',
          403
        );
      }
    }

    const eligible = households.filter(h => h.status === 'registered');
    const skippedCount = households.length - eligible.length;

    if (eligible.length === 0) {
      return errorResponse(
        res,
        'No pending (registered) households in selection. Only registered households can be verified.',
        400
      );
    }

    const eligibleIds = eligible.map(h => h._id);
    const now = new Date();

    await Beneficiary.updateMany(
      { _id: { $in: eligibleIds }, status: 'registered' },
      {
        $set: {
          status: 'verified',
          returnReason: '',
          verifiedBy: req.user._id,
          verifiedAt: now
        }
      }
    );

    const countByKebele = new Map();
    for (const h of eligible) {
      const kid = h.kebeleId.toString();
      countByKebele.set(kid, (countByKebele.get(kid) || 0) + 1);
    }

    for (const [kebeleId, count] of countByKebele.entries()) {
      await notifyUsers({
        locationId: kebeleId,
        roles: ['kebele_officer'],
        category: 'workflow',
        type: 'household_verified',
        refType: 'Location',
        refId: kebeleId,
        message: `${count} household(s) verified by Woreda Officer.`
      });
    }

    await logAudit(
      req,
      'BENEFICIARY_BULK_VERIFY',
      'Beneficiary',
      req.user.locationId || eligibleIds[0],
      {
        verifiedCount: eligible.length,
        skippedCount,
        kebeleCount: countByKebele.size,
        beneficiaryIds: eligibleIds.slice(0, 50)
      }
    );

    return successResponse(
      res,
      {
        verifiedCount: eligible.length,
        skippedCount,
        verifiedIds: eligibleIds
      },
      `Verified ${eligible.length} household(s)${skippedCount > 0 ? ` (${skippedCount} skipped)` : ''}`
    );
  } catch (err) {
    return errorResponse(res, 'Failed to bulk verify households', 500);
  }
};

/**
 * W3 Step 2: Woreda Officer returns a household registration to Kebele Officer with a written reason.
 */
const returnBeneficiary = async (req, res) => {
  try {
    const { reason } = req.body;
    const beneficiary = await Beneficiary.findById(req.params.id);
    if (!beneficiary) {
      return errorResponse(res, 'Beneficiary not found', 404);
    }

    const canVerify = await canAccessLocation(req.user, beneficiary.kebeleId);
    if (!canVerify) {
      return errorResponse(res, 'Access denied: household is outside your Woreda jurisdiction', 403);
    }

    beneficiary.status = 'returned';
    beneficiary.returnReason = reason.trim();
    beneficiary.returnedBy = req.user._id;
    beneficiary.returnedAt = new Date();
    beneficiary.verifiedBy = null;
    beneficiary.verifiedAt = null;
    await beneficiary.save();

    await resolveNotificationsForRef({ refType: 'Beneficiary', refId: beneficiary._id });

    await notifyUsers({
      userIds: [beneficiary.registeredBy],
      locationId: beneficiary.kebeleId,
      roles: ['kebele_officer'],
      category: 'workflow',
      type: 'household_returned',
      refType: 'Beneficiary',
      refId: beneficiary._id,
      message: `Household "${beneficiary.headName}" (${beneficiary.rationCardId}) was returned by Woreda Officer: ${beneficiary.returnReason}.`
    });

    await logAudit(req, 'BENEFICIARY_RETURN', 'Beneficiary', beneficiary._id, {
      headName: beneficiary.headName,
      reason: beneficiary.returnReason
    });

    return successResponse(res, beneficiary, 'Household returned to Kebele Officer with reason');
  } catch (err) {
    return errorResponse(res, 'Failed to return beneficiary', 500);
  }
};

const suspendBeneficiary = async (req, res) => {
  try {
    const { reason } = req.body;
    if (!reason) {
      return errorResponse(res, 'Suspension reason is required', 400);
    }

    const beneficiary = await Beneficiary.findById(req.params.id);
    if (!beneficiary) {
      return errorResponse(res, 'Beneficiary not found', 404);
    }

    const canSuspend = await canAccessLocation(req.user, [beneficiary.kebeleId, beneficiary.woredaId]);
    if (!canSuspend) {
      return errorResponse(res, 'Access denied for this household record', 403);
    }

    beneficiary.status = 'suspended';
    beneficiary.suspendReason = reason.trim();
    await beneficiary.save();

    await logAudit(req, 'BENEFICIARY_SUSPEND', 'Beneficiary', beneficiary._id, {
      headName: beneficiary.headName,
      reason: beneficiary.suspendReason
    });

    return successResponse(res, beneficiary, 'Beneficiary suspended successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to suspend beneficiary', 500);
  }
};

/**
 * Section 9: Suspended -> Registered (reinstated household must be verified again by Woreda Officer).
 */
const reinstateBeneficiary = async (req, res) => {
  try {
    const beneficiary = await Beneficiary.findById(req.params.id);
    if (!beneficiary) {
      return errorResponse(res, 'Beneficiary not found', 404);
    }

    const canAccess = await canAccessLocation(req.user, [beneficiary.kebeleId, beneficiary.woredaId]);
    if (!canAccess) {
      return errorResponse(res, 'Access denied for this household record', 403);
    }

    if (beneficiary.status !== 'suspended') {
      return errorResponse(res, 'Only suspended households can be reinstated', 400);
    }

    beneficiary.status = 'registered';
    beneficiary.suspendReason = '';
    beneficiary.verifiedBy = null;
    beneficiary.verifiedAt = null;
    await beneficiary.save();

    if (beneficiary.woredaId) {
      await notifyUsers({
        locationId: beneficiary.woredaId,
        roles: ['woreda_officer'],
        category: 'workflow',
        type: 'household_registered',
        refType: 'Beneficiary',
        refId: beneficiary._id,
        message: `Suspended household "${beneficiary.headName}" (${beneficiary.rationCardId}) was reinstated and awaits Woreda re-verification.`
      });
    }

    await logAudit(req, 'BENEFICIARY_REINSTATE', 'Beneficiary', beneficiary._id, {
      headName: beneficiary.headName
    });

    return successResponse(res, beneficiary, 'Household reinstated to Registered status (requires Woreda re-verification)');
  } catch (err) {
    return errorResponse(res, 'Failed to reinstate beneficiary', 500);
  }
};

const requestHouseholdTransfer = async (req, res) => {
  try {
    const { id } = req.params;
    const { targetKebeleId, reason } = req.body;

    const beneficiary = await Beneficiary.findById(id).populate('kebeleId woredaId');
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    if (beneficiary.status === 'suspended') {
      return errorResponse(res, 'Cannot transfer a suspended household. Resolve the suspension before requesting a transfer.', 400);
    }

    const targetKebele = await Location.findById(targetKebeleId).populate('parentId');
    if (!targetKebele || targetKebele.type !== 'kebele') {
      return errorResponse(res, 'Invalid target Kebele selected', 400);
    }

    const canTransfer = await canAccessLocation(req.user, [
      beneficiary.kebeleId?._id || beneficiary.kebeleId,
      beneficiary.woredaId?._id || beneficiary.woredaId
    ]);
    if (!canTransfer) {
      return errorResponse(res, 'Access denied for this household transfer request', 403);
    }

    const currentWoredaId = (beneficiary.woredaId?._id || beneficiary.woredaId || '').toString();
    const targetWoredaId = (targetKebele.parentId?._id || targetKebele.parentId || '').toString();
    if (!currentWoredaId || !targetWoredaId || currentWoredaId !== targetWoredaId) {
      return errorResponse(res, 'Transfers are only allowed between Kebeles within the same Woreda', 400);
    }

    const currentKebeleId = (beneficiary.kebeleId?._id || beneficiary.kebeleId || '').toString();
    if (currentKebeleId === targetKebele._id.toString()) {
      return errorResponse(res, 'Target Kebele cannot be the same as the household’s current Kebele', 400);
    }

    if ((beneficiary.transferHistory || []).some(t => t.status === 'pending')) {
      return errorResponse(res, 'A pending transfer request already exists for this household', 409);
    }

    beneficiary.transferHistory.push({
      fromKebeleId: beneficiary.kebeleId._id,
      toKebeleId: targetKebele._id,
      requestDate: new Date(),
      status: 'pending',
      reason: reason || 'Inter-Kebele relocation'
    });

    await beneficiary.save();

    const approvingWoredaId = targetKebele.parentId?._id || targetKebele.parentId || beneficiary.woredaId?._id;
    if (approvingWoredaId) {
      await notifyUsers({
        locationId: approvingWoredaId,
        roles: ['woreda_officer'],
        category: 'workflow',
        type: 'household_transfer_requested',
        refType: 'Beneficiary',
        refId: beneficiary._id,
        message: `Household move requested for "${beneficiary.headName}" (${beneficiary.rationCardId}) to ${targetKebele.name}.`
      });
    }

    await logAudit(req, 'HOUSEHOLD_TRANSFER_REQUEST', 'Beneficiary', beneficiary._id, {
      fromKebele: beneficiary.kebeleId.name,
      toKebele: targetKebele.name,
      reason
    });

    return successResponse(res, beneficiary, 'Household transfer request registered successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to request transfer', 500);
  }
};

const approveHouseholdTransfer = async (req, res) => {
  try {
    const { id, transferIndex = 0 } = req.params;
    const beneficiary = await Beneficiary.findById(id).populate('kebeleId');
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    const canApprove = await canAccessLocation(req.user, [
      beneficiary.kebeleId?._id || beneficiary.kebeleId,
      beneficiary.woredaId?._id || beneficiary.woredaId
    ]);
    if (!canApprove) {
      return errorResponse(res, 'Access denied: cannot approve transfer outside your jurisdiction', 403);
    }

    if (beneficiary.status === 'suspended') {
      return errorResponse(res, 'Transfer blocked: cannot approve transfer for a suspended household.', 400);
    }

    const pendingTransfer =
      beneficiary.transferHistory[transferIndex] ||
      beneficiary.transferHistory.find(t => t.status === 'pending');

    if (!pendingTransfer) {
      return errorResponse(res, 'No pending transfer request found', 400);
    }

    const targetKebele = await Location.findById(pendingTransfer.toKebeleId);
    if (!targetKebele) {
      return errorResponse(res, 'Target Kebele not found', 404);
    }

    const currentWoredaId = (beneficiary.woredaId?._id || beneficiary.woredaId || '').toString();
    const targetWoredaId = (targetKebele.parentId?._id || targetKebele.parentId || '').toString();
    if (!currentWoredaId || !targetWoredaId || currentWoredaId !== targetWoredaId) {
      return errorResponse(res, 'Transfers are only allowed between Kebeles within the same Woreda', 400);
    }

    await Location.findByIdAndUpdate(beneficiary.kebeleId, {
      $inc: { householdCount: -1, population: -beneficiary.familySize }
    });

    const targetKebeleCode = targetKebele.code.replace(/[^A-Z0-9-]/gi, '').toUpperCase();
    const newSeq = await Counter.getNextSequence(`RATION-${targetKebeleCode}`);
    const newRationCardId = `${targetKebeleCode}-${String(newSeq).padStart(6, '0')}`;

    beneficiary.kebeleId = targetKebele._id;
    beneficiary.woredaId = targetKebele.parentId;
    beneficiary.rationCardId = newRationCardId;
    beneficiary.status = 'verified';

    pendingTransfer.status = 'approved';
    pendingTransfer.approvedDate = new Date();
    pendingTransfer.approvedBy = req.user._id;

    await beneficiary.save();

    await Location.findByIdAndUpdate(targetKebele._id, {
      $inc: { householdCount: 1, population: beneficiary.familySize }
    });

    await notifyUsers({
      locationId: targetKebele._id,
      roles: ['kebele_officer'],
      category: 'workflow',
      type: 'household_transfer_approved',
      refType: 'Beneficiary',
      refId: beneficiary._id,
      message: `Household "${beneficiary.headName}" move to ${targetKebele.name} was approved (New Ration ID: ${newRationCardId}).`
    });

    await logAudit(req, 'HOUSEHOLD_TRANSFER_APPROVED', 'Beneficiary', beneficiary._id, {
      newRationCardId,
      newKebele: targetKebele.name
    });

    return successResponse(
      res,
      { beneficiary, newRationCardId },
      'Transfer approved successfully. Monthly quota usage preserved.'
    );
  } catch (err) {
    return errorResponse(res, 'Failed to approve transfer', 500);
  }
};

const getBookletSlipData = async (req, res) => {
  try {
    const { id } = req.params;
    const beneficiary = await Beneficiary.findById(id)
      .populate('kebeleId', 'name nameAm code')
      .populate('woredaId', 'name nameAm code');

    if (!beneficiary) {
      return errorResponse(res, 'Beneficiary not found', 404);
    }

    const allowed = await canAccessLocation(req.user, [
      beneficiary.kebeleId?._id || beneficiary.kebeleId,
      beneficiary.woredaId?._id || beneficiary.woredaId
    ]);
    if (!allowed) {
      return errorResponse(res, 'Access denied for this household booklet', 403);
    }

    const slip = {
      rationCardId: beneficiary.rationCardId,
      headName: beneficiary.headName,
      faydaId: beneficiary.faydaId || beneficiary.idNumber,
      gender: beneficiary.gender,
      maritalStatus: beneficiary.maritalStatus,
      phone: beneficiary.phone,
      got: beneficiary.got,
      houseNumber: beneficiary.houseNumber,
      familySize: beneficiary.familySize,
      kebeleName: beneficiary.kebeleId ? beneficiary.kebeleId.name : '',
      kebeleNameAm: beneficiary.kebeleId ? beneficiary.kebeleId.nameAm : '',
      kebeleCode: beneficiary.kebeleId ? beneficiary.kebeleId.code : '',
      woredaName: beneficiary.woredaId ? beneficiary.woredaId.name : '',
      woredaNameAm: beneficiary.woredaId ? beneficiary.woredaId.nameAm : '',
      issuedDate: beneficiary.createdAt,
      qrData: JSON.stringify({
        rationId: beneficiary.rationCardId,
        faydaId: beneficiary.faydaId || beneficiary.idNumber,
        head: beneficiary.headName,
        kebele: beneficiary.kebeleId ? beneficiary.kebeleId.code : ''
      })
    };

    return successResponse(res, slip, 'Booklet slip data generated');
  } catch (err) {
    return errorResponse(res, 'Failed to generate booklet slip', 500);
  }
};

const bulkImportBeneficiaries = async (req, res) => {
  try {
    const { kebeleId, households } = req.body;

    if (!kebeleId || !Array.isArray(households) || households.length === 0) {
      return errorResponse(res, 'Kebele office and a non-empty households array are required', 400);
    }

    if (households.length > 1000) {
      return errorResponse(res, 'Maximum 1000 households can be imported per batch', 400);
    }

    const kebele = await Location.findById(kebeleId);
    if (!kebele || kebele.type !== 'kebele') {
      return errorResponse(res, 'Invalid Kebele office selected', 400);
    }

    const callerKebeleId = req.user?.locationId ? (req.user.locationId._id || req.user.locationId) : null;
    if (!callerKebeleId || callerKebeleId.toString() !== kebele._id.toString()) {
      return errorResponse(res, 'Access denied: cannot import households outside your Kebele office', 403);
    }

    const kebeleCode = kebele.code.replace(/[^A-Z0-9-]/gi, '').toUpperCase();
    const counterKey = `RATION-${kebeleCode}`;
    const seenIdsInBatch = new Set();
    const seenPhonesInBatch = new Set();
    const imported = [];
    const skipped = [];
    let totalNewMembers = 0;

    for (let idx = 0; idx < households.length; idx++) {
      const row = households[idx] || {};
      const rowNum = idx + 1;
      const headName = (row.headName || '').trim();
      const gender = (row.gender || 'male').trim().toLowerCase();
      const primaryId = (row.faydaId || row.idNumber || '').trim();
      const phone = (row.phone || '').trim();
      const familySize = Math.max(1, Number(row.familySize) || 1);

      if (!headName || !primaryId || !phone || !['male', 'female'].includes(gender)) {
        skipped.push({
          row: rowNum,
          headName: headName || '(Missing)',
          idNumber: primaryId || '(Missing)',
          reason: 'Missing required fields (headName, valid gender, idNumber, phone)'
        });
        continue;
      }

      if (headName.length < 2 || !/\p{L}/u.test(headName)) {
        skipped.push({
          row: rowNum,
          headName,
          idNumber: primaryId,
          reason: 'Household head name must be at least 2 characters and contain letters'
        });
        continue;
      }

      const rawPhone = String(phone || '').trim();
      if (!HOUSEHOLD_PHONE_REGEX.test(rawPhone)) {
        skipped.push({
          row: rowNum,
          headName,
          idNumber: primaryId,
          reason: 'Household phone number must be exactly 10 digits starting with 09 or 07 (e.g. 0911223344)'
        });
        continue;
      }
      const cleanPhone = normalizeHouseholdPhone(rawPhone);

      if (seenPhonesInBatch.has(cleanPhone)) {
        skipped.push({
          row: rowNum,
          headName,
          idNumber: primaryId,
          reason: `Duplicate phone number (${cleanPhone}) within uploaded CSV file`
        });
        continue;
      }

      const existingPhoneDoc = await Beneficiary.findOne({ phone: cleanPhone }).select('headName').lean();
      if (existingPhoneDoc) {
        skipped.push({
          row: rowNum,
          headName,
          idNumber: primaryId,
          reason: `Duplicate phone number (${cleanPhone}) already registered to "${existingPhoneDoc.headName}"`
        });
        continue;
      }
      seenPhonesInBatch.add(cleanPhone);

      if (/^\d+$/.test(primaryId) && primaryId.length !== 16) {
        skipped.push({
          row: rowNum,
          headName,
          idNumber: primaryId,
          reason: 'Numeric National (Fayda) ID must be exactly 16 digits'
        });
        continue;
      }

      const cleanIdUpper = normalizeIdKey(primaryId);
      const rowIdType = row.idType
        ? String(row.idType).trim().toLowerCase()
        : /^\d{16}$/.test(primaryId)
        ? 'fayda'
        : 'kebele';
      const isFayda = rowIdType === 'fayda';
      const batchDedupKey = `${rowIdType}:${cleanIdUpper}`;

      if (seenIdsInBatch.has(batchDedupKey)) {
        skipped.push({
          row: rowNum,
          headName,
          idNumber: primaryId,
          reason: 'Duplicate ID within uploaded CSV file'
        });
        continue;
      }

      const collision = await checkGlobalIdCollision(primaryId, null, {
        idType: rowIdType,
        kebeleId: kebele._id
      });
      if (collision) {
        skipped.push({
          row: rowNum,
          headName,
          idNumber: primaryId,
          reason: `Already registered in ${collision.kebeleName} (${collision.headName})`
        });
        continue;
      }

      seenIdsInBatch.add(batchDedupKey);
      const seq = await Counter.getNextSequence(counterKey);
      const rationCardId = `${kebeleCode}-${String(seq).padStart(6, '0')}`;

      // Imported households start as 'registered' and await Woreda Officer verification (BR-11)
      const created = await Beneficiary.create({
        rationCardId,
        ...(isFayda ? { faydaId: primaryId } : {}),
        idNumber: primaryId,
        normalizedId: cleanIdUpper,
        idType: isFayda ? 'fayda' : rowIdType,
        headName,
        gender,
        maritalStatus: row.maritalStatus || 'Married',
        phone: cleanPhone,
        got: (row.got || '').trim() || (kebele.gots && kebele.gots[0]) || 'Got 01',
        houseNumber: (row.houseNumber || '').trim(),
        address: (row.address || '').trim(),
        kebeleId: kebele._id,
        issuingKebeleId: kebele._id,
        woredaId: kebele.parentId,
        familyMembers: [],
        familySize,
        status: 'registered',
        registeredBy: req.user._id,
        verifiedBy: null,
        verifiedAt: null
      });

      imported.push(created);
      totalNewMembers += familySize;
    }

    if (imported.length > 0) {
      await Location.findByIdAndUpdate(kebele._id, {
        $inc: { householdCount: imported.length, population: totalNewMembers }
      });
      if (kebele.parentId) {
        await Location.findByIdAndUpdate(kebele.parentId, {
          $inc: { householdCount: imported.length, population: totalNewMembers }
        });
      }
      if (kebele.parentId) {
        await notifyUsers({
          locationId: kebele.parentId,
          roles: ['woreda_officer'],
          category: 'workflow',
          type: 'household_registered',
          refType: 'Location',
          refId: kebele._id,
          message: `${imported.length} new household(s) imported in ${kebele.name} and awaiting Woreda verification.`
        });
      }
    }

    await logAudit(req, 'BENEFICIARY_BULK_IMPORT', 'Beneficiary', kebele._id, {
      kebeleCode,
      importedCount: imported.length,
      skippedCount: skipped.length
    });

    return successResponse(
      res,
      {
        importedCount: imported.length,
        skippedCount: skipped.length,
        imported,
        skipped
      },
      `Imported ${imported.length} household(s) for Woreda verification${skipped.length > 0 ? `, skipped ${skipped.length} invalid/duplicate row(s)` : ''}`,
      201
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Bulk household import failed', 500);
  }
};

const removeBeneficiary = async (req, res) => {
  try {
    const beneficiary = await Beneficiary.findById(req.params.id);
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    const canAccess = await canAccessLocation(req.user, beneficiary.kebeleId);
    if (!canAccess) {
      return errorResponse(res, 'Access denied: household is outside your Kebele jurisdiction', 403);
    }

    const hasDistributions = await Distribution.exists({ beneficiaryId: beneficiary._id });
    if (hasDistributions) {
      return errorResponse(
        res,
        `Cannot remove household '${beneficiary.headName}' because it already has distribution receipts. Suspend it instead.`,
        400
      );
    }

    await Beneficiary.findByIdAndDelete(beneficiary._id);
    await resolveNotificationsForRef({ refType: 'Beneficiary', refId: beneficiary._id });

    const size = Math.max(1, Number(beneficiary.familySize) || 1);
    await Location.findByIdAndUpdate(beneficiary.kebeleId, {
      $inc: { householdCount: -1, population: -size }
    });
    if (beneficiary.woredaId) {
      await Location.findByIdAndUpdate(beneficiary.woredaId, {
        $inc: { householdCount: -1, population: -size }
      });
    }

    await logAudit(req, 'BENEFICIARY_REMOVE', 'Beneficiary', beneficiary._id, {
      headName: beneficiary.headName,
      rationCardId: beneficiary.rationCardId,
      removedBy: req.user.username
    });

    return successResponse(
      res,
      { _id: beneficiary._id },
      `Household '${beneficiary.headName}' removed successfully`
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to remove household', 500);
  }
};

const removeAllBeneficiaries = async (req, res) => {
  try {
    const kebeleId = req.user?.locationId ? (req.user.locationId._id || req.user.locationId) : null;
    if (!kebeleId) {
      return errorResponse(res, 'Kebele office is required', 400);
    }

    const candidates = await Beneficiary.find({ kebeleId }).lean();
    if (candidates.length === 0) {
      return successResponse(res, { removedCount: 0, skippedCount: 0 }, 'No households found in your Kebele to remove.');
    }

    const candidateIds = candidates.map(c => c._id);
    const distRows = await Distribution.distinct('beneficiaryId', { beneficiaryId: { $in: candidateIds } });
    const protectedSet = new Set(distRows.map(id => id.toString()));

    const removable = candidates.filter(c => !protectedSet.has(c._id.toString()));
    const skippedCount = candidates.length - removable.length;

    if (removable.length > 0) {
      const removeIds = removable.map(c => c._id);
      const totalPop = removable.reduce((sum, c) => sum + Math.max(1, Number(c.familySize) || 1), 0);

      await Beneficiary.deleteMany({ _id: { $in: removeIds } });

      await Location.findByIdAndUpdate(kebeleId, {
        $inc: { householdCount: -removable.length, population: -totalPop }
      });
      const woredaId = removable[0]?.woredaId;
      if (woredaId) {
        await Location.findByIdAndUpdate(woredaId, {
          $inc: { householdCount: -removable.length, population: -totalPop }
        });
      }

      await logAudit(req, 'BENEFICIARY_REMOVE_ALL', 'Beneficiary', kebeleId, {
        removedCount: removable.length,
        skippedCount,
        removedBy: req.user.username
      });
    }

    const msg =
      skippedCount > 0
        ? `Removed ${removable.length} household(s). Skipped ${skippedCount} household(s) that already have distribution receipts.`
        : `Removed ${removable.length} household(s) from your Kebele.`;

    return successResponse(res, { removedCount: removable.length, skippedCount }, msg);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to remove households', 500);
  }
};

module.exports = {
  getBeneficiaries,
  getBeneficiaryById,
  checkIdAvailability,
  registerBeneficiary,
  resubmitBeneficiary,
  bulkImportBeneficiaries,
  removeBeneficiary,
  removeAllBeneficiaries,
  updateFamilyMembers,
  removeFamilyMember,
  reassignHead,
  verifyBeneficiary,
  bulkVerifyBeneficiaries,
  returnBeneficiary,
  suspendBeneficiary,
  reinstateBeneficiary,
  requestHouseholdTransfer,
  approveHouseholdTransfer,
  getBookletSlipData
};
