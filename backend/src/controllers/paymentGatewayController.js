const PaymentTransaction = require('../models/PaymentTransaction');
const paymentGatewayService = require('../services/paymentGatewayService');
const { successResponse, errorResponse } = require('../utils/response');
const { canAccessLocation } = require('../utils/locationScope');
const { logAudit } = require('../middleware/audit');

const getUserLocationId = (user) => {
  if (!user || !user.locationId) return null;
  return (user.locationId._id || user.locationId).toString();
};

const listProviders = async (req, res) => {
  return successResponse(
    res,
    paymentGatewayService.getSampleProviders(),
    'Sample electronic payment providers retrieved'
  );
};

const initiatePayment = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId || req.user.locationId?.type !== 'kebele') {
      return errorResponse(res, 'Only a Kebele-level Distributer can initiate distribution payment', 403);
    }

    const kebeleId = req.body.kebeleId || userLocId;
    if (kebeleId.toString() !== userLocId) {
      return errorResponse(res, 'Access denied: cannot initiate payment outside your Kebele store', 403);
    }

    const tx = await paymentGatewayService.initiateSamplePayment({
      beneficiaryId: req.body.beneficiaryId,
      kebeleId,
      provider: req.body.provider,
      payerAccount: req.body.payerAccount,
      items: req.body.items,
      userId: req.user._id,
      allowedGots: Array.isArray(req.user.assignedGots) ? req.user.assignedGots : []
    });

    await logAudit(req, 'PAYMENT_SAMPLE_INITIATE', 'PaymentTransaction', tx._id, {
      reference: tx.reference,
      provider: tx.provider,
      amount: tx.amount,
      payerAccountMasked: tx.payerAccountMasked
    });

    return successResponse(res, tx, 'Sample electronic payment session initiated', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to initiate sample payment', err.statusCode || 400);
  }
};

const confirmPayment = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId || req.user.locationId?.type !== 'kebele') {
      return errorResponse(res, 'Only a Kebele-level Distributer can confirm distribution payment', 403);
    }

    const tx = await paymentGatewayService.confirmSamplePayment({
      reference: req.params.reference,
      kebeleId: userLocId,
      outcome: req.body.outcome,
      otp: req.body.otp,
      failureReason: req.body.failureReason
    });

    await logAudit(req, `PAYMENT_SAMPLE_${tx.status}`, 'PaymentTransaction', tx._id, {
      reference: tx.reference,
      provider: tx.provider,
      gatewayTransactionId: tx.gatewayTransactionId || null,
      failureReason: tx.failureReason || null
    });

    return successResponse(
      res,
      tx,
      tx.status === 'AUTHORIZED'
        ? 'Sample electronic payment authorized'
        : 'Sample electronic payment declined'
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to confirm sample payment', err.statusCode || 400);
  }
};

const getPaymentStatus = async (req, res) => {
  try {
    const cleanRef = String(req.params.reference || '').trim().toUpperCase();
    const tx = await PaymentTransaction.findOne({ reference: cleanRef })
      .populate('beneficiaryId', 'headName rationCardId')
      .populate('kebeleId', 'name nameAm code');

    if (!tx) {
      return errorResponse(res, `Payment reference '${cleanRef}' not found`, 404);
    }

    const allowed = await canAccessLocation(req.user, tx.kebeleId?._id || tx.kebeleId);
    if (!allowed) {
      return errorResponse(res, 'Access denied for this payment transaction', 403);
    }

    return successResponse(res, tx, 'Payment transaction retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch payment status', 500);
  }
};

module.exports = {
  listProviders,
  initiatePayment,
  confirmPayment,
  getPaymentStatus
};
