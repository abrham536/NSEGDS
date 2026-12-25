const { validate } = require('../src/middleware/validate');
const {
  maskPayerAccount,
  getSampleProviders
} = require('../src/services/paymentGatewayService');
const {
  initiatePaymentSchema,
  confirmPaymentSchema
} = require('../src/validators/paymentGatewayValidators');
const { recordDistributionSchema } = require('../src/validators/distributionValidators');

const createMockRes = () => {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  return { status, json };
};

const VALID_ID_1 = '65e000000000000000000001';
const VALID_ID_2 = '65e000000000000000000002';

describe('Sample Electronic Payment Gateway — Unit & Validation Tests', () => {
  it('masks payer phone and account numbers cleanly without exposing middle digits', () => {
    expect(maskPayerAccount('0911223344')).toBe('0911****44');
    expect(maskPayerAccount('1000123456789')).toBe('1000*******89');
    expect(maskPayerAccount('1234')).toBe('****');
  });

  it('exposes all three default sandbox payment providers', () => {
    const info = getSampleProviders();
    expect(info.mode).toBe('SANDBOX_SAMPLE');
    expect(info.sampleOtpHint).toBe('123456');
    expect(info.providers.map(p => p.code)).toEqual([
      'TELEBIRR_SAMPLE',
      'CBE_BIRR_SAMPLE',
      'CHAPA_SAMPLE'
    ]);
  });

  it('validates initiatePaymentSchema for supported sample provider and items', () => {
    const req = {
      body: {
        beneficiaryId: VALID_ID_1,
        provider: 'TELEBIRR_SAMPLE',
        payerAccount: '0911223344',
        items: [{ goodsId: VALID_ID_2, quantity: 3 }]
      },
      query: {},
      params: {}
    };
    const res = createMockRes();
    const next = jest.fn();

    validate(initiatePaymentSchema)(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('rejects initiatePaymentSchema with unsupported provider or short account', () => {
    const req = {
      body: {
        beneficiaryId: VALID_ID_1,
        provider: 'UNKNOWN_BANK',
        payerAccount: '123',
        items: [{ goodsId: VALID_ID_2, quantity: 3 }]
      },
      query: {},
      params: {}
    };
    const res = createMockRes();
    const next = jest.fn();

    validate(initiatePaymentSchema)(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('requires OTP on confirmPaymentSchema when outcome is success, allows fail without OTP', () => {
    const middleware = validate(confirmPaymentSchema);

    const reqMissingOtp = {
      params: { reference: 'PAY-201904-00001' },
      body: { outcome: 'success' },
      query: {}
    };
    const res1 = createMockRes();
    const next1 = jest.fn();
    middleware(reqMissingOtp, res1, next1);
    expect(next1).not.toHaveBeenCalled();
    expect(res1.status).toHaveBeenCalledWith(400);

    const reqFail = {
      params: { reference: 'PAY-201904-00001' },
      body: { outcome: 'fail', failureReason: 'Declined in demo' },
      query: {}
    };
    const res2 = createMockRes();
    const next2 = jest.fn();
    middleware(reqFail, res2, next2);
    expect(next2).toHaveBeenCalledTimes(1);
  });

  it('requires paymentReference on recordDistributionSchema when electronic method is chosen', () => {
    const middleware = validate(recordDistributionSchema);

    const reqNoRef = {
      body: {
        beneficiaryId: VALID_ID_1,
        items: [{ goodsId: VALID_ID_2, quantity: 2 }],
        payment: { method: 'TELEBIRR_SAMPLE' }
      },
      query: {},
      params: {}
    };
    const res1 = createMockRes();
    const next1 = jest.fn();
    middleware(reqNoRef, res1, next1);
    expect(next1).not.toHaveBeenCalled();
    expect(res1.status).toHaveBeenCalledWith(400);

    const reqCash = {
      body: {
        beneficiaryId: VALID_ID_1,
        items: [{ goodsId: VALID_ID_2, quantity: 2 }]
      },
      query: {},
      params: {}
    };
    const res2 = createMockRes();
    const next2 = jest.fn();
    middleware(reqCash, res2, next2);
    expect(next2).toHaveBeenCalledTimes(1);
  });
});
