const crypto = require('crypto');
const PaymentTransaction = require('../models/PaymentTransaction');
const Beneficiary = require('../models/Beneficiary');
const Goods = require('../models/Goods');
const Counter = require('../models/Counter');
const { getEthiopianPeriodKey } = require('../utils/ethiopianDate');

const SAMPLE_OTP_CODE = '123456';
const GATEWAY_EXPIRY_MINUTES = 15;

const SAMPLE_PROVIDERS = [
  {
    code: 'TELEBIRR_SAMPLE',
    name: 'Telebirr (Sample Gateway)',
    nameAm: 'ቴሌብር (ናሙና መግቢያ)',
    accountLabel: 'Telebirr Mobile Number (09... / 07...)',
    prefix: 'TB-SMPL',
    mode: 'SANDBOX_SAMPLE'
  },
  {
    code: 'CBE_BIRR_SAMPLE',
    name: 'CBE Birr (Sample Gateway)',
    nameAm: 'ሲቢኢ ብር (ናሙና መግቢያ)',
    accountLabel: 'CBE Birr Phone / Account',
    prefix: 'CBE-SMPL',
    mode: 'SANDBOX_SAMPLE'
  },
  {
    code: 'CHAPA_SAMPLE',
    name: 'Chapa Checkout (Sample Gateway)',
    nameAm: 'ቻፓ (ናሙና መግቢያ)',
    accountLabel: 'Payer Phone / Wallet ID',
    prefix: 'CHP-SMPL',
    mode: 'SANDBOX_SAMPLE'
  }
];

const getProviderMeta = (providerCode) =>
  SAMPLE_PROVIDERS.find(p => p.code === providerCode) || null;

/**
 * Masks sensitive account/phone digits for safe display and storage.
 */
const maskPayerAccount = (rawAccount) => {
  const clean = String(rawAccount || '').replace(/\s+/g, '');
  if (clean.length <= 4) return '****';
  if (clean.length <= 6) {
    return `${clean.slice(0, 2)}${'*'.repeat(clean.length - 4)}${clean.slice(-2)}`;
  }
  return `${clean.slice(0, 4)}${'*'.repeat(clean.length - 6)}${clean.slice(-2)}`;
};

const getSampleProviders = () => ({
  mode: 'SANDBOX_SAMPLE',
  sampleOtpHint: SAMPLE_OTP_CODE,
  providers: SAMPLE_PROVIDERS
});

