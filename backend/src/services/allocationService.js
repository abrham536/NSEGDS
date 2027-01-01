const crypto = require('crypto');
const mongoose = require('mongoose');
const MonthlyAllocation = require('../models/MonthlyAllocation');
const SupplyOrder = require('../models/SupplyOrder');
const Location = require('../models/Location');
const Goods = require('../models/Goods');
const QuotaRule = require('../models/QuotaRule');
const Beneficiary = require('../models/Beneficiary');
const User = require('../models/User');
const Counter = require('../models/Counter');
const supplyOrderService = require('./supplyOrderService');
const { computeAllowedQuota, resolveEffectiveTiers, getFamilySizeGroup } = require('../utils/quotaHelper');
const { normalizeRole } = require('../middleware/auth');
const { notifyUsers } = require('../utils/notify');
const { getEthiopianPeriodKey } = require('../utils/ethiopianDate');
const { canAccessLocation } = require('../utils/locationScope');

const populateAllocation = (query) =>
  query
    .populate('fromLocationId', 'name nameAm code type')
    .populate('toLocationId', 'name nameAm code type parentId')
    .populate('goodsId', 'name nameAm unit category priceCeiling defaultQuotaPerPerson defaultMaxPerHousehold')
    .populate('allocatedBy', 'fullName username role phone')
    .populate('letterIssuedBy', 'fullName username role phone')
    .populate('assignedDistributerId', 'fullName username role phone')
    .populate('supplyOrderId', 'orderNo status transfer_note_number dispatchedAt receivedAt items');

const getUserLocationId = (user) => {
  if (!user || !user.locationId) return null;
  return (user.locationId._id || user.locationId).toString();
};

const sanitizeCode = (val, fallback = 'OFF') =>
  (val || fallback)
    .toString()
    .toUpperCase()
    .trim()
    .replace(/[^A-Z0-9-]+/g, '-');

