const mongoose = require('mongoose');
const Distribution = require('../models/Distribution');
const Beneficiary = require('../models/Beneficiary');
const Goods = require('../models/Goods');
const QuotaRule = require('../models/QuotaRule');
const QuotaBalance = require('../models/QuotaBalance');
const Location = require('../models/Location');
const Counter = require('../models/Counter');
const Setting = require('../models/Setting');
const PaymentTransaction = require('../models/PaymentTransaction');
const FingerprintVerification = require('../models/FingerprintVerification');
const inventoryService = require('./inventoryService');
const { getEthiopianPeriodKey } = require('../utils/ethiopianDate');
const { notifyUsers, resolveNotificationsForRef } = require('../utils/notify');
const { computeAllowedQuota, resolveEffectiveTiers } = require('../utils/quotaHelper');

const normalizeId = val => String(val || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();

const getCurrentPeriodKey = () => getEthiopianPeriodKey(new Date());

/**
 * Calculates quota status for a beneficiary in a given Ethiopian-calendar month.
 */
const getBeneficiaryQuotaStatus = async (beneficiaryId, periodKey = getCurrentPeriodKey()) => {
  const beneficiary = await Beneficiary.findById(beneficiaryId);
  if (!beneficiary) {
    throw new Error('Beneficiary not found');
  }

  const activeRules = await QuotaRule.find({ active: true }).populate('goodsId');
  const balances = await QuotaBalance.find({ beneficiaryId, periodKey });

  const quotaItems = activeRules.map(rule => {
    const allowed = computeAllowedQuota(rule, beneficiary.familySize, { woredaId: beneficiary.woredaId });
    const resolved = resolveEffectiveTiers(rule, { woredaId: beneficiary.woredaId });

    const balanceDoc = balances.find(
      b => b.goodsId.toString() === rule.goodsId._id.toString()
    );

    const used = balanceDoc ? balanceDoc.used : 0;
    const remaining = Math.max(0, allowed - used);

    return {
      goods: rule.goodsId,
      periodKey,
      allowed,
      used,
      remaining,
      quantityPerPerson: rule.quantityPerPerson,
      minPerHousehold: rule.minPerHousehold || 0,
      maxPerHousehold: rule.maxPerHousehold,
      familyTiers: resolved.tiers || rule.familyTiers || [],
      quotaMode: resolved.mode || 'formula'
    };
  });

  return {
    beneficiary,
    periodKey,
    quotas: quotaItems
  };
};

/**
 * Generate sequential receipt number:
 * RC-<KEBELE_CODE>-<EC_PERIOD>-<SEQ>
 */
const generateReceiptNo = async (kebeleId, periodKey, session = null) => {
  const kebele = await Location.findById(kebeleId).session(session || null);
  const kebeleCode = kebele ? kebele.code.replace(/[^A-Z0-9]/gi, '') : 'KEB';
  const counterKey = `RC-${kebeleCode}-${periodKey}`;
  const seq = await Counter.getNextSequence(counterKey, session);
  return `RC-${kebeleCode}-${periodKey}-${String(seq).padStart(4, '0')}`;
};

/**
 * W4 (BR-09, BR-12, BR-13, BR-14, BR-15, BR-20):
 * Atomic distribution by Kebele Distributer:
 * 1. Validates household is verified, not suspended, and belongs to this Kebele.
 * 2. Validates collector (Head or Proxy with name + ID).
 * 3. Checks remaining Ethiopian-month quota (allows split visits until used up).
 * 4. Enforces optional Goods.priceCeiling.
 * 5. Deducts Kebele Inventory via FEFO (expired blocked), updates QuotaBalance, saves Distribution.
 * 6. Notifies Kebele Officer on quota block or if same proxy collects for > 3 households in a month.
 */
const executeDistribution = async ({
  beneficiaryId,
  kebeleId,
  items,
  collectedBy = null,
  payment = null,
  userId,
  allowedGots = []
}) => {
  const periodKey = getCurrentPeriodKey();
  const session = await mongoose.startSession();
  session.startTransaction();

  let quotaBlockPayload = null;

  try {
    const beneficiary = await Beneficiary.findById(beneficiaryId).session(session);
    if (!beneficiary) {
      throw new Error('Beneficiary not found');
    }

    if (beneficiary.status !== 'verified') {
      throw new Error(
        `Distribution blocked: Household status is '${beneficiary.status}'. Only 'verified' households can receive goods.`
      );
    }

    if (beneficiary.kebeleId.toString() !== kebeleId.toString()) {
      throw new Error('Distribution blocked: Household does not belong to this Kebele office.');
    }

    const cleanAllowedGots = Array.isArray(allowedGots)
      ? allowedGots.map(g => String(g || '').trim()).filter(Boolean)
      : [];
    if (cleanAllowedGots.length > 0) {
      const householdGot = String(beneficiary.got || '').trim();
      const isGotMatch = cleanAllowedGots.some(
        g => g.toLowerCase() === householdGot.toLowerCase()
      );
      if (!isGotMatch) {
        const err = new Error(
          `Access denied (Option B): Household belongs to "${householdGot || 'Unassigned'}", while your account is assigned strictly to: ${cleanAllowedGots.join(', ')}.`
        );
        err.statusCode = 403;
        throw err;
      }
    }

    // BR-20: Resolve Head or Proxy Collector
    const isProxy = collectedBy && collectedBy.collectorType === 'PROXY';
    const collectorType = isProxy ? 'PROXY' : 'HEAD';
    const collectorName = isProxy
      ? String(collectedBy.collectorName || '').trim()
      : beneficiary.headName;
    const collectorId = isProxy
      ? String(collectedBy.collectorId || '').trim().toUpperCase()
      : String(beneficiary.faydaId || beneficiary.idNumber || '').trim().toUpperCase();

    if (isProxy && (!collectorName || !collectorId)) {
      throw new Error('Proxy collector name and ID number are required when someone other than the head collects.');
    }

    // Simulated Fingerprint Verification check (when setting is ON)
    const fpSetting = await Setting.findOne({ key: 'fingerprintSimulationEnabled' }).session(session);
    const fpEnabled = fpSetting?.value === true || fpSetting?.value === 'true';
    let activeFpVerification = null;
    if (fpEnabled) {
      activeFpVerification = await FingerprintVerification.findOne({
        beneficiaryId,
        distributerId: userId,
        collectorType,
        status: { $in: ['matched', 'overridden'] },
        used: false,
        expiresAt: { $gt: new Date() }
      })
        .sort({ createdAt: -1 })
        .session(session);

      if (!activeFpVerification) {
        const err = new Error(
          `Fingerprint verification (Simulation) is required within the last 5 minutes for this household, collector (${collectorType}), and Distributer.`
        );
        err.statusCode = 403;
        throw err;
      }
    }

    const distributionItems = [];
    let totalCash = 0;

    for (const item of items) {
      const goodsId = item.goodsId;
      const requestedQty = Number(item.quantity);

      if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
        throw new Error('Quantity to distribute must be greater than zero');
      }

      const goods = await Goods.findById(goodsId).session(session);
      if (!goods) {
        throw new Error('Commodity not found');
      }

      // Check optional price ceiling
      const unitPrice = item.unitPrice !== undefined ? Number(item.unitPrice) : Number(goods.priceCeiling || 0);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error(`Invalid unit price for ${goods.name}`);
      }
      if (goods.priceCeiling > 0 && unitPrice > goods.priceCeiling) {
        throw new Error(
          `Price ceiling violation: Charged price (${unitPrice}) exceeds official ceiling (${goods.priceCeiling}) for ${goods.name}.`
        );
      }

      // Check active Quota Rule (BR-12)
      const rule = await QuotaRule.findOne({ goodsId, active: true }).session(session);
      if (!rule) {
        throw new Error(`No active quota rule configured for ${goods.name}`);
      }

      const allowedTotal = computeAllowedQuota(rule, beneficiary.familySize, { woredaId: beneficiary.woredaId });

      let balance = await QuotaBalance.findOne({
        beneficiaryId,
        goodsId,
        periodKey
      }).session(session);

      if (!balance) {
        const created = await QuotaBalance.create(
          [
            {
              beneficiaryId,
              goodsId,
              periodKey,
              allowed: allowedTotal,
              used: 0
            }
          ],
          { session }
        );
        balance = created[0];
      } else if (balance.allowed !== allowedTotal) {
        // Keep allowed synced with current active familySize / updated rule if needed
        balance.allowed = allowedTotal;
      }

      const newUsed = balance.used + requestedQty;
      if (newUsed > balance.allowed) {
        quotaBlockPayload = {
          locationId: kebeleId,
          goodsId,
          refId: beneficiaryId,
          message: `Quota block: Attempted ${requestedQty} ${goods.unit} of ${goods.name} for "${beneficiary.headName}" exceeds remaining quota (${Math.max(0, balance.allowed - balance.used)} ${goods.unit}).`
        };

        throw new Error(
          `Distribution exceeds monthly quota for ${goods.name}. Allowed: ${balance.allowed}, Already used: ${balance.used}, Remaining: ${Math.max(0, balance.allowed - balance.used)}, Attempted: ${requestedQty}`
        );
      }

      // Deduct stock via FEFO (BR-06)
      const consumedBatches = await inventoryService.deductStockFEFO({
        locationId: kebeleId,
        goodsId,
        quantityRequired: requestedQty,
        movementType: 'distribution',
        refType: 'distribution',
        reason: `Distribution to ${beneficiary.headName} (${beneficiary.idNumber})`,
        userId,
        session
      });

      for (const c of consumedBatches) {
        const subtotal = Number((c.quantity * unitPrice).toFixed(2));
        totalCash += subtotal;
        distributionItems.push({
          goodsId,
          batchNumber: c.batchNumber,
          quantity: c.quantity,
          unitPrice,
          subtotal
        });
      }

      balance.used = newUsed;
      await balance.save({ session });
    }

    const receiptNo = await generateReceiptNo(kebeleId, periodKey, session);
    const finalTotalCash = Number(totalCash.toFixed(2));

    // Resolve Cash vs Sample Electronic Payment Gateway settlement
    const paymentMethod = payment?.method || 'CASH';
    let paymentStatus = finalTotalCash > 0 ? 'PAID' : 'NOT_REQUIRED';
    let paymentReference = '';
    let paymentGatewayRef = '';
    let paymentAccountMasked = '';
    let linkedPaymentTx = null;

    if (paymentMethod !== 'CASH') {
      const refCode = String(payment?.paymentReference || '').trim().toUpperCase();
      if (!refCode) {
        throw new Error('Sample payment reference is required for electronic payment');
      }

      linkedPaymentTx = await PaymentTransaction.findOne({ reference: refCode }).session(session);
      if (!linkedPaymentTx) {
        throw new Error(`Sample payment reference '${refCode}' not found`);
      }
      if (linkedPaymentTx.provider !== paymentMethod) {
        throw new Error(`Payment provider mismatch: expected '${linkedPaymentTx.provider}', got '${paymentMethod}'`);
      }
      if (linkedPaymentTx.beneficiaryId.toString() !== beneficiaryId.toString()) {
        throw new Error('Sample payment belongs to a different household');
      }
      if (linkedPaymentTx.kebeleId.toString() !== kebeleId.toString()) {
        throw new Error('Sample payment belongs to a different Kebele office');
      }
      if (linkedPaymentTx.status !== 'AUTHORIZED') {
        throw new Error(`Sample payment '${refCode}' must be AUTHORIZED before distribution (current status: '${linkedPaymentTx.status}')`);
      }
      if (new Date() > new Date(linkedPaymentTx.expiresAt)) {
        throw new Error(`Sample payment '${refCode}' has expired. Please initiate a new payment.`);
      }
      if (Math.abs(Number(linkedPaymentTx.amount) - finalTotalCash) > 0.01) {
        throw new Error(
          `Payment amount mismatch: authorized ${linkedPaymentTx.amount} ETB, distribution requires ${finalTotalCash} ETB.`
        );
      }

      // Verify item quantities match the authorized payment snapshot
      const txQtyMap = new Map(linkedPaymentTx.items.map(i => [i.goodsId.toString(), Number(i.quantity)]));
      for (const reqItem of items) {
        const expectedQty = txQtyMap.get(String(reqItem.goodsId));
        if (expectedQty === undefined || Math.abs(expectedQty - Number(reqItem.quantity)) > 0.01) {
          throw new Error('Distribution item quantities changed after payment authorization. Please re-initiate payment.');
        }
      }

      paymentStatus = 'PAID';
      paymentReference = linkedPaymentTx.reference;
      paymentGatewayRef = linkedPaymentTx.gatewayTransactionId;
      paymentAccountMasked = linkedPaymentTx.payerAccountMasked;
    }

    const [distribution] = await Distribution.create(
      [
        {
          receiptNo,
          beneficiaryId,
          kebeleId,
          periodKey,
          items: distributionItems,
          totalCash: finalTotalCash,
          paymentMethod,
          paymentStatus,
          paymentReference,
          paymentGatewayRef,
          paymentAccountMasked,
          collectorType,
          collectorName,
          collectorId,
          normalizedCollectorId: normalizeId(collectorId),
          verificationMethod: activeFpVerification
            ? (activeFpVerification.status === 'overridden' ? 'officer_override' : 'fingerprint')
            : 'none',
          verificationOverrideBy: activeFpVerification?.overrideBy || null,
          verificationOverrideByName: activeFpVerification?.overrideByName || '',
          verificationOverrideReason: activeFpVerification?.overrideReason || '',
          fingerprintVerificationId: activeFpVerification?._id || null,
          status: 'Completed',
          distributedBy: userId,
          distributedAt: new Date()
        }
      ],
      { session }
    );

    if (activeFpVerification) {
      activeFpVerification.used = true;
      activeFpVerification.usedAt = new Date();
      activeFpVerification.distributionId = distribution._id;
      await activeFpVerification.save({ session });
    }

    if (linkedPaymentTx) {
      linkedPaymentTx.status = 'COMPLETED';
      linkedPaymentTx.distributionId = distribution._id;
      linkedPaymentTx.receiptNo = receiptNo;
      linkedPaymentTx.completedAt = new Date();
      await linkedPaymentTx.save({ session });
    }

    await session.commitTransaction();

    // BR-20 Warning (post-commit, non-blocking): same proxy collector for > 3 households in 1 month
    if (collectorType === 'PROXY' && distribution.normalizedCollectorId) {
      const limitSetting = await Setting.findOne({ key: 'proxyHouseholdWarningLimit' });
      const warningLimit = limitSetting ? Number(limitSetting.value) : 3;

      const distinctHouseholds = await Distribution.distinct('beneficiaryId', {
        kebeleId,
        periodKey,
        collectorType: 'PROXY',
        normalizedCollectorId: distribution.normalizedCollectorId,
        isReversalRecord: { $ne: true },
        status: { $ne: 'Reversed' }
      });

      if (distinctHouseholds.length > warningLimit) {
        await notifyUsers({
          locationId: kebeleId,
          roles: ['kebele_officer'],
          category: 'alert',
          type: 'proxy_collector_warning',
          refType: 'Distribution',
          refId: distribution._id,
          message: `Warning: Proxy collector "${collectorName}" (ID: ${collectorId}) has collected for ${distinctHouseholds.length} different households in ${periodKey} (threshold: ${warningLimit}).`
        });
      }
    }

    return distribution;
  } catch (err) {
    await session.abortTransaction();

    // BR-13: Send notification to Kebele Officer after abort so it persists
    if (quotaBlockPayload) {
      await notifyUsers({
        locationId: quotaBlockPayload.locationId,
        roles: ['kebele_officer'],
        category: 'alert',
        type: 'quota_blocked',
        goodsId: quotaBlockPayload.goodsId,
        refType: 'Beneficiary',
        refId: quotaBlockPayload.refId,
        message: quotaBlockPayload.message
      });
    }

    throw err;
  } finally {
    session.endSession();
  }
};

