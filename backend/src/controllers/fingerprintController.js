const crypto = require('crypto');
const Beneficiary = require('../models/Beneficiary');
const User = require('../models/User');
const FingerprintVerification = require('../models/FingerprintVerification');
const { successResponse, errorResponse } = require('../utils/response');
const { logAudit } = require('../middleware/audit');

const VERIFICATION_TTL_MS = 5 * 60 * 1000;
const LOCKOUT_DURATION_MS = 10 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 3;

const getHmacSecret = () =>
  process.env.FINGERPRINT_HMAC_SECRET || process.env.JWT_SECRET || 'nsegds-simulated-fingerprint-secret';

const normalizeCode = (code) => String(code || '').trim().toUpperCase();

const hashFingerprintCode = (beneficiaryId, code) => {
  const normalized = normalizeCode(code);
  return crypto
    .createHmac('sha256', getHmacSecret())
    .update(`${beneficiaryId.toString()}:${normalized}`)
    .digest('hex');
};

const timingSafeEqualHex = (hexA, hexB) => {
  if (!hexA || !hexB || typeof hexA !== 'string' || typeof hexB !== 'string') return false;
  if (hexA.length !== hexB.length) return false;
  try {
    const bufA = Buffer.from(hexA, 'hex');
    const bufB = Buffer.from(hexB, 'hex');
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
};

const getUserLocationId = (user) => {
  if (!user || !user.locationId) return '';
  return (user.locationId._id || user.locationId).toString();
};

const getActorName = (user) => user?.fullName || user?.username || 'Unknown User';

/**
 * POST /api/v1/fingerprints/enroll
 * Kebele Officer enrolls a simulated fingerprint test code for Head or Authorized Proxy
 * in their own Kebele. Returns the generated test code ONCE; stores only HMAC hash.
 */
const enrollFingerprint = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId || req.user.locationId?.type !== 'kebele') {
      return errorResponse(res, 'Only a Kebele Officer can enroll simulated fingerprints', 403);
    }

    const { beneficiaryId, collectorType = 'HEAD', proxyName = '', proxyIdNumber = '' } = req.body || {};
    if (!beneficiaryId) {
      return errorResponse(res, 'beneficiaryId is required', 400);
    }

    const normalizedType = String(collectorType).toUpperCase() === 'PROXY' ? 'PROXY' : 'HEAD';
    if (normalizedType === 'PROXY' && (!String(proxyName).trim() || !String(proxyIdNumber).trim())) {
      return errorResponse(res, 'Proxy collector name and ID number are required for proxy enrollment', 400);
    }

    const beneficiary = await Beneficiary.findById(beneficiaryId);
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    if (beneficiary.kebeleId.toString() !== userLocId) {
      return errorResponse(res, 'Access denied: you can only enroll households in your own Kebele', 403);
    }

    const testCode = `FP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const codeHash = hashFingerprintCode(beneficiary._id, testCode);
    const now = new Date();
    const actorName = getActorName(req.user);

    if (!beneficiary.fingerprintSimulation) {
      beneficiary.fingerprintSimulation = {};
    }

    if (normalizedType === 'PROXY') {
      beneficiary.fingerprintSimulation.proxyHash = codeHash;
      beneficiary.fingerprintSimulation.proxyName = String(proxyName).trim();
      beneficiary.fingerprintSimulation.proxyIdNumber = String(proxyIdNumber).trim().toUpperCase();
      beneficiary.fingerprintSimulation.proxyEnrolledAt = now;
      beneficiary.fingerprintSimulation.proxyEnrolledBy = req.user._id;
      beneficiary.fingerprintSimulation.proxyEnrolledByName = actorName;
    } else {
      beneficiary.fingerprintSimulation.headHash = codeHash;
      beneficiary.fingerprintSimulation.headEnrolledAt = now;
      beneficiary.fingerprintSimulation.headEnrolledBy = req.user._id;
      beneficiary.fingerprintSimulation.headEnrolledByName = actorName;
    }

    await beneficiary.save();

    await logAudit(req, 'FINGERPRINT_ENROLL', 'Beneficiary', beneficiary._id, {
      actorName,
      collectorType: normalizedType,
      kebeleId: beneficiary.kebeleId,
      headName: beneficiary.headName,
      proxyName: normalizedType === 'PROXY' ? beneficiary.fingerprintSimulation.proxyName : undefined
    });

    return successResponse(
      res,
      {
        beneficiaryId: beneficiary._id,
        collectorType: normalizedType,
        testCode,
        enrolledAt: now,
        enrolledByName: actorName,
        proxyName: normalizedType === 'PROXY' ? beneficiary.fingerprintSimulation.proxyName : '',
        proxyIdNumber: normalizedType === 'PROXY' ? beneficiary.fingerprintSimulation.proxyIdNumber : ''
      },
      'Simulated fingerprint enrolled. Save this test code now; it will not be shown again.',
      201
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to enroll simulated fingerprint', 500);
  }
};

/**
 * POST /api/v1/fingerprints/verify
 * Kebele Distributer scans/enters simulated fingerprint test code for Head or Proxy.
 * Enforces 3-failure 10-minute household lockout and logs match/failure/lockout.
 */
const verifyFingerprint = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId || req.user.locationId?.type !== 'kebele') {
      return errorResponse(res, 'Only a Kebele Distributer can verify fingerprints during distribution', 403);
    }

    const { beneficiaryId, testCode, collectorType = 'HEAD' } = req.body || {};
    if (!beneficiaryId || !String(testCode || '').trim()) {
      return errorResponse(res, 'beneficiaryId and testCode are required', 400);
    }

    const normalizedType = String(collectorType).toUpperCase() === 'PROXY' ? 'PROXY' : 'HEAD';

    const beneficiary = await Beneficiary.findById(beneficiaryId).select(
      '+fingerprintSimulation.headHash +fingerprintSimulation.proxyHash'
    );
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    if (beneficiary.kebeleId.toString() !== userLocId) {
      return errorResponse(res, 'Access denied: household belongs to a different Kebele', 403);
    }

    const fp = beneficiary.fingerprintSimulation || {};
    const now = new Date();
    const actorName = getActorName(req.user);

    // Check 10-minute household lockout
    if (fp.lockoutUntil && now < new Date(fp.lockoutUntil)) {
      const minsLeft = Math.max(1, Math.ceil((new Date(fp.lockoutUntil) - now) / 60000));
      return errorResponse(
        res,
        `Fingerprint scanning (simulation) is locked for this household for ${minsLeft} more minute(s) due to repeated failed attempts. Only a Kebele Officer can override.`,
        423
      );
    }

    const storedHash = normalizedType === 'PROXY' ? fp.proxyHash : fp.headHash;
    if (!storedHash) {
      return errorResponse(
        res,
        `No simulated fingerprint enrolled for ${normalizedType === 'PROXY' ? 'the authorized proxy' : 'the household head'}.`,
        400
      );
    }

    const candidateHash = hashFingerprintCode(beneficiary._id, testCode);
    const isMatch = timingSafeEqualHex(storedHash, candidateHash);

    const collectorName =
      normalizedType === 'PROXY' ? fp.proxyName || 'Authorized Proxy' : beneficiary.headName;
    const collectorId =
      normalizedType === 'PROXY'
        ? fp.proxyIdNumber || ''
        : String(beneficiary.faydaId || beneficiary.idNumber || '').toUpperCase();

    if (isMatch) {
      beneficiary.fingerprintSimulation.consecutiveFailures = 0;
      beneficiary.fingerprintSimulation.lockoutUntil = null;
      await beneficiary.save();

      const expiresAt = new Date(now.getTime() + VERIFICATION_TTL_MS);
      const verification = await FingerprintVerification.create({
        beneficiaryId: beneficiary._id,
        kebeleId: beneficiary.kebeleId,
        distributerId: req.user._id,
        distributerName: actorName,
        collectorType: normalizedType,
        collectorName,
        collectorId,
        status: 'matched',
        used: false,
        expiresAt
      });

      await logAudit(req, 'FINGERPRINT_VERIFY_MATCH', 'FingerprintVerification', verification._id, {
        actorName,
        beneficiaryId: beneficiary._id,
        kebeleId: beneficiary.kebeleId,
        collectorType: normalizedType,
        headName: beneficiary.headName
      });

      return successResponse(
        res,
        {
          verificationId: verification._id,
          status: 'matched',
          collectorType: normalizedType,
          collectorName,
          expiresAt
        },
        'Fingerprint matched (Simulation). Valid for 5 minutes for one distribution.'
      );
    }

    // Failed scan path
    const nextFailures = Number(fp.consecutiveFailures || 0) + 1;
    let lockedOut = false;
    let lockoutUntil = null;

    if (nextFailures >= MAX_FAILED_ATTEMPTS) {
      lockedOut = true;
      lockoutUntil = new Date(now.getTime() + LOCKOUT_DURATION_MS);
      beneficiary.fingerprintSimulation.consecutiveFailures = 0;
      beneficiary.fingerprintSimulation.lockoutUntil = lockoutUntil;
    } else {
      beneficiary.fingerprintSimulation.consecutiveFailures = nextFailures;
    }
    await beneficiary.save();

    const failedRecord = await FingerprintVerification.create({
      beneficiaryId: beneficiary._id,
      kebeleId: beneficiary.kebeleId,
      distributerId: req.user._id,
      distributerName: actorName,
      collectorType: normalizedType,
      collectorName,
      collectorId,
      status: 'failed',
      used: false,
      expiresAt: now
    });

    await logAudit(req, 'FINGERPRINT_VERIFY_FAIL', 'FingerprintVerification', failedRecord._id, {
      actorName,
      beneficiaryId: beneficiary._id,
      kebeleId: beneficiary.kebeleId,
      collectorType: normalizedType,
      attemptNumber: nextFailures,
      headName: beneficiary.headName
    });

    if (lockedOut) {
      await logAudit(req, 'FINGERPRINT_LOCKOUT', 'Beneficiary', beneficiary._id, {
        actorName,
        beneficiaryId: beneficiary._id,
        kebeleId: beneficiary.kebeleId,
        lockoutUntil,
        headName: beneficiary.headName
      });
      return errorResponse(
        res,
        'Fingerprint did not match (Simulation). 3 consecutive failed scans — household locked for 10 minutes. Only a Kebele Officer can override.',
        423
      );
    }

    return errorResponse(
      res,
      `Fingerprint did not match (Simulation). Attempt ${nextFailures} of ${MAX_FAILED_ATTEMPTS}. Distribution blocked; a Kebele Officer must approve an override with a reason if needed.`,
      400
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to verify simulated fingerprint', 500);
  }
};

/**
 * POST /api/v1/fingerprints/override
 * Kebele Officer only: allows a one-time 5-minute override with a required reason
 * for a household in their own Kebele.
 */
const overrideFingerprint = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId || req.user.locationId?.type !== 'kebele') {
      return errorResponse(res, 'Only a Kebele Officer can approve a fingerprint override', 403);
    }

    const { beneficiaryId, distributerId, collectorType = 'HEAD', reason = '' } = req.body || {};
    const cleanReason = String(reason || '').trim();
    if (!beneficiaryId) {
      return errorResponse(res, 'beneficiaryId is required', 400);
    }
    if (cleanReason.length < 3) {
      return errorResponse(res, 'An override reason (at least 3 characters) is required', 400);
    }

    const beneficiary = await Beneficiary.findById(beneficiaryId);
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    if (beneficiary.kebeleId.toString() !== userLocId) {
      return errorResponse(res, 'Access denied: you can only override households in your own Kebele', 403);
    }

    let targetDistributer = null;
    if (distributerId) {
      targetDistributer = await User.findById(distributerId);
    } else {
      targetDistributer = await User.findOne({
        locationId: beneficiary.kebeleId,
        role: 'distributer',
        status: 'active'
      });
    }

    if (!targetDistributer || targetDistributer.role !== 'distributer') {
      return errorResponse(res, 'Valid Kebele Distributer is required for override', 400);
    }
    if ((targetDistributer.locationId?._id || targetDistributer.locationId)?.toString() !== userLocId) {
      return errorResponse(res, 'Distributer must belong to the same Kebele', 403);
    }

    const normalizedType = String(collectorType).toUpperCase() === 'PROXY' ? 'PROXY' : 'HEAD';
    const fp = beneficiary.fingerprintSimulation || {};
    const collectorName =
      normalizedType === 'PROXY' ? fp.proxyName || 'Authorized Proxy' : beneficiary.headName;
    const collectorId =
      normalizedType === 'PROXY'
        ? fp.proxyIdNumber || ''
        : String(beneficiary.faydaId || beneficiary.idNumber || '').toUpperCase();

    // Clear any active lockout on officer override
    if (!beneficiary.fingerprintSimulation) {
      beneficiary.fingerprintSimulation = {};
    }
    beneficiary.fingerprintSimulation.consecutiveFailures = 0;
    beneficiary.fingerprintSimulation.lockoutUntil = null;
    await beneficiary.save();

    const now = new Date();
    const expiresAt = new Date(now.getTime() + VERIFICATION_TTL_MS);
    const officerName = getActorName(req.user);

    const overrideRecord = await FingerprintVerification.create({
      beneficiaryId: beneficiary._id,
      kebeleId: beneficiary.kebeleId,
      distributerId: targetDistributer._id,
      distributerName: getActorName(targetDistributer),
      collectorType: normalizedType,
      collectorName,
      collectorId,
      status: 'overridden',
      overrideBy: req.user._id,
      overrideByName: officerName,
      overrideReason: cleanReason,
      used: false,
      expiresAt
    });

    await logAudit(req, 'FINGERPRINT_OVERRIDE', 'FingerprintVerification', overrideRecord._id, {
      actorName: officerName,
      beneficiaryId: beneficiary._id,
      kebeleId: beneficiary.kebeleId,
      distributerId: targetDistributer._id,
      distributerName: getActorName(targetDistributer),
      collectorType: normalizedType,
      reason: cleanReason,
      headName: beneficiary.headName
    });

    return successResponse(
      res,
      {
        verificationId: overrideRecord._id,
        status: 'overridden',
        collectorType: normalizedType,
        distributerId: targetDistributer._id,
        distributerName: getActorName(targetDistributer),
        overrideByName: officerName,
        overrideReason: cleanReason,
        expiresAt
      },
      'Fingerprint override approved by Kebele Officer (valid for 5 minutes).'
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to approve fingerprint override', 500);
  }
};

/**
 * GET /api/v1/fingerprints/status/:beneficiaryId
 * Non-sensitive enrollment, lockout, and active verification status for a household.
 */
const getHouseholdFingerprintStatus = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    const beneficiary = await Beneficiary.findById(req.params.beneficiaryId);
    if (!beneficiary) {
      return errorResponse(res, 'Household not found', 404);
    }

    if (userLocId && beneficiary.kebeleId.toString() !== userLocId) {
      return errorResponse(res, 'Access denied for this household', 403);
    }

    const fp = beneficiary.fingerprintSimulation || {};
    const now = new Date();
    const activeVerification = await FingerprintVerification.findOne({
      beneficiaryId: beneficiary._id,
      distributerId: req.user._id,
      status: { $in: ['matched', 'overridden'] },
      used: false,
      expiresAt: { $gt: now }
    }).sort({ createdAt: -1 });

    return successResponse(
      res,
      {
        beneficiaryId: beneficiary._id,
        headEnrolled: Boolean(fp.headEnrolledAt),
        headEnrolledAt: fp.headEnrolledAt || null,
        proxyEnrolled: Boolean(fp.proxyEnrolledAt),
        proxyName: fp.proxyName || '',
        proxyIdNumber: fp.proxyIdNumber || '',
        proxyEnrolledAt: fp.proxyEnrolledAt || null,
        consecutiveFailures: fp.consecutiveFailures || 0,
        lockoutUntil: fp.lockoutUntil && new Date(fp.lockoutUntil) > now ? fp.lockoutUntil : null,
        activeVerification: activeVerification
          ? {
              verificationId: activeVerification._id,
              status: activeVerification.status,
              collectorType: activeVerification.collectorType,
              overrideByName: activeVerification.overrideByName || '',
              overrideReason: activeVerification.overrideReason || '',
              expiresAt: activeVerification.expiresAt
            }
          : null
      },
      'Fingerprint simulation status retrieved'
    );
  } catch (err) {
    return errorResponse(res, 'Failed to fetch fingerprint status', 500);
  }
};

module.exports = {
  enrollFingerprint,
  verifyFingerprint,
  overrideFingerprint,
  getHouseholdFingerprintStatus
};
