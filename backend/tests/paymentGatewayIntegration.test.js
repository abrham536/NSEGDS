require('./setup');
const request = require('supertest');
const app = require('../src/app');
const Location = require('../src/models/Location');
const User = require('../src/models/User');
const Goods = require('../src/models/Goods');
const QuotaRule = require('../src/models/QuotaRule');
const Inventory = require('../src/models/Inventory');
const PaymentTransaction = require('../src/models/PaymentTransaction');

describe('Sample Electronic Payment Gateway Integration Flow', () => {
  let zoneOfficerToken;
  let woredaOfficerToken;
  let kebeleOfficerToken;
  let kebeleDistToken;
  let kebele;
  let sugar;
  let verifiedHouseholdId;

  const loginAs = async (username, password = 'Strong#Pass2026!') => {
    const res = await request(app).post('/api/v1/auth/login').send({ username, password });
    expect(res.status).toBe(200);
    return res.body.data.token;
  };

  beforeEach(async () => {
    const pwd = await User.hashPassword('Strong#Pass2026!');

    const zone = await Location.create({
      name: 'North Shewa Zone',
      code: 'NSZ',
      type: 'zone',
      adminType: 'ZONE'
    });
    const woreda = await Location.create({
      name: 'Debre Berhan City',
      code: 'NSZ-W01',
      type: 'woreda',
      adminType: 'CITY_ADMIN',
      parentId: zone._id
    });
    kebele = await Location.create({
      name: 'Baso Kebele',
      code: 'NSZ-W01-K04',
      type: 'kebele',
      adminType: 'KEBELE',
      parentId: woreda._id,
      gots: ['Got 01']
    });

    await User.create([
      { fullName: 'Zone Officer', username: 'zone_off', passwordHash: pwd, role: 'zone_officer', locationId: zone._id },
      { fullName: 'Woreda Officer', username: 'woreda_off', passwordHash: pwd, role: 'woreda_officer', locationId: woreda._id },
      { fullName: 'Kebele Officer', username: 'kebele_off', passwordHash: pwd, role: 'kebele_officer', locationId: kebele._id },
      { fullName: 'Kebele Distributer', username: 'kebele_dist', passwordHash: pwd, role: 'distributer', locationId: kebele._id }
    ]);

    zoneOfficerToken = await loginAs('zone_off');
    woredaOfficerToken = await loginAs('woreda_off');
    kebeleOfficerToken = await loginAs('kebele_off');
    kebeleDistToken = await loginAs('kebele_dist');

    sugar = await Goods.create({
      name: 'Sugar',
      unit: 'kg',
      priceCeiling: 75,
      defaultQuotaPerPerson: 3,
      defaultMaxPerHousehold: 10
    });

    await QuotaRule.create({
      goodsId: sugar._id,
      quantityPerPerson: 3,
      maxPerHousehold: 10,
      active: true
    });

    await Inventory.create({
      locationId: kebele._id,
      goodsId: sugar._id,
      batchNumber: 'SUG-KEB-01',
      quantity: 500,
      originalQuantity: 500,
      expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
    });

    const benRes = await request(app)
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        headName: 'Abebe Bekele',
        gender: 'male',
        idType: 'fayda',
        idNumber: '1234567890123456',
        phone: '0911223344',
        got: 'Got 01',
        kebeleId: kebele._id.toString(),
        familyMembers: [{ name: 'Tigist Abebe', relationship: 'Spouse', idExempt: true, idExemptReason: 'OTHER_SPECIAL_CASE' }]
      });
    expect(benRes.status).toBe(201);
    verifiedHouseholdId = benRes.body.data.beneficiary?._id || benRes.body.data._id;

    const verifyRes = await request(app)
      .post(`/api/v1/beneficiaries/${verifiedHouseholdId}/verify`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({});
    expect(verifyRes.status).toBe(200);
  });

  it('completes initiate -> OTP authorize -> atomic distribution -> 7-day reversal refund', async () => {
    // 1. Initiate sample Telebirr checkout for 6 kg * 75 ETB = 450 ETB
    const initRes = await request(app)
      .post('/api/v1/payment-gateway/initiate')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        beneficiaryId: verifiedHouseholdId,
        provider: 'TELEBIRR_SAMPLE',
        payerAccount: '0911223344',
        items: [{ goodsId: sugar._id, quantity: 6 }]
      });

    expect(initRes.status).toBe(201);
    expect(initRes.body.data.amount).toBe(450);
    expect(initRes.body.data.status).toBe('PENDING');
    expect(initRes.body.data.payerAccountMasked).toBe('0911****44');
    const reference = initRes.body.data.reference;

    // 2. Distribution blocked if payment is still PENDING
    const blockedRes = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        beneficiaryId: verifiedHouseholdId,
        items: [{ goodsId: sugar._id, quantity: 6 }],
        payment: { method: 'TELEBIRR_SAMPLE', paymentReference: reference }
      });
    expect(blockedRes.status).toBe(400);

    // 3. Confirm payment using sample OTP 123456
    const confirmRes = await request(app)
      .post(`/api/v1/payment-gateway/${reference}/confirm`)
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({ outcome: 'success', otp: '123456' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('AUTHORIZED');
    expect(confirmRes.body.data.gatewayTransactionId).toMatch(/^TB-SMPL-/);

    // 4. Execute atomic distribution linked to authorized payment
    const distRes = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        beneficiaryId: verifiedHouseholdId,
        items: [{ goodsId: sugar._id, quantity: 6 }],
        payment: { method: 'TELEBIRR_SAMPLE', paymentReference: reference }
      });
    expect(distRes.status).toBe(201);
    expect(distRes.body.data.paymentMethod).toBe('TELEBIRR_SAMPLE');
    expect(distRes.body.data.paymentStatus).toBe('PAID');
    expect(distRes.body.data.paymentReference).toBe(reference);

    // Payment transaction transitioned to COMPLETED
    const completedTx = await PaymentTransaction.findOne({ reference });
    expect(completedTx.status).toBe('COMPLETED');
    expect(completedTx.receiptNo).toBe(distRes.body.data.receiptNo);

    // 5. Reversal request + Kebele Officer approval marks electronic payment REFUNDED
    const reqRevRes = await request(app)
      .post(`/api/v1/distributions/${distRes.body.data._id}/request-reversal`)
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({ reason: 'Entered incorrect item count' });
    expect(reqRevRes.status).toBe(200);

    const approveRevRes = await request(app)
      .post(`/api/v1/distributions/${distRes.body.data._id}/decide-reversal`)
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ decision: 'approve', decisionNote: 'Confirmed reversal' });
    expect(approveRevRes.status).toBe(200);
    expect(approveRevRes.body.data.distribution.paymentStatus).toBe('REFUNDED');

    const refundedTx = await PaymentTransaction.findOne({ reference });
    expect(refundedTx.status).toBe('REFUNDED');
    expect(refundedTx.refundReference).toBe(`REF-${distRes.body.data.receiptNo}`);
  });

  it('blocks distribution when sample payment simulation declines', async () => {
    const initRes = await request(app)
      .post('/api/v1/payment-gateway/initiate')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        beneficiaryId: verifiedHouseholdId,
        provider: 'CBE_BIRR_SAMPLE',
        payerAccount: '1000123456789',
        items: [{ goodsId: sugar._id, quantity: 3 }]
      });
    expect(initRes.status).toBe(201);
    const reference = initRes.body.data.reference;

    const failRes = await request(app)
      .post(`/api/v1/payment-gateway/${reference}/confirm`)
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({ outcome: 'fail', failureReason: 'Insufficient simulated wallet balance' });
    expect(failRes.status).toBe(200);
    expect(failRes.body.data.status).toBe('FAILED');

    const distRes = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        beneficiaryId: verifiedHouseholdId,
        items: [{ goodsId: sugar._id, quantity: 3 }],
        payment: { method: 'CBE_BIRR_SAMPLE', paymentReference: reference }
      });
    expect(distRes.status).toBe(400);
  });
});
