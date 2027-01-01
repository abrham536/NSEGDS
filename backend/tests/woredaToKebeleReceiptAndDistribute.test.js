require('./setup');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const Location = require('../src/models/Location');
const User = require('../src/models/User');
const Goods = require('../src/models/Goods');
const QuotaRule = require('../src/models/QuotaRule');
const Inventory = require('../src/models/Inventory');
const StockMovement = require('../src/models/StockMovement');
const Beneficiary = require('../src/models/Beneficiary');
const Notification = require('../src/models/Notification');
const AuditLog = require('../src/models/AuditLog');
const distributionService = require('../src/services/distributionService');

describe('Woreda -> Kebele Receipt (Shortage & Full) -> Household Distribution', () => {
  const signToken = (user) =>
    jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const createScenarioFixtures = async (suffix, initialQty = 500) => {
    const zone = await Location.create({ name: `Zone ${suffix}`, code: `Z-${suffix}`, type: 'zone' });
    const woreda = await Location.create({
      name: `Woreda ${suffix}`,
      code: `W-${suffix}`,
      type: 'woreda',
      parentId: zone._id
    });
    const kebele = await Location.create({
      name: `Kebele ${suffix}`,
      code: `K-${suffix}`,
      type: 'kebele',
      parentId: woreda._id,
      gots: ['Got 01']
    });

    const passwordHash = await User.hashPassword('Strong#Pass2026!');
    const woredaOfficer = await User.create({
      fullName: `Woreda Officer ${suffix}`,
      username: `wo_${suffix}`,
      passwordHash,
      role: 'woreda_officer',
      locationId: woreda._id
    });
    const woredaDist = await User.create({
      fullName: `Woreda Dist ${suffix}`,
      username: `wd_${suffix}`,
      passwordHash,
      role: 'distributer',
      locationId: woreda._id
    });
    const kebeleOfficer = await User.create({
      fullName: `Kebele Officer ${suffix}`,
      username: `ko_${suffix}`,
      passwordHash,
      role: 'kebele_officer',
      locationId: kebele._id
    });
    const kebeleDist = await User.create({
      fullName: `Kebele Dist ${suffix}`,
      username: `kd_${suffix}`,
      passwordHash,
      role: 'distributer',
      locationId: kebele._id,
      assignedGots: ['Got 01']
    });

    const oil = await Goods.create({
      name: `Cooking Oil ${suffix}`,
      unit: 'liter',
      priceCeiling: 120
    });
    await QuotaRule.create({
      goodsId: oil._id,
      quantityPerPerson: 3,
      minPerHousehold: 0,
      maxPerHousehold: 10,
      active: true
    });

    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + 180);

    await Inventory.create({
      locationId: woreda._id,
      goodsId: oil._id,
      batchNumber: `OIL-W-${suffix}`,
      quantity: initialQty,
      originalQuantity: initialQty,
      expiryDate,
      status: 'available'
    });

    const household = await Beneficiary.create({
      rationCardId: `K${suffix}-000001`,
      headName: 'Abebe Bekele',
      gender: 'male',
      idType: 'fayda',
      idNumber: suffix === 'S' ? '1111222233334444' : '2222333344445555',
      phone: suffix === 'S' ? '0911223344' : '0911223355',
      kebeleId: kebele._id,
      woredaId: woreda._id,
      got: 'Got 01',
      familySize: 3,
      status: 'verified',
      registeredBy: kebeleOfficer._id,
      verifiedBy: woredaOfficer._id
    });

    return {
      woreda,
      kebele,
      oil,
      expiryDate,
      household,
      woredaOfficer,
      woredaDist,
      kebeleOfficer,
      kebeleDist,
      woToken: signToken(woredaOfficer),
      wdToken: signToken(woredaDist),
      koToken: signToken(kebeleOfficer),
      kdToken: signToken(kebeleDist)
    };
  };

  test('Shortage scenario: Woreda dispatches 500 L oil -> Kebele confirms 480 L (20 L short) -> Kebele distributes 6 L', async () => {
    const fx = await createScenarioFixtures('S', 500);

    // 1. Kebele Officer requests 500 L; Woreda Officer approves 500 L
    const createRes = await request(app)
      .post('/api/v1/supply-orders')
      .set('Authorization', `Bearer ${fx.koToken}`)
      .send({
        fromLocationId: fx.kebele._id,
        items: [{ goodsId: fx.oil._id, quantityRequested: 500 }]
      });
    expect(createRes.status).toBe(201);
    const orderId = createRes.body.data._id;

    const approveRes = await request(app)
      .post(`/api/v1/supply-orders/${orderId}/decide`)
      .set('Authorization', `Bearer ${fx.woToken}`)
      .send({
        decision: 'approve',
        items: [{ goodsId: fx.oil._id, quantityApproved: 500 }]
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('approved');

    // 2. Woreda Distributer dispatches 500 L via FEFO
    const dispatchRes = await request(app)
      .post(`/api/v1/supply-orders/${orderId}/dispatch`)
      .set('Authorization', `Bearer ${fx.wdToken}`)
      .send({});
    expect(dispatchRes.status).toBe(200);
    expect(dispatchRes.body.data.status).toBe('dispatched');
    const transferNote = dispatchRes.body.data.transfer_note_number;
    expect(transferNote).toBeTruthy();

    // Woreda stock is now 0, Kebele stock is still 0 (in transit)
    const woredaBatchAfterDispatch = await Inventory.findOne({ locationId: fx.woreda._id, goodsId: fx.oil._id });
    const kebeleBatchBeforeReceipt = await Inventory.findOne({ locationId: fx.kebele._id, goodsId: fx.oil._id });
    expect(woredaBatchAfterDispatch.quantity).toBe(0);
    expect(kebeleBatchBeforeReceipt).toBeNull();

    // transfer_out ledger entry exists with balanceAfter = 0
    const outMove = await StockMovement.findOne({ locationId: fx.woreda._id, type: 'transfer_out', refId: orderId });
    expect(outMove).toBeTruthy();
    expect(outMove.quantityChange).toBe(-500);
    expect(outMove.balanceAfter).toBe(0);

    // 3. Kebele Distributer confirms 480 L received (20 L short)
    const receiveRes = await request(app)
      .post(`/api/v1/supply-orders/${orderId}/receive`)
      .set('Authorization', `Bearer ${fx.kdToken}`)
      .send({
        transfer_note_number: transferNote,
        receivedItems: [{ goodsId: fx.oil._id, quantityReceived: 480 }],
        receipt_remark: 'One 20-liter jerrycan leaked during transport.'
      });
    expect(receiveRes.status).toBe(200);
    expect(receiveRes.body.data.status).toBe('received_with_shortage');
    expect(receiveRes.body.data.items[0].quantitySent).toBe(500);
    expect(receiveRes.body.data.items[0].quantityReceived).toBe(480);
    expect(receiveRes.body.data.items[0].shortageQuantity).toBe(20);

    // Kebele stock is 480 L with preserved batch number & expiry date
    const kebeleBatchAfterReceipt = await Inventory.findOne({ locationId: fx.kebele._id, goodsId: fx.oil._id });
    expect(kebeleBatchAfterReceipt).toBeTruthy();
    expect(kebeleBatchAfterReceipt.quantity).toBe(480);
    expect(kebeleBatchAfterReceipt.batchNumber).toBe('OIL-W-S');
    expect(new Date(kebeleBatchAfterReceipt.expiryDate).toISOString().split('T')[0]).toBe(
      fx.expiryDate.toISOString().split('T')[0]
    );

    // transfer_in ledger entry exists with balanceAfter = 480
    const inMove = await StockMovement.findOne({ locationId: fx.kebele._id, type: 'transfer_in', refId: orderId });
    expect(inMove).toBeTruthy();
    expect(inMove.quantityChange).toBe(480);
    expect(inMove.balanceAfter).toBe(480);

    // Shortage alert notifications & audit logs exist
    const shortageAlert = await Notification.findOne({
      userId: fx.woredaOfficer._id,
      category: 'alert',
      type: 'order_shortage',
      refId: orderId
    });
    expect(shortageAlert).toBeTruthy();

    const dispatchAudit = await AuditLog.findOne({ action: 'SUPPLY_ORDER_DISPATCH', entityId: orderId });
    const receiveAudit = await AuditLog.findOne({ action: 'SUPPLY_ORDER_RECEIVE', entityId: orderId });
    expect(dispatchAudit).toBeTruthy();
    expect(receiveAudit).toBeTruthy();

    // 4. Kebele Distributer distributes 6 L to verified household in Got 01
    const distRes = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${fx.kdToken}`)
      .send({
        beneficiaryId: fx.household._id,
        kebeleId: fx.kebele._id,
        items: [{ goodsId: fx.oil._id, quantity: 6 }],
        collectedBy: { collectorType: 'HEAD' },
        payment: { method: 'CASH' }
      });
    expect(distRes.status).toBe(201);
    expect(distRes.body.data.receiptNo).toMatch(/^RC-/);

    const kebeleBatchAfterDist = await Inventory.findOne({ locationId: fx.kebele._id, goodsId: fx.oil._id });
    expect(kebeleBatchAfterDist.quantity).toBe(474);

    const quota = await distributionService.getBeneficiaryQuotaStatus(fx.household._id);
    const oilQuota = quota.quotas.find((q) => q.goods._id.toString() === fx.oil._id.toString());
    expect(oilQuota.allowed).toBe(9);
    expect(oilQuota.used).toBe(6);
    expect(oilQuota.remaining).toBe(3);
  });

  test('Full receipt scenario: Woreda dispatches 500 L oil -> Kebele confirms full 500 L (shortage 0)', async () => {
    const fx = await createScenarioFixtures('F', 500);

    const createRes = await request(app)
      .post('/api/v1/supply-orders')
      .set('Authorization', `Bearer ${fx.koToken}`)
      .send({
        fromLocationId: fx.kebele._id,
        items: [{ goodsId: fx.oil._id, quantityRequested: 500 }]
      });
    const orderId = createRes.body.data._id;

    await request(app)
      .post(`/api/v1/supply-orders/${orderId}/decide`)
      .set('Authorization', `Bearer ${fx.woToken}`)
      .send({
        decision: 'approve',
        items: [{ goodsId: fx.oil._id, quantityApproved: 500 }]
      });

    const dispatchRes = await request(app)
      .post(`/api/v1/supply-orders/${orderId}/dispatch`)
      .set('Authorization', `Bearer ${fx.wdToken}`)
      .send({});

    const receiveRes = await request(app)
      .post(`/api/v1/supply-orders/${orderId}/receive`)
      .set('Authorization', `Bearer ${fx.kdToken}`)
      .send({
        transfer_note_number: dispatchRes.body.data.transfer_note_number,
        receivedItems: [{ goodsId: fx.oil._id, quantityReceived: 500 }]
      });

    expect(receiveRes.status).toBe(200);
    expect(receiveRes.body.data.status).toBe('received');
    expect(receiveRes.body.data.items[0].shortageQuantity).toBe(0);

    const kebeleBatch = await Inventory.findOne({ locationId: fx.kebele._id, goodsId: fx.oil._id });
    expect(kebeleBatch.quantity).toBe(500);
  });
});