/**
 * W8 Step 1 (BR-21): Kebele Distributer requests reversal within 7 days (once per distribution).
 */
const requestDistributionReversal = async ({ distributionId, reason, kebeleId, userId }) => {
  const distribution = await Distribution.findById(distributionId);
  if (!distribution) {
    throw new Error('Distribution record not found');
  }
  if (distribution.kebeleId.toString() !== kebeleId.toString()) {
    throw new Error('Access denied: distribution belongs to another Kebele');
  }
  if (distribution.isReversalRecord) {
    throw new Error('Cannot reverse a reversal record');
  }
  if (distribution.status === 'Reversed') {
    throw new Error('BR-21: A distribution can be reversed only once');
  }
  if (distribution.status === 'Reversal requested') {
    throw new Error('A reversal request is already pending for this distribution');
  }
  if (distribution.reversalDecidedAt) {
    throw new Error('BR-21: A reversal was already processed for this distribution');
  }

  const windowSetting = await Setting.findOne({ key: 'reversalWindowDays' });
  const maxDays = windowSetting ? Number(windowSetting.value) : 7;
  const ageDays = (Date.now() - new Date(distribution.distributedAt).getTime()) / (1000 * 60 * 60 * 24);
  if (ageDays > maxDays) {
    throw new Error(`BR-21: Distributions can only be reversed within ${maxDays} days of issue`);
  }

  distribution.status = 'Reversal requested';
  distribution.reversalReason = reason.trim();
  distribution.reversalRequestedBy = userId;
  distribution.reversalRequestedAt = new Date();
  await distribution.save();

  await notifyUsers({
    locationId: distribution.kebeleId,
    roles: ['kebele_officer'],
    category: 'workflow',
    type: 'reversal_requested',
    refType: 'Distribution',
    refId: distribution._id,
    message: `Reversal requested for receipt ${distribution.receiptNo}: ${distribution.reversalReason}.`
  });

  return distribution;
};