const initiateSamplePayment = async ({
  beneficiaryId,
  kebeleId,
  provider,
  payerAccount,
  items,
  userId,
  allowedGots = []
}) => {
  const providerMeta = getProviderMeta(provider);
  if (!providerMeta) {
    throw new Error(`Unsupported sample payment provider: ${provider}`);
  }

  const beneficiary = await Beneficiary.findById(beneficiaryId);
  if (!beneficiary) {
    throw new Error('Beneficiary not found');
  }
  if (beneficiary.status !== 'verified') {
    throw new Error(
      `Payment blocked: Household status is '${beneficiary.status}'. Only 'verified' households can pay for distribution.`
    );
  }
  if (beneficiary.kebeleId.toString() !== kebeleId.toString()) {
    throw new Error('Payment blocked: Household does not belong to this Kebele office.');
  }

  const cleanAllowedGots = Array.isArray(allowedGots)
    ? allowedGots.map(g => String(g || '').trim()).filter(Boolean)
    : [];
  if (cleanAllowedGots.length > 0) {
    const householdGot = String(beneficiary.got || '').trim();
    const isGotMatch = cleanAllowedGots.some(g => g.toLowerCase() === householdGot.toLowerCase());
    if (!isGotMatch) {
      const err = new Error(
        `Access denied (Option B): Household belongs to "${householdGot || 'Unassigned'}", while your account is assigned strictly to: ${cleanAllowedGots.join(', ')}.`
      );
      err.statusCode = 403;
      throw err;
    }
  }

  const goodsIds = items.map(i => i.goodsId);
  const goodsDocs = await Goods.find({ _id: { $in: goodsIds } });
  const goodsMap = new Map(goodsDocs.map(g => [g._id.toString(), g]));

  const snapshotItems = [];
  let totalAmount = 0;

  for (const item of items) {
    const goods = goodsMap.get(String(item.goodsId));
    if (!goods) {
      throw new Error('Commodity not found');
    }
    const qty = Number(item.quantity);
    const unitPrice = item.unitPrice !== undefined ? Number(item.unitPrice) : Number(goods.priceCeiling || 0);
    if (goods.priceCeiling > 0 && unitPrice > goods.priceCeiling) {
      throw new Error(
        `Price ceiling violation: Charged price (${unitPrice}) exceeds official ceiling (${goods.priceCeiling}) for ${goods.name}.`
      );
    }
    const subtotal = Number((qty * unitPrice).toFixed(2));
    totalAmount += subtotal;
    snapshotItems.push({
      goodsId: goods._id,
      quantity: qty,
      unitPrice,
      subtotal
    });
  }

  totalAmount = Number(totalAmount.toFixed(2));
  if (totalAmount <= 0) {
    throw new Error('Electronic payment is only required when total payable ETB is greater than zero.');
  }

  const periodKey = getEthiopianPeriodKey(new Date());
  const seq = await Counter.getNextSequence(`PAY-SAMPLE-${periodKey}`);
  const reference = `PAY-${periodKey.replace('-', '')}-${String(seq).padStart(5, '0')}`;
  const expiresAt = new Date(Date.now() + GATEWAY_EXPIRY_MINUTES * 60 * 1000);

  const tx = await PaymentTransaction.create({
    reference,
    provider,
    mode: 'SANDBOX_SAMPLE',
    beneficiaryId,
    kebeleId,
    periodKey,
    items: snapshotItems,
    amount: totalAmount,
    currency: 'ETB',
    payerAccountMasked: maskPayerAccount(payerAccount),
    status: 'PENDING',
    sampleOtpHint: SAMPLE_OTP_CODE,
    createdBy: userId,
    expiresAt
  });

  return tx;
};

const confirmSamplePayment = async ({ reference, kebeleId, outcome = 'success', otp = '', failureReason = '' }) => {
  const cleanRef = String(reference || '').trim().toUpperCase();
  const tx = await PaymentTransaction.findOne({ reference: cleanRef });
  if (!tx) {
    const err = new Error(`Sample payment reference '${cleanRef}' not found`);
    err.statusCode = 404;
    throw err;
  }

  if (tx.kebeleId.toString() !== kebeleId.toString()) {
    const err = new Error('Access denied: payment belongs to another Kebele office');
    err.statusCode = 403;
    throw err;
  }

  if (tx.status !== 'PENDING') {
    throw new Error(`Payment '${cleanRef}' cannot be confirmed because its status is '${tx.status}'`);
  }

  if (new Date() > new Date(tx.expiresAt)) {
    tx.status = 'FAILED';
    tx.failureReason = 'Sample payment session expired (15-minute window elapsed)';
    await tx.save();
    throw new Error(tx.failureReason);
  }

  if (outcome === 'fail') {
    tx.status = 'FAILED';
    tx.failureReason = (failureReason || 'Payment declined in sample gateway simulation').trim();
    await tx.save();
    return tx;
  }

  if (String(otp || '').trim() !== SAMPLE_OTP_CODE) {
    throw new Error(`Invalid sample gateway OTP. Use demo OTP '${SAMPLE_OTP_CODE}' to authorize.`);
  }

  const providerMeta = getProviderMeta(tx.provider);
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  tx.status = 'AUTHORIZED';
  tx.gatewayTransactionId = `${providerMeta?.prefix || 'GW-SMPL'}-${randomSuffix}`;
  tx.authorizedAt = new Date();
  await tx.save();

  return tx;
};

module.exports = {
  SAMPLE_OTP_CODE,
  SAMPLE_PROVIDERS,
  maskPayerAccount,
  getSampleProviders,
  initiateSamplePayment,
  confirmSamplePayment
};