const publishMonthlyAllocations = async ({
  caller,
  goodsId,
  periodKey,
  unitPrice,
  quotaPerPerson,
  minPerHousehold,
  maxPerHousehold,
  allocations,
  note = ''
}) => {
  const callerRole = normalizeRole(caller?.role);
  if (!['zone_officer', 'woreda_officer'].includes(callerRole)) {
    const err = new Error('Only Zone Officers or Woreda Officers can publish monthly allocations');
    err.statusCode = 403;
    throw err;
  }

  const callerLocId = getUserLocationId(caller);
  if (!callerLocId) {
    const err = new Error('Officer must be assigned to an office location');
    err.statusCode = 400;
    throw err;
  }

  const callerOffice = await Location.findById(callerLocId).lean();
  const expectedType = callerRole === 'zone_officer' ? 'zone' : 'woreda';
  if (!callerOffice || callerOffice.type !== expectedType) {
    const err = new Error(`Caller must belong to an active ${expectedType} office`);
    err.statusCode = 403;
    throw err;
  }

  const level = callerRole === 'zone_officer' ? 'zone_to_woreda' : 'woreda_to_kebele';
  const expectedChildType = callerRole === 'zone_officer' ? 'woreda' : 'kebele';
  const childOfficerRole = callerRole === 'zone_officer' ? 'woreda_officer' : 'kebele_officer';
  const resolvedPeriodKey = (periodKey || getEthiopianPeriodKey(new Date())).trim();

  const goods = await Goods.findById(goodsId);
  if (!goods) {
    const err = new Error('Commodity not found');
    err.statusCode = 404;
    throw err;
  }

  // Deduplicate target locations
  const seenTargets = new Set();
  for (const row of allocations) {
    const tid = row.toLocationId.toString();
    if (seenTargets.has(tid)) {
      const err = new Error('Duplicate target office in allocations payload');
      err.statusCode = 400;
      throw err;
    }
    seenTargets.add(tid);
  }

  const targetIds = Array.from(seenTargets);
  const childOffices = await Location.find({
    _id: { $in: targetIds },
    type: expectedChildType,
    parentId: callerOffice._id,
    status: 'active'
  }).lean();

  if (childOffices.length !== targetIds.length) {
    const err = new Error(`One or more target ${expectedChildType} offices are invalid, inactive, or outside your jurisdiction`);
    err.statusCode = 400;
    throw err;
  }

  const childMap = new Map(childOffices.map(c => [c._id.toString(), c]));

  // Check existing allocations for these targets in the same period
  const existingForTargets = await MonthlyAllocation.find({
    periodKey: resolvedPeriodKey,
    fromLocationId: callerOffice._id,
    toLocationId: { $in: targetIds },
    goodsId: goods._id
  }).lean();

  for (const ex of existingForTargets) {
    if (ex.status !== 'allocated') {
      const childName = childMap.get(ex.toLocationId.toString())?.name || 'child office';
      const err = new Error(
        `Cannot modify allocation for ${childName} in ${resolvedPeriodKey}: one-time collection letter already issued (${ex.status})`
      );
      err.statusCode = 409;
      throw err;
    }
  }

  // Check uncommitted available stock at caller's office
  const stockMap = await supplyOrderService.getAvailableStockMap(callerOffice._id);
  const availableStock = stockMap[goods._id.toString()] || 0;

  const existingIdsBeingUpdated = existingForTargets.map(e => e._id);
  const otherCommitted = await MonthlyAllocation.find({
    _id: { $nin: existingIdsBeingUpdated },
    fromLocationId: callerOffice._id,
    goodsId: goods._id,
    status: { $in: ['allocated', 'letter_issued'] }
  }).lean();

  const otherCommittedTotal = otherCommitted.reduce((sum, a) => sum + (a.allocatedQuantity || 0), 0);
  const newBatchTotal = allocations.reduce((sum, a) => sum + Number(a.allocatedQuantity), 0);

  if (otherCommittedTotal + newBatchTotal > availableStock) {
    const remainingUncommitted = Math.max(0, availableStock - otherCommittedTotal);
    const err = new Error(
      `Total allocated quantity (${newBatchTotal} ${goods.unit}) exceeds uncommitted available ${callerOffice.type} stock (${remainingUncommitted} ${goods.unit} available out of ${availableStock} ${goods.unit})`
    );
    err.statusCode = 400;
    throw err;
  }

  // Resolve and persist price & family quota
  const existingRule = await QuotaRule.findOne({ goodsId: goods._id }).lean();
  let effectivePrice = goods.priceCeiling || 0;
  let effectiveQpp = existingRule?.quantityPerPerson || goods.defaultQuotaPerPerson || 2;
  let effectiveMin = existingRule?.minPerHousehold ?? goods.defaultMinPerHousehold ?? 0;
  let effectiveMax = existingRule?.maxPerHousehold || goods.defaultMaxPerHousehold || 10;

  if (callerRole === 'zone_officer') {
    let goodsChanged = false;
    if (unitPrice !== undefined) {
      effectivePrice = Number(unitPrice);
      goods.priceCeiling = effectivePrice;
      goodsChanged = true;
    }
    if (quotaPerPerson !== undefined) {
      effectiveQpp = Number(quotaPerPerson);
      goods.defaultQuotaPerPerson = effectiveQpp;
      goodsChanged = true;
    }
    if (minPerHousehold !== undefined) {
      effectiveMin = Number(minPerHousehold);
      goods.defaultMinPerHousehold = effectiveMin;
      goodsChanged = true;
    }
    if (maxPerHousehold !== undefined) {
      effectiveMax = Number(maxPerHousehold);
      goods.defaultMaxPerHousehold = effectiveMax;
      goodsChanged = true;
    }
    if (effectiveMin > effectiveMax) {
      const err = new Error('Minimum per household cannot exceed Maximum per household');
      err.statusCode = 400;
      throw err;
    }
    if (goodsChanged) {
      await goods.save();
    }
    if (quotaPerPerson !== undefined || minPerHousehold !== undefined || maxPerHousehold !== undefined) {
      await QuotaRule.findOneAndUpdate(
        { goodsId: goods._id },
        {
          quantityPerPerson: effectiveQpp,
          minPerHousehold: effectiveMin,
          maxPerHousehold: effectiveMax,
          active: true
        },
        { new: true, upsert: true, runValidators: true }
      );
    }
  } else {
    // Woreda Officer strictly inherits Zone's official price & family quota (read-only at Woreda level)
    if (
      (unitPrice !== undefined && Number(unitPrice) !== effectivePrice) ||
      (quotaPerPerson !== undefined && Number(quotaPerPerson) !== effectiveQpp) ||
      (minPerHousehold !== undefined && Number(minPerHousehold) !== effectiveMin) ||
      (maxPerHousehold !== undefined && Number(maxPerHousehold) !== effectiveMax)
    ) {
      const err = new Error(
        'Only the Zone Officer sets official price and family quota rules. Woreda Officers must use the Zone-configured price and quota.'
      );
      err.statusCode = 403;
      throw err;
    }
  }

  const existingByTarget = new Map(existingForTargets.map(e => [e.toLocationId.toString(), e]));
  const year = new Date().getFullYear();
  const savedAllocations = [];
  const latestRule = await QuotaRule.findOne({ goodsId: goods._id }).lean();

  for (const row of allocations) {
    const tid = row.toLocationId.toString();
    const qty = Number(row.allocatedQuantity);
    const existing = existingByTarget.get(tid);
    const woredaScopeId = callerRole === 'zone_officer' ? tid : callerOffice._id.toString();
    const resolvedQuota = resolveEffectiveTiers(latestRule, { woredaId: woredaScopeId });
    const quotaMode = resolvedQuota.mode || 'formula';
    const quotaTiersSnapshot = Array.isArray(resolvedQuota.tiers) ? resolvedQuota.tiers : [];
    const quotaOverrideReason = resolvedQuota.isOverride ? (resolvedQuota.reason || '') : '';

    let doc;
    if (existing) {
      doc = await MonthlyAllocation.findByIdAndUpdate(
        existing._id,
        {
          allocatedQuantity: qty,
          unitPrice: effectivePrice,
          quotaPerPerson: effectiveQpp,
          minPerHousehold: effectiveMin,
          maxPerHousehold: effectiveMax,
          quotaMode,
          quotaTiersSnapshot,
          quotaOverrideReason,
          allocatedBy: caller._id,
          note: note.trim()
        },
        { new: true }
      );
    } else {
      const seq = await Counter.getNextSequence(`ALLOC-${year}`);
      const allocationNo = `ALLOC-${year}-${String(seq).padStart(4, '0')}`;
      doc = await MonthlyAllocation.create({
        allocationNo,
        periodKey: resolvedPeriodKey,
        level,
        fromLocationId: callerOffice._id,
        toLocationId: row.toLocationId,
        goodsId: goods._id,
        allocatedQuantity: qty,
        unitPrice: effectivePrice,
        quotaPerPerson: effectiveQpp,
        minPerHousehold: effectiveMin,
        maxPerHousehold: effectiveMax,
        quotaMode,
        quotaTiersSnapshot,
        quotaOverrideReason,
        allocatedBy: caller._id,
        note: note.trim(),
        status: 'allocated'
      });
    }
    savedAllocations.push(doc);

    const childOffice = childMap.get(tid);
    const minNote = effectiveMin > 0 ? `min ${effectiveMin}, ` : '';
    await notifyUsers({
      locationId: childOffice._id,
      roles: [childOfficerRole],
      category: 'workflow',
      type: 'monthly_allocation_published',
      goodsId: goods._id,
      refType: 'MonthlyAllocation',
      refId: doc._id,
      message: `${callerOffice.name} allocated ${qty} ${goods.unit} of ${goods.name} to ${childOffice.name} for ${resolvedPeriodKey} (Price: ${effectivePrice} ETB/${goods.unit}, Family Quota: ${effectiveQpp} ${goods.unit}/person, ${minNote}max ${effectiveMax}/household). Issue a Collection Letter for pickup.`
    });
  }

  // Notify parent Distributer(s) of the total allocations set across child offices
  await notifyUsers({
    locationId: callerOffice._id,
    roles: ['distributer'],
    category: 'workflow',
    type: 'monthly_allocation_published',
    goodsId: goods._id,
    refType: 'MonthlyAllocation',
    refId: savedAllocations[0]?._id || null,
    message: `${callerOffice.name} allocated ${newBatchTotal} ${goods.unit} of ${goods.name} across ${savedAllocations.length} ${expectedChildType}(s) for ${resolvedPeriodKey}.`
  });

  const populated = await populateAllocation(
    MonthlyAllocation.find({ _id: { $in: savedAllocations.map(s => s._id) } }).sort({ createdAt: -1 })
  );

  return {
    periodKey: resolvedPeriodKey,
    level,
    totalAllocatedQuantity: newBatchTotal,
    allocations: populated
  };
};