/**
 * W8 Step 2 (BR-21, BR-14): Kebele Officer approves or rejects distribution reversal.
 * On approval in one transaction: restores stock to exact batch, reduces QuotaBalance.used, creates linked reversal record.
 */
const decideDistributionReversal = async ({ distributionId, decision, decisionNote = '', kebeleId, userId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const distribution = await Distribution.findById(distributionId).session(session);
    if (!distribution) {
      throw new Error('Distribution record not found');
    }
    if (distribution.kebeleId.toString() !== kebeleId.toString()) {
      throw new Error('Access denied: distribution belongs to another Kebele');
    }
    if (distribution.status !== 'Reversal requested') {
      throw new Error(`Cannot decide reversal for distribution with status '${distribution.status}'`);
    }

    if (decision === 'reject') {
      if (!decisionNote || !decisionNote.trim()) {
        throw new Error('A written reason is required to reject a reversal request');
      }
      distribution.status = 'Completed';
      distribution.reversalDecidedBy = userId;
      distribution.reversalDecidedAt = new Date();
      distribution.reversalDecisionNote = decisionNote.trim();
      await distribution.save({ session });
      await session.commitTransaction();

      await resolveNotificationsForRef({ refType: 'Distribution', refId: distribution._id });

      await notifyUsers({
        userIds: [distribution.reversalRequestedBy, distribution.distributedBy],
        locationId: distribution.kebeleId,
        roles: ['distributer'],
        category: 'workflow',
        type: 'reversal_rejected',
        refType: 'Distribution',
        refId: distribution._id,
        message: `Reversal request for receipt ${distribution.receiptNo} was rejected: ${distribution.reversalDecisionNote}.`
      });

      return { original: distribution, reversalRecord: null };
    }

    if (decision === 'approve') {
      // 1. Restore stock to exact same batch(es) and reduce QuotaBalance per goodsId
      const qtyByGoods = {};
      for (const item of distribution.items) {
        await inventoryService.restoreStockToBatch({
          locationId: distribution.kebeleId,
          goodsId: item.goodsId,
          batchNumber: item.batchNumber,
          quantity: item.quantity,
          refType: 'distribution_reversal',
          refId: distribution._id,
          reason: `Reversal of ${distribution.receiptNo}: ${distribution.reversalReason}`,
          userId,
          session
        });

        const gid = item.goodsId.toString();
        qtyByGoods[gid] = (qtyByGoods[gid] || 0) + item.quantity;
      }

      for (const [gid, qty] of Object.entries(qtyByGoods)) {
        const balance = await QuotaBalance.findOne({
          beneficiaryId: distribution.beneficiaryId,
          goodsId: gid,
          periodKey: distribution.periodKey
        }).session(session);

        if (balance) {
          balance.used = Math.max(0, Number((balance.used - qty).toFixed(4)));
          await balance.save({ session });
        }
      }

      // 2. Mark original distribution as Reversed (never edited/deleted) & refund sample payment if electronic
      let refundRef = '';
      if (distribution.paymentMethod && distribution.paymentMethod !== 'CASH' && distribution.paymentReference) {
        const paymentTx = await PaymentTransaction.findOne({
          reference: distribution.paymentReference
        }).session(session);
        refundRef = `REF-${distribution.receiptNo}`;
        if (paymentTx && paymentTx.status === 'COMPLETED') {
          paymentTx.status = 'REFUNDED';
          paymentTx.refundReference = refundRef;
          paymentTx.refundedAt = new Date();
          await paymentTx.save({ session });
        }
        distribution.paymentStatus = 'REFUNDED';
        distribution.paymentRefundRef = refundRef;
      }

      distribution.status = 'Reversed';
      distribution.reversalDecidedBy = userId;
      distribution.reversalDecidedAt = new Date();
      distribution.reversalDecisionNote = (decisionNote || 'Approved by Kebele Officer').trim();
      await distribution.save({ session });

      // 3. Create linked reversal record pointing to original receipt
      const [reversalRecord] = await Distribution.create(
        [
          {
            receiptNo: `REV-${distribution.receiptNo}`,
            beneficiaryId: distribution.beneficiaryId,
            kebeleId: distribution.kebeleId,
            periodKey: distribution.periodKey,
            items: distribution.items,
            totalCash: distribution.totalCash,
            paymentMethod: distribution.paymentMethod || 'CASH',
            paymentStatus: distribution.paymentStatus || 'PAID',
            paymentReference: distribution.paymentReference || '',
            paymentGatewayRef: distribution.paymentGatewayRef || '',
            paymentAccountMasked: distribution.paymentAccountMasked || '',
            paymentRefundRef: refundRef || distribution.paymentRefundRef || '',
            collectorType: distribution.collectorType,
            collectorName: distribution.collectorName,
            collectorId: distribution.collectorId,
            normalizedCollectorId: distribution.normalizedCollectorId,
            status: 'Reversed',
            isReversalRecord: true,
            reversalOf: distribution._id,
            reversalReason: distribution.reversalReason,
            reversalRequestedBy: distribution.reversalRequestedBy,
            reversalRequestedAt: distribution.reversalRequestedAt,
            reversalDecidedBy: userId,
            reversalDecidedAt: new Date(),
            reversalDecisionNote: distribution.reversalDecisionNote,
            distributedBy: userId,
            distributedAt: new Date()
          }
        ],
        { session }
      );

      await session.commitTransaction();

      await resolveNotificationsForRef({ refType: 'Distribution', refId: distribution._id });

      await notifyUsers({
        userIds: [distribution.reversalRequestedBy, distribution.distributedBy],
        locationId: distribution.kebeleId,
        roles: ['distributer'],
        category: 'workflow',
        type: 'reversal_approved',
        refType: 'Distribution',
        refId: distribution._id,
        message: `Reversal approved for receipt ${distribution.receiptNo}. Stock and household quota restored.`
      });

      return { original: distribution, reversalRecord };
    }

    throw new Error(`Invalid decision: ${decision}`);
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

module.exports = {
  getCurrentPeriodKey,
  getBeneficiaryQuotaStatus,
  executeDistribution,
  requestDistributionReversal,
  decideDistributionReversal
};