const listAllocations = async ({ caller, periodKey, level, status, goodsId }) => {
  const callerLocId = getUserLocationId(caller);
  if (!callerLocId) {
    const err = new Error('User must be assigned to an office location');
    err.statusCode = 400;
    throw err;
  }

  const baseFilter = {};
  if (periodKey) baseFilter.periodKey = periodKey;
  if (level) baseFilter.level = level;
  if (status) baseFilter.status = status;
  if (goodsId) baseFilter.goodsId = goodsId;

  const [outgoing, incoming] = await Promise.all([
    populateAllocation(
      MonthlyAllocation.find({ ...baseFilter, fromLocationId: callerLocId }).sort({ periodKey: -1, createdAt: -1 })
    ).lean(),
    populateAllocation(
      MonthlyAllocation.find({ ...baseFilter, toLocationId: callerLocId }).sort({ periodKey: -1, createdAt: -1 })
    ).lean()
  ]);

  // Summarize total allocated quantities per commodity across child offices for parent Distributers/Officers
  const summaryMap = new Map();
  for (const alloc of outgoing) {
    const gid = (alloc.goodsId?._id || alloc.goodsId || '').toString();
    if (!summaryMap.has(gid)) {
      summaryMap.set(gid, {
        goodsId: alloc.goodsId?._id || alloc.goodsId,
        goodsName: alloc.goodsId?.name || '',
        goodsNameAm: alloc.goodsId?.nameAm || '',
        unit: alloc.goodsId?.unit || '',
        unitPrice: alloc.unitPrice || alloc.goodsId?.priceCeiling || 0,
        quotaPerPerson: alloc.quotaPerPerson || 0,
        maxPerHousehold: alloc.maxPerHousehold || 0,
        totalAllocated: 0,
        totalDispatched: 0,
        totalPendingPickup: 0,
        officesCount: 0,
        lettersIssuedCount: 0
      });
    }
    const row = summaryMap.get(gid);
    row.totalAllocated += alloc.allocatedQuantity || 0;
    row.officesCount += 1;
    if (alloc.status !== 'allocated') row.lettersIssuedCount += 1;
    if (['dispatched', 'received', 'received_with_shortage'].includes(alloc.status)) {
      row.totalDispatched += alloc.allocatedQuantity || 0;
    } else {
      row.totalPendingPickup += alloc.allocatedQuantity || 0;
    }
  }

  return {
    currentPeriodKey: getEthiopianPeriodKey(new Date()),
    outgoing,
    incoming,
    outgoingSummaryByGoods: Array.from(summaryMap.values())
  };
};

const issueCollectionLetter = async ({ allocationId, assignedDistributerId, letterNote = '', caller }) => {
  const callerRole = normalizeRole(caller?.role);
  if (!['woreda_officer', 'kebele_officer'].includes(callerRole)) {
    const err = new Error('Only Woreda Officers or Kebele Officers can issue collection letters');
    err.statusCode = 403;
    throw err;
  }

  const callerLocId = getUserLocationId(caller);
  const allocation = await MonthlyAllocation.findById(allocationId);
  if (!allocation) {
    const err = new Error('Monthly allocation not found');
    err.statusCode = 404;
    throw err;
  }

  if (!callerLocId || allocation.toLocationId.toString() !== callerLocId) {
    const err = new Error('Only a valid Officer of the allocated office can issue its collection letter');
    err.statusCode = 403;
    throw err;
  }

  const expectedLevel = callerRole === 'woreda_officer' ? 'zone_to_woreda' : 'woreda_to_kebele';
  if (allocation.level !== expectedLevel) {
    const err = new Error('Role does not match allocation level');
    err.statusCode = 403;
    throw err;
  }

  if (allocation.status !== 'allocated') {
    const err = new Error(
      `One-time collection letter has already been issued (${allocation.letterNo || allocation.status})`
    );
    err.statusCode = 409;
    throw err;
  }

  const dist = await User.findById(assignedDistributerId).lean();
  if (
    !dist ||
    dist.status !== 'active' ||
    normalizeRole(dist.role) !== 'distributer' ||
    !dist.locationId ||
    dist.locationId.toString() !== allocation.toLocationId.toString()
  ) {
    const err = new Error('Assigned distributer must be an active registered Distributer of your office');
    err.statusCode = 400;
    throw err;
  }

  const [fromLoc, toLoc, goods] = await Promise.all([
    Location.findById(allocation.fromLocationId).lean(),
    Location.findById(allocation.toLocationId).lean(),
    Goods.findById(allocation.goodsId).lean()
  ]);

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const freshAlloc = await MonthlyAllocation.findById(allocationId).session(session);
    if (!freshAlloc || freshAlloc.status !== 'allocated') {
      throw new Error('One-time collection letter has already been issued');
    }

    const officeCode = sanitizeCode(toLoc?.code || toLoc?.name, 'OFFICE');
    const ltrSeq = await Counter.getNextSequence(`LTR-${officeCode}-${freshAlloc.periodKey}`, session);
    const letterNo = `LTR-${officeCode}-${freshAlloc.periodKey}-${String(ltrSeq).padStart(4, '0')}`;
    const letterVerificationCode = crypto.randomBytes(4).toString('hex').toUpperCase();

    const year = new Date().getFullYear();
    const ordSeq = await Counter.getNextSequence(`ORD-${year}`, session);
    const orderNo = `ORD-${year}-${String(ordSeq).padStart(4, '0')}`;

    const [createdOrder] = await SupplyOrder.create(
      [
        {
          orderNo,
          fromLocationId: freshAlloc.toLocationId,
          toLocationId: freshAlloc.fromLocationId,
          items: [
            {
              goodsId: freshAlloc.goodsId,
              quantityRequested: freshAlloc.allocatedQuantity,
              quantityApproved: freshAlloc.allocatedQuantity,
              quantitySent: 0,
              quantityReceived: 0,
              shortageQuantity: 0,
              dispatchedBatches: []
            }
          ],
          status: 'approved',
          requestedBy: caller._id,
          decidedBy: freshAlloc.allocatedBy,
          decisionNote: `Authorized via Monthly Allocation ${freshAlloc.allocationNo} & Collection Letter ${letterNo}`,
          decidedAt: new Date(),
          allocationId: freshAlloc._id,
          collectionLetterNo: letterNo,
          assignedDistributerId: dist._id,
          letterIssuedBy: caller._id
        }
      ],
      { session }
    );

    freshAlloc.status = 'letter_issued';
    freshAlloc.letterNo = letterNo;
    freshAlloc.letterVerificationCode = letterVerificationCode;
    freshAlloc.letterIssuedBy = caller._id;
    freshAlloc.letterIssuedAt = new Date();
    freshAlloc.assignedDistributerId = dist._id;
    freshAlloc.letterNote = (letterNote || '').trim();
    freshAlloc.supplyOrderId = createdOrder._id;
    freshAlloc.collectionRejectionReason = '';
    freshAlloc.collectionRejectedBy = null;
    freshAlloc.collectionRejectedAt = null;
    await freshAlloc.save({ session });

    await session.commitTransaction();

    const parentOfficerRole = freshAlloc.level === 'zone_to_woreda' ? 'zone_officer' : 'woreda_officer';
    const qtyLabel = `${freshAlloc.allocatedQuantity} ${goods?.unit || 'units'} of ${goods?.name || 'commodity'}`;

    await Promise.all([
      notifyUsers({
        userIds: [dist._id],
        locationId: freshAlloc.toLocationId,
        category: 'workflow',
        type: 'collection_letter_issued',
        goodsId: freshAlloc.goodsId,
        refType: 'MonthlyAllocation',
        refId: freshAlloc._id,
        message: `Collection Letter ${letterNo} issued by ${caller.fullName}. Present this letter at ${fromLoc?.name || 'parent office'} to collect ${qtyLabel} (Order ${orderNo}).`
      }),
      notifyUsers({
        locationId: freshAlloc.fromLocationId,
        roles: ['distributer'],
        category: 'workflow',
        type: 'collection_letter_issued',
        goodsId: freshAlloc.goodsId,
        refType: 'SupplyOrder',
        refId: createdOrder._id,
        message: `${toLoc?.name || 'Receiving office'} issued Collection Letter ${letterNo} authorizing ${dist.fullName} to collect ${qtyLabel} (Order ${orderNo}). Ready for FEFO dispatch.`
      }),
      notifyUsers({
        locationId: freshAlloc.fromLocationId,
        roles: [parentOfficerRole],
        category: 'workflow',
        type: 'collection_letter_issued',
        goodsId: freshAlloc.goodsId,
        refType: 'MonthlyAllocation',
        refId: freshAlloc._id,
        message: `${toLoc?.name || 'Receiving office'} (${caller.fullName}) issued Collection Letter ${letterNo} to ${dist.fullName} for ${qtyLabel}.`
      })
    ]);

    return populateAllocation(MonthlyAllocation.findById(freshAlloc._id));
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

const getCollectionLetter = async ({ allocationId, caller }) => {
  const allocation = await populateAllocation(MonthlyAllocation.findById(allocationId)).lean();
  if (!allocation) {
    const err = new Error('Monthly allocation not found');
    err.statusCode = 404;
    throw err;
  }

  const fromId = allocation.fromLocationId?._id || allocation.fromLocationId;
  const toId = allocation.toLocationId?._id || allocation.toLocationId;
  const allowed = await canAccessLocation(caller, [fromId, toId]);
  if (!allowed) {
    const err = new Error('Access denied for this collection letter');
    err.statusCode = 403;
    throw err;
  }

  if (!allocation.letterNo) {
    const err = new Error('Collection letter has not been issued for this allocation yet');
    err.statusCode = 400;
    throw err;
  }

  return allocation;
};

const getNeedSummary = async ({ caller, goodsId, periodKey }) => {
  const callerRole = normalizeRole(caller?.role);
  if (!['zone_officer', 'woreda_officer'].includes(callerRole)) {
    const err = new Error('Only Zone Officers or Woreda Officers can view allocation need summaries');
    err.statusCode = 403;
    throw err;
  }

  const callerLocId = getUserLocationId(caller);
  if (!callerLocId) {
    const err = new Error('Officer must be assigned to an office location');
    err.statusCode = 400;
    throw err;
  }

  const callerOffice = await Location.findById(callerLocId).lean();
  if (!callerOffice) {
    const err = new Error('Caller office not found');
    err.statusCode = 404;
    throw err;
  }

  const resolvedPeriodKey = (periodKey || getEthiopianPeriodKey(new Date())).trim();
  const goods = await Goods.findById(goodsId).lean();
  if (!goods) {
    const err = new Error('Commodity not found');
    err.statusCode = 404;
    throw err;
  }

  const rule = await QuotaRule.findOne({ goodsId: goods._id }).lean();
  const childType = callerRole === 'zone_officer' ? 'woreda' : 'kebele';
  const childOffices = await Location.find({
    type: childType,
    parentId: callerOffice._id,
    status: 'active'
  })
    .sort({ name: 1 })
    .lean();

  const childIds = childOffices.map(c => c._id);
  const matchField = callerRole === 'zone_officer' ? 'woredaId' : 'kebeleId';

  // Aggregate ONLY verified households (Zone sees totals only, never household records)
  const verifiedHouseholds = await Beneficiary.find(
    { [matchField]: { $in: childIds }, status: 'verified' },
    { [matchField]: 1, familySize: 1 }
  ).lean();

  const byChild = new Map();
  for (const child of childOffices) {
    byChild.set(child._id.toString(), {
      g1_2: 0,
      g3_5: 0,
      g6_plus: 0,
      totalHouseholds: 0,
      need: 0
    });
  }

  for (const hh of verifiedHouseholds) {
    const cid = hh[matchField]?.toString();
    const bucket = byChild.get(cid);
    if (!bucket) continue;
    const grp = getFamilySizeGroup(hh.familySize);
    bucket[grp] += 1;
    bucket.totalHouseholds += 1;

    const woredaScopeId = callerRole === 'zone_officer' ? cid : callerOffice._id.toString();
    bucket.need += computeAllowedQuota(rule, hh.familySize, { woredaId: woredaScopeId });
  }

  const stockMap = await supplyOrderService.getAvailableStockMap(callerOffice._id);
  const availableStock = Number(stockMap[goods._id.toString()] || 0);

  const pendingCommitted = await MonthlyAllocation.find({
    fromLocationId: callerOffice._id,
    goodsId: goods._id,
    status: { $in: ['allocated', 'letter_issued'] }
  }).lean();
  const committedStock = pendingCommitted.reduce((s, a) => s + Number(a.allocatedQuantity || 0), 0);
  const uncommittedStock = Math.max(0, Number((availableStock - committedStock).toFixed(2)));

  let totalNeed = 0;
  const rows = childOffices.map(child => {
    const cid = child._id.toString();
    const bucket = byChild.get(cid);
    const woredaScopeId = callerRole === 'zone_officer' ? cid : callerOffice._id.toString();
    const resolved = resolveEffectiveTiers(rule, { woredaId: woredaScopeId });
    const needRounded = Number((bucket.need || 0).toFixed(2));
    totalNeed += needRounded;
    return {
      locationId: child._id,
      name: child.name,
      nameAm: child.nameAm || child.name,
      code: child.code,
      group1_2: bucket.g1_2,
      group3_5: bucket.g3_5,
      group6_plus: bucket.g6_plus,
      totalHouseholds: bucket.totalHouseholds,
      need: needRounded,
      quotaMode: resolved.mode,
      isOverride: Boolean(resolved.isOverride),
      overrideReason: resolved.reason || '',
      effectiveTiers: resolved.tiers || []
    };
  });

  totalNeed = Number(totalNeed.toFixed(2));

  return {
    office: { _id: callerOffice._id, name: callerOffice.name, type: callerOffice.type },
    goods: { _id: goods._id, name: goods.name, nameAm: goods.nameAm, unit: goods.unit, priceCeiling: goods.priceCeiling },
    periodKey: resolvedPeriodKey,
    availableStock,
    committedStock,
    uncommittedStock,
    totalNeed,
    exceedsStock: totalNeed > availableStock,
    shortageMode: Boolean(rule?.shortageMode),
    rows
  };
};

module.exports = {
  publishMonthlyAllocations,
  listAllocations,
  issueCollectionLetter,
  getCollectionLetter,
  getNeedSummary
};
