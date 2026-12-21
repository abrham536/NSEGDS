require('./setup');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const Location = require('../src/models/Location');
const User = require('../src/models/User');
const Goods = require('../src/models/Goods');
const QuotaRule = require('../src/models/QuotaRule');
const Inventory = require('../src/models/Inventory');
const Notification = require('../src/models/Notification');
const AuditLog = require('../src/models/AuditLog');
const SupplyOrder = require('../src/models/SupplyOrder');
const StockCount = require('../src/models/StockCount');
const StockMovement = require('../src/models/StockMovement');
const StockAdjustmentRequest = require('../src/models/StockAdjustmentRequest');
const inventoryService = require('../src/services/inventoryService');

describe('Revised End-to-End Business Logic (W1-W8, BR-01..BR-22)', () => {
  let adminToken;
  let zoneOfficerToken;
  let zoneDistToken;
  let woredaOfficerToken;
  let woredaDistToken;
  let kebeleOfficerToken;
  let kebeleDistToken;

  let zone;
  let woreda;
  let kebele;
  let sugar;

  const loginAs = async (username, password = 'Strong#Pass2026!') => {
    const res = await request(app).post('/api/v1/auth/login').send({ username, password });
    expect(res.status).toBe(200);
    return res.body.data.token;
  };

  beforeEach(async () => {
    const pwd = await User.hashPassword('Strong#Pass2026!');

    // 1. Admin bootstraps Zone + first Zone Officer
    await User.create({
      fullName: 'System Admin',
      username: 'admin',
      passwordHash: pwd,
      role: 'admin',
      mustChangePassword: false
    });
    adminToken = await loginAs('admin');

    const zoneRes = await request(app)
      .post('/api/v1/locations/zone-with-officer')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'North Shewa Zone',
        code: 'NSZ',
        officer: {
          fullName: 'Zone Officer',
          username: 'zone_officer',
          password: 'Strong#Pass2026!'
        }
      });
    expect(zoneRes.status).toBe(201);
    zone = zoneRes.body.data.zone;
    await User.updateOne({ username: 'zone_officer' }, { mustChangePassword: false });
    zoneOfficerToken = await loginAs('zone_officer');

    // 2. Zone Officer creates Woreda + Woreda Officer, Zone Distributer, Goods & QuotaRule
    const woredaRes = await request(app)
      .post('/api/v1/locations/woreda-with-officer')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        name: 'Debre Berhan City',
        code: 'NSZ-W01',
        officer: {
          fullName: 'Woreda Officer',
          username: 'woreda_officer',
          password: 'Strong#Pass2026!'
        }
      });
    expect(woredaRes.status).toBe(201);
    woreda = woredaRes.body.data.woreda;
    await User.updateOne({ username: 'woreda_officer' }, { mustChangePassword: false });
    woredaOfficerToken = await loginAs('woreda_officer');

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        fullName: 'Zone Distributer',
        username: 'zone_distributer',
        password: 'Strong#Pass2026!',
        role: 'distributer',
        mustChangePassword: false
      });
    zoneDistToken = await loginAs('zone_distributer');

    const gRes = await request(app)
      .post('/api/v1/goods')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({ name: 'Sugar', nameAm: 'ስኳር', unit: 'kg', priceCeiling: 75 });
    expect(gRes.status).toBe(201);
    sugar = gRes.body.data;

    await request(app)
      .post('/api/v1/quota-rules')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({ goodsId: sugar._id, quantityPerPerson: 3, maxPerHousehold: 10 });

    // 3. Woreda Officer creates Kebele + Kebele Officer and Woreda Distributer
    const kebeleRes = await request(app)
      .post('/api/v1/locations/kebele-with-officer')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({
        name: 'Baso Kebele',
        code: 'NSZ-W01-K04',
        officer: {
          fullName: 'Kebele Officer',
          username: 'kebele_officer',
          password: 'Strong#Pass2026!'
        }
      });
    expect(kebeleRes.status).toBe(201);
    kebele = kebeleRes.body.data.kebele;
    await User.updateOne({ username: 'kebele_officer' }, { mustChangePassword: false });
    kebeleOfficerToken = await loginAs('kebele_officer');

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({
        fullName: 'Woreda Distributer',
        username: 'woreda_distributer',
        password: 'Strong#Pass2026!',
        role: 'distributer',
        mustChangePassword: false
      });
    woredaDistToken = await loginAs('woreda_distributer');

    // 4. Kebele Officer creates Kebele Distributer
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        fullName: 'Kebele Distributer',
        username: 'kebele_distributer',
        password: 'Strong#Pass2026!',
        role: 'distributer',
        mustChangePassword: false
      });
    kebeleDistToken = await loginAs('kebele_distributer');
  });

  test('Admin is blocked from stock, orders, households, and distributions (Section 4.1)', async () => {
    const r1 = await request(app).get('/api/v1/inventory').set('Authorization', `Bearer ${adminToken}`);
    const r2 = await request(app).get('/api/v1/supply-orders').set('Authorization', `Bearer ${adminToken}`);
    const r3 = await request(app).get('/api/v1/beneficiaries').set('Authorization', `Bearer ${adminToken}`);
    const r4 = await request(app).get('/api/v1/distributions').set('Authorization', `Bearer ${adminToken}`);
    const r5 = await request(app).get('/api/v1/audit-logs').set('Authorization', `Bearer ${adminToken}`);

    expect(r1.status).toBe(403);
    expect(r2.status).toBe(403);
    expect(r3.status).toBe(403);
    expect(r4.status).toBe(403);
    expect(r5.status).toBe(200);
  });

  test('Full supply chain (W1-W4, W7-W8): Zone entry -> SupplyOrder w/ shortage -> Household verify/return -> Split distribution -> Reversal', async () => {
    // W1 / BR-05: Only Zone Distributer can receive from supplier
    const woredaReceiveAttempt = await request(app)
      .post('/api/v1/inventory/receive')
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-ILLEGAL',
        quantity: 50,
        expiryDate: new Date(Date.now() + 90 * 86400000).toISOString()
      });
    expect(woredaReceiveAttempt.status).toBe(403);

    const zRec = await request(app)
      .post('/api/v1/inventory/receive')
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-Z-EARLY',
        quantity: 100,
        expiryDate: new Date(Date.now() + 30 * 86400000).toISOString()
      });
    expect(zRec.status).toBe(201);

    // W2: Woreda orders 80 kg from Zone -> Zone Officer approves -> Zone Distributer dispatches -> Woreda Distributer receives 70 kg (shortage 10 kg)
    const wOrder = await request(app)
      .post('/api/v1/supply-orders')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ items: [{ goodsId: sugar._id, quantityRequested: 80 }] });
    expect(wOrder.status).toBe(201);
    const wOrderId = wOrder.body.data._id;

    // BR-02: Cannot approve more than Zone available stock (100)
    const overApprove = await request(app)
      .post(`/api/v1/supply-orders/${wOrderId}/decide`)
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({ decision: 'approve', itemsApproved: [{ goodsId: sugar._id, quantityApproved: 150 }] });
    expect(overApprove.status).toBe(400);

    const wApprove = await request(app)
      .post(`/api/v1/supply-orders/${wOrderId}/decide`)
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({ decision: 'approve', itemsApproved: [{ goodsId: sugar._id, quantityApproved: 80 }] });
    expect(wApprove.status).toBe(200);

    const wDispatch = await request(app)
      .post(`/api/v1/supply-orders/${wOrderId}/dispatch`)
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({});
    expect(wDispatch.status).toBe(200);
    expect(wDispatch.body.data.status).toBe('dispatched');
    expect(wDispatch.body.data.transfer_note_number).toMatch(/^TN-NSZ-\d{4}-\d{2}-0001$/);

    const wReceive = await request(app)
      .post(`/api/v1/supply-orders/${wOrderId}/receive`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({
        transfer_note_number: wDispatch.body.data.transfer_note_number,
        receivedItems: [{ goodsId: sugar._id, quantityReceived: 70 }],
        receipt_remark: '10 kg torn bag in transit during delivery'
      });
    expect(wReceive.status).toBe(200);
    expect(wReceive.body.data.status).toBe('received_with_shortage');
    expect(wReceive.body.data.shortage_status).toBe('none');
    expect(wReceive.body.data.receipt_remark).toBe('10 kg torn bag in transit during delivery');

    // Kebele orders 50 kg from Woreda -> Woreda approves -> Woreda dispatches -> Kebele receives 50 kg
    const kOrder = await request(app)
      .post('/api/v1/supply-orders')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ items: [{ goodsId: sugar._id, quantityRequested: 50 }] });
    expect(kOrder.status).toBe(201);
    const kOrderId = kOrder.body.data._id;

    await request(app)
      .post(`/api/v1/supply-orders/${kOrderId}/decide`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ decision: 'approve' });

    const kDispatch = await request(app)
      .post(`/api/v1/supply-orders/${kOrderId}/dispatch`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({});
    expect(kDispatch.status).toBe(200);
    expect(kDispatch.body.data.transfer_note_number).toMatch(/^TN-NSZ-W01-\d{4}-\d{2}-0001$/);

    const kReceive = await request(app)
      .post(`/api/v1/supply-orders/${kOrderId}/receive`)
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        transfer_note_number: kDispatch.body.data.transfer_note_number,
        receivedItems: [{ goodsId: sugar._id, quantityReceived: 50 }]
      });
    expect(kReceive.status).toBe(200);
    expect(kReceive.body.data.status).toBe('received');
    expect(kReceive.body.data.receipt_remark).toBeNull();

    // W7 / BR-19: Kebele Distributer records physical count 45 vs book 50 (10% variance > 5% alerts Kebele Officer)
    const countRes = await request(app)
      .post('/api/v1/inventory/stock-counts')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({ goodsId: sugar._id, batchNumber: 'SUG-Z-EARLY', countedQuantity: 45 });
    expect(countRes.status).toBe(201);
    expect(countRes.body.data.isAboveThreshold).toBe(true);

    // W3 / BR-11: Kebele Officer registers 5-member household -> starts 'registered' (Kebele Officer cannot verify)
    const regRes = await request(app)
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        headName: 'Abebe Kebede',
        gender: 'male',
        idType: 'fayda',
        faydaId: '1234567890123456',
        phone: '0911223344',
        kebeleId: kebele._id,
        familySize: 5,
        familyMembers: [
          { name: 'Spouse A', relationship: 'Spouse', faydaOrBirthId: '1234567890123457', age: 30, gender: 'female' },
          { name: 'Child B', relationship: 'Child', idExempt: true, idExemptReason: 'UNDERAGE_NO_ID', age: 10, gender: 'male' },
          { name: 'Child C', relationship: 'Child', idExempt: true, idExemptReason: 'UNDERAGE_NO_ID', age: 7, gender: 'female' },
          { name: 'Child D', relationship: 'Child', idExempt: true, idExemptReason: 'UNDERAGE_NO_ID', age: 4, gender: 'male' }
        ]
      });
    expect(regRes.status).toBe(201);
    expect(regRes.body.data.beneficiary.status).toBe('registered');
    const hhId = regRes.body.data.beneficiary._id;

    // Kebele Officer cannot verify own registration (BR-11)
    const selfVerify = await request(app)
      .post(`/api/v1/beneficiaries/${hhId}/verify`)
      .set('Authorization', `Bearer ${kebeleOfficerToken}`);
    expect(selfVerify.status).toBe(403);

    // Woreda Officer returns then Kebele Officer resubmits, then Woreda verifies
    const retRes = await request(app)
      .post(`/api/v1/beneficiaries/${hhId}/return`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ reason: 'Verify house number' });
    expect(retRes.status).toBe(200);
    expect(retRes.body.data.status).toBe('returned');

    const resubRes = await request(app)
      .put(`/api/v1/beneficiaries/${hhId}/resubmit`)
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ houseNumber: 'H-99' });
    expect(resubRes.status).toBe(200);
    expect(resubRes.body.data.status).toBe('registered');

    const verRes = await request(app)
      .post(`/api/v1/beneficiaries/${hhId}/verify`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`);
    expect(verRes.status).toBe(200);
    expect(verRes.body.data.status).toBe('verified');

    // W4 / BR-12, BR-15: Allowed = min(3 * 5, 10) = 10 kg. Collect 4 kg, then 6 kg in same month!
    const dist1 = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        beneficiaryId: hhId,
        items: [{ goodsId: sugar._id, quantity: 4 }],
        collectedBy: { collectorType: 'PROXY', collectorName: 'Bekele Tadesse', collectorId: '9988776655443322' }
      });
    expect(dist1.status).toBe(201);
    expect(dist1.body.data.collectorType).toBe('PROXY');

    const dist2 = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({ beneficiaryId: hhId, items: [{ goodsId: sugar._id, quantity: 6 }] });
    expect(dist2.status).toBe(201);

    // Attempting 1 more kg fails (BR-13) and notifies Kebele Officer
    const distOver = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({ beneficiaryId: hhId, items: [{ goodsId: sugar._id, quantity: 1 }] });
    expect(distOver.status).toBe(400);

    // W8 / BR-21: Kebele Distributer requests reversal of dist2 -> Kebele Officer approves -> stock & quota restored!
    const revReq = await request(app)
      .post(`/api/v1/distributions/${dist2.body.data._id}/request-reversal`)
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({ reason: 'Over-entered at counter' });
    expect(revReq.status).toBe(200);
    expect(revReq.body.data.status).toBe('Reversal requested');

    const revApprove = await request(app)
      .post(`/api/v1/distributions/${dist2.body.data._id}/decide-reversal`)
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ decision: 'approve', decisionNote: 'Confirmed' });
    expect(revApprove.status).toBe(200);
    expect(revApprove.body.data.distribution.status).toBe('Reversed');

    const invAfter = await Inventory.findOne({ locationId: kebele._id, goodsId: sugar._id, batchNumber: 'SUG-Z-EARLY' });
    expect(invAfter.quantity).toBe(46); // 50 - 4 - 6 + 6 = 46

    // BR-22 Live Dashboard
    const dashRes = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${zoneOfficerToken}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.metrics.shortagesCount).toBe(1);
    expect(dashRes.body.data.metrics.openStockVariancesCount).toBe(1);
  });

  test('SupplyOrder transfer notes, shortage workflow, notifications, audit log, and strict RBAC', async () => {
    // Seed Zone stock
    await request(app)
      .post('/api/v1/inventory/receive')
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-TN-01',
        quantity: 200,
        expiryDate: new Date(Date.now() + 60 * 86400000).toISOString()
      });

    // Create two orders from Woreda to verify sequential transfer notes (0001, 0002)
    const ord1Res = await request(app)
      .post('/api/v1/supply-orders')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ items: [{ goodsId: sugar._id, quantityRequested: 60 }] });
    expect(ord1Res.status).toBe(201);
    const ord1Id = ord1Res.body.data._id;

    const ord2Res = await request(app)
      .post('/api/v1/supply-orders')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ items: [{ goodsId: sugar._id, quantityRequested: 40 }] });
    expect(ord2Res.status).toBe(201);
    const ord2Id = ord2Res.body.data._id;

    // RBAC: Distributer cannot approve orders
    const distApprove = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/decide`)
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({ decision: 'approve' });
    expect(distApprove.status).toBe(403);

    // Approve both orders as Zone Officer
    expect(
      (
        await request(app)
          .post(`/api/v1/supply-orders/${ord1Id}/decide`)
          .set('Authorization', `Bearer ${zoneOfficerToken}`)
          .send({ decision: 'approve' })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/api/v1/supply-orders/${ord2Id}/decide`)
          .set('Authorization', `Bearer ${zoneOfficerToken}`)
          .send({ decision: 'approve' })
      ).status
    ).toBe(200);

    // Stock NOT added to receiver after approval
    expect(await Inventory.countDocuments({ locationId: woreda._id, goodsId: sugar._id })).toBe(0);

    // RBAC: Officers cannot dispatch
    const officerDispatch = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/dispatch`)
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({});
    expect(officerDispatch.status).toBe(403);

    // Dispatch both orders via Zone Distributer
    const d1 = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/dispatch`)
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({});
    expect(d1.status).toBe(200);
    expect(d1.body.data.transfer_note_number).toMatch(/^TN-NSZ-\d{4}-\d{2}-0001$/);

    const d2 = await request(app)
      .post(`/api/v1/supply-orders/${ord2Id}/dispatch`)
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({});
    expect(d2.status).toBe(200);
    expect(d2.body.data.transfer_note_number).toMatch(/^TN-NSZ-\d{4}-\d{2}-0002$/);

    // Stock STILL NOT added to receiver after dispatch
    expect(await Inventory.countDocuments({ locationId: woreda._id, goodsId: sugar._id })).toBe(0);

    // RBAC: Officers cannot receive
    const officerReceive = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/receive`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({
        transfer_note_number: d1.body.data.transfer_note_number,
        receivedItems: [{ goodsId: sugar._id, quantityReceived: 60 }]
      });
    expect(officerReceive.status).toBe(403);

    // Receipt fails if transfer_note_number is missing or mismatched
    const missingTN = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/receive`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({
        receivedItems: [{ goodsId: sugar._id, quantityReceived: 60 }]
      });
    expect(missingTN.status).toBe(400);

    const wrongTN = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/receive`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({
        transfer_note_number: d2.body.data.transfer_note_number,
        receivedItems: [{ goodsId: sugar._id, quantityReceived: 60 }]
      });
    expect(wrongTN.status).toBe(400);

    // Shortage without >= 10 char remark fails
    const shortRemark = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/receive`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({
        transfer_note_number: d1.body.data.transfer_note_number,
        receivedItems: [{ goodsId: sugar._id, quantityReceived: 50 }],
        receipt_remark: 'short'
      });
    expect(shortRemark.status).toBe(400);

    // Valid shortage receipt adds 50 kg to receiver in one transaction
    const recShort = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/receive`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({
        transfer_note_number: d1.body.data.transfer_note_number,
        receivedItems: [{ goodsId: sugar._id, quantityReceived: 50 }],
        receipt_remark: 'One 10 kg bag spilled in transport truck'
      });
    expect(recShort.status).toBe(200);
    expect(recShort.body.data.status).toBe('received_with_shortage');
    expect(recShort.body.data.shortage_status).toBe('none');
    expect(recShort.body.data.receipt_remark).toBe('One 10 kg bag spilled in transport truck');

    const woredaInv = await Inventory.findOne({ locationId: woreda._id, goodsId: sugar._id });
    expect(woredaInv.quantity).toBe(50);

    // RBAC: Distributer cannot acknowledge shortage
    const distAck = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/acknowledge-shortage`)
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({
        shortage_status: 'accepted',
        shortage_reason: 'Accepted variance after driver confirmation'
      });
    expect(distAck.status).toBe(403);

    // Requester Officer (not approving Officer) cannot acknowledge shortage
    const reqOfficerAck = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/acknowledge-shortage`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({
        shortage_status: 'accepted',
        shortage_reason: 'Trying to acknowledge from requester side'
      });
    expect(reqOfficerAck.status).toBe(403);

    // Another Officer at the Zone office (not the approving Officer of this order) cannot acknowledge
    const pwd = await User.hashPassword('Strong#Pass2026!');
    await User.create({
      fullName: 'Second Zone Officer',
      username: 'zone_officer_2',
      passwordHash: pwd,
      role: 'zone_officer',
      locationId: zone._id,
      mustChangePassword: false
    });
    const zoneOfficer2Token = await loginAs('zone_officer_2');

    const otherZoneOfficerAck = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/acknowledge-shortage`)
      .set('Authorization', `Bearer ${zoneOfficer2Token}`)
      .send({
        shortage_status: 'accepted',
        shortage_reason: 'Second officer attempting to acknowledge'
      });
    expect(otherZoneOfficerAck.status).toBe(403);

    // Shortage reason < 10 chars rejected
    const badReasonAck = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/acknowledge-shortage`)
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        shortage_status: 'under_investigation',
        shortage_reason: 'Too short'
      });
    expect(badReasonAck.status).toBe(400);

    // Approving Officer acknowledges shortage -> under_investigation, writes AuditLog, notifies receiver Distributer + requester Officer
    const ackRes = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/acknowledge-shortage`)
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        shortage_status: 'under_investigation',
        shortage_reason: 'Transit manifest mismatch is under investigation with transport lead'
      });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.shortage_status).toBe('under_investigation');
    expect(ackRes.body.data.shortage_reason).toBe('Transit manifest mismatch is under investigation with transport lead');

    const auditEntry = await AuditLog.findOne({
      action: 'SUPPLY_ORDER_SHORTAGE_ACK',
      entityId: ord1Id
    });
    expect(auditEntry).toBeTruthy();
    expect(auditEntry.details.shortage_status).toBe('under_investigation');

    const woredaDistUser = await User.findOne({ username: 'woreda_distributer' });
    const woredaOfficerUser = await User.findOne({ username: 'woreda_officer' });
    const distNotif = await Notification.findOne({
      userId: woredaDistUser._id,
      type: 'order_shortage_acknowledged',
      refId: ord1Id
    });
    const offNotif = await Notification.findOne({
      userId: woredaOfficerUser._id,
      type: 'order_shortage_acknowledged',
      refId: ord1Id
    });
    expect(distNotif).toBeTruthy();
    expect(offNotif).toBeTruthy();

    // Approving Officer can later accept after investigation
    const acceptRes = await request(app)
      .post(`/api/v1/supply-orders/${ord1Id}/acknowledge-shortage`)
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        shortage_status: 'accepted',
        shortage_reason: 'Driver paid restitution; shortage accepted and closed'
      });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.shortage_status).toBe('accepted');

    // Full receipt on ord2 sets status to 'received'
    const recFull = await request(app)
      .post(`/api/v1/supply-orders/${ord2Id}/receive`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({
        transfer_note_number: d2.body.data.transfer_note_number,
        receivedItems: [{ goodsId: sugar._id, quantityReceived: 40 }]
      });
    expect(recFull.status).toBe(200);
    expect(recFull.body.data.status).toBe('received');
    const savedOrd2 = await SupplyOrder.findById(ord2Id);
    expect(savedOrd2.receipt_remark).toBeNull();
  });

  test('Duplicate-ID rules: Fayda blocked across Kebeles; Kebele ID allowed across Kebeles but blocked twice in same Kebele', async () => {
    // Provision a second Kebele and its Kebele Officer under the same Woreda
    const kebele2Res = await request(app)
      .post('/api/v1/locations/kebele-with-officer')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({
        name: 'Kebele 02',
        code: 'NSZ-W01-K02',
        officer: {
          fullName: 'Kebele Two Officer',
          username: 'kebele_officer_2',
          password: 'Strong#Pass2026!'
        }
      });
    expect(kebele2Res.status).toBe(201);
    const kebele2 = kebele2Res.body.data.kebele;
    await User.updateOne({ username: 'kebele_officer_2' }, { mustChangePassword: false });
    const kebele2OfficerToken = await loginAs('kebele_officer_2');

    // (1) Same Fayda number in two Kebeles is blocked (system-wide)
    const faydaK1 = await request(app)
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        headName: 'Bekele Tadesse',
        gender: 'male',
        idType: 'fayda',
        faydaId: '5555666677778888',
        phone: '0911112233',
        kebeleId: kebele._id
      });
    expect(faydaK1.status).toBe(201);

    const faydaK2 = await request(app)
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${kebele2OfficerToken}`)
      .send({
        headName: 'Kebede Alemu',
        gender: 'male',
        idType: 'fayda',
        faydaId: '5555666677778888',
        phone: '0922223344',
        kebeleId: kebele2._id
      });
    expect(faydaK2.status).toBe(409);
    expect(faydaK2.body.message).toMatch(/Duplicate registration blocked/i);

    const faydaFraudAudit = await AuditLog.findOne({
      action: 'FRAUD_DUPLICATE_HEAD_BLOCKED',
      'details.attemptedFayda': '5555666677778888'
    });
    expect(faydaFraudAudit).toBeTruthy();

    // (2) Same Kebele ID number in two different Kebeles is allowed
    const kebIdK1 = await request(app)
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        headName: 'Almaz Girma',
        gender: 'female',
        idType: 'kebele',
        idNumber: 'KEB-001',
        phone: '0933334455',
        kebeleId: kebele._id
      });
    expect(kebIdK1.status).toBe(201);

    const kebIdK2 = await request(app)
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${kebele2OfficerToken}`)
      .send({
        headName: 'Tigist Hailu',
        gender: 'female',
        idType: 'kebele',
        idNumber: 'KEB-001',
        phone: '0944445566',
        kebeleId: kebele2._id
      });
    expect(kebIdK2.status).toBe(201);

    // (3) Same Kebele ID number twice in the same Kebele (even with formatting/case difference) is blocked
    const kebIdK1Dup = await request(app)
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        headName: 'Mulugeta Tesfaye',
        gender: 'male',
        idType: 'kebele',
        idNumber: 'keb-001',
        phone: '0955556677',
        kebeleId: kebele._id
      });
    expect(kebIdK1Dup.status).toBe(409);
    expect(kebIdK1Dup.body.message).toMatch(/Duplicate registration blocked/i);

    const kebeleFraudAudit = await AuditLog.findOne({
      action: 'FRAUD_DUPLICATE_HEAD_BLOCKED',
      'details.attemptedFayda': 'keb-001'
    });
    expect(kebeleFraudAudit).toBeTruthy();
  });

  test('Officer control over stock adjustments & write-offs, threshold, transactions, notifications, dashboard, and RBAC', async () => {
    // 1. Zone Officer updates adjustmentApprovalPct to 10% and it writes to AuditLog
    const setRes = await request(app)
      .put('/api/v1/settings/adjustmentApprovalPct')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({ value: 10 });
    expect(setRes.status).toBe(200);
    expect(setRes.body.data.value).toBe(10);

    const setAudit = await AuditLog.findOne({ action: 'SETTING_UPDATE', 'details.key': 'adjustmentApprovalPct' });
    expect(setAudit).toBeTruthy();

    // Seed 100 kg batch at Kebele store
    await Inventory.create({
      locationId: kebele._id,
      goodsId: sugar._id,
      batchNumber: 'SUG-ADJ-01',
      quantity: 100,
      expiryDate: new Date(Date.now() + 90 * 86400000),
      status: 'available'
    });

    // Record a physical count (book 100 vs counted 70) to verify stockCountId closure on approval
    const countRes = await request(app)
      .post('/api/v1/inventory/stock-counts')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({ goodsId: sugar._id, batchNumber: 'SUG-ADJ-01', countedQuantity: 70 });
    expect(countRes.status).toBe(201);
    const stockCountId = countRes.body.data._id;

    // 2. Small reduction <= 10% (100 -> 92, -8 kg): applies immediately and notifies Kebele Officer
    const smallAdj = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-ADJ-01',
        newQuantity: 92,
        reason: 'Minor moisture weight shrinkage'
      });
    expect(smallAdj.status).toBe(200);
    expect(smallAdj.body.data.quantity).toBe(92);

    const kebeleOfficerUser = await User.findOne({ username: 'kebele_officer' });
    const immediateNotif = await Notification.findOne({
      userId: kebeleOfficerUser._id,
      type: 'stock_adjusted'
    });
    expect(immediateNotif).toBeTruthy();
    expect(immediateNotif.message).toContain('Sugar');
    expect(immediateNotif.message).toContain('SUG-ADJ-01');
    expect(immediateNotif.message).toContain('-8');
    expect(immediateNotif.message).toContain('Minor moisture weight shrinkage');

    // 3. Large reduction > 10% of 92 (92 -> 70, -22 kg): does NOT mutate stock, creates pending request
    const largeAdj = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-ADJ-01',
        newQuantity: 70,
        reason: 'Reconcile physical count shortage of 22 kg',
        stockCountId
      });
    expect(largeAdj.status).toBe(202);
    expect(largeAdj.body.data.pendingApproval).toBe(true);
    const adjReqId = largeAdj.body.data.request._id;

    const batchStill92 = await Inventory.findOne({ locationId: kebele._id, batchNumber: 'SUG-ADJ-01' });
    expect(batchStill92.quantity).toBe(92);

    const reqAudit = await AuditLog.findOne({ action: 'STOCK_ADJUSTMENT_REQUEST', entityId: adjReqId });
    expect(reqAudit).toBeTruthy();

    const reqNotif = await Notification.findOne({
      userId: kebeleOfficerUser._id,
      type: 'stock_adjustment_requested',
      refId: adjReqId
    });
    expect(reqNotif).toBeTruthy();

    // 4. RBAC: Officer cannot request; Distributer cannot approve; Woreda Officer cannot approve Kebele request
    const officerReqAttempt = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ goodsId: sugar._id, batchNumber: 'SUG-ADJ-01', newQuantity: 85, reason: 'Officer should not adjust' });
    expect(officerReqAttempt.status).toBe(403);

    const distApproveAttempt = await request(app)
      .post(`/api/v1/inventory/adjustment-requests/${adjReqId}/decide`)
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({ decision: 'approve' });
    expect(distApproveAttempt.status).toBe(403);

    const woredaApproveAttempt = await request(app)
      .post(`/api/v1/inventory/adjustment-requests/${adjReqId}/decide`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ decision: 'approve' });
    expect(woredaApproveAttempt.status).toBe(403);

    // 5. Kebele Officer lists pending requests and approves -> atomic stock update + StockMovement + StockCount closed
    const listRes = await request(app)
      .get('/api/v1/inventory/adjustment-requests?status=pending')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(1);

    const approveRes = await request(app)
      .post(`/api/v1/inventory/adjustment-requests/${adjReqId}/decide`)
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ decision: 'approve', decisionReason: 'Verified physical shelf count in store' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.request.status).toBe('approved');
    expect(approveRes.body.data.request.stockMovementId).toBeTruthy();

    const batchAfterApprove = await Inventory.findOne({ locationId: kebele._id, batchNumber: 'SUG-ADJ-01' });
    expect(batchAfterApprove.quantity).toBe(70);

    const closedCount = await StockCount.findById(stockCountId);
    expect(closedCount.closedByAdjustmentId.toString()).toBe(approveRes.body.data.request.stockMovementId._id.toString());

    const kebeleDistUser = await User.findOne({ username: 'kebele_distributer' });
    const distApprovedNotif = await Notification.findOne({
      userId: kebeleDistUser._id,
      type: 'stock_adjustment_approved',
      refId: adjReqId
    });
    expect(distApprovedNotif).toBeTruthy();

    const approveAudit = await AuditLog.findOne({ action: 'STOCK_ADJUSTMENT_APPROVE', entityId: adjReqId });
    expect(approveAudit).toBeTruthy();

    // 6. Write-off (> 10%): creates pending request; Officer rejects (min 10 char reason enforced)
    const woRes = await request(app)
      .post('/api/v1/inventory/write-off')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-ADJ-01',
        reason: 'Water leak damaged remaining bags in store'
      });
    expect(woRes.status).toBe(202);
    const woReqId = woRes.body.data.request._id;

    const shortReject = await request(app)
      .post(`/api/v1/inventory/adjustment-requests/${woReqId}/decide`)
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ decision: 'reject', decisionReason: 'Too short' });
    expect(shortReject.status).toBe(400);

    const rejectRes = await request(app)
      .post(`/api/v1/inventory/adjustment-requests/${woReqId}/decide`)
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ decision: 'reject', decisionReason: 'Bags can be repackaged; do not write off' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.request.status).toBe('rejected');

    const batchStill70 = await Inventory.findOne({ locationId: kebele._id, batchNumber: 'SUG-ADJ-01' });
    expect(batchStill70.quantity).toBe(70);

    const rejectAudit = await AuditLog.findOne({ action: 'STOCK_ADJUSTMENT_REJECT', entityId: woReqId });
    expect(rejectAudit).toBeTruthy();

    // 7. Officer Dashboard includes month's count & total quantity of adjustments and write-offs
    const dashRes = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.metrics.monthlyAdjustmentsAndWriteOffs).toEqual({
      adjustmentsCount: 2,
      adjustmentsQuantity: 30, // 8 + 22
      writeOffsCount: 0,
      writeOffsQuantity: 0,
      totalCount: 2,
      totalQuantity: 30
    });
  });

  test('acknowledge-shortage allows another active Officer of same toLocationId when decidedBy is inactive and records audit flag', async () => {
    await Inventory.create({
      locationId: zone._id,
      goodsId: sugar._id,
      batchNumber: 'SUG-INACT-01',
      quantity: 100,
      expiryDate: new Date(Date.now() + 60 * 86400000),
      status: 'available'
    });

    const ordRes = await request(app)
      .post('/api/v1/supply-orders')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ items: [{ goodsId: sugar._id, quantityRequested: 50 }] });
    const ordId = ordRes.body.data._id;

    await request(app)
      .post(`/api/v1/supply-orders/${ordId}/decide`)
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({ decision: 'approve' });

    const dispRes = await request(app)
      .post(`/api/v1/supply-orders/${ordId}/dispatch`)
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({});

    await request(app)
      .post(`/api/v1/supply-orders/${ordId}/receive`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({
        transfer_note_number: dispRes.body.data.transfer_note_number,
        receivedItems: [{ goodsId: sugar._id, quantityReceived: 40 }],
        receipt_remark: '10 kg missing upon arrival at Woreda store'
      });

    // Create second active Zone Officer, then deactivate the original approving Zone Officer
    const pwd = await User.hashPassword('Strong#Pass2026!');
    await User.create({
      fullName: 'Backup Zone Officer',
      username: 'zone_officer_backup',
      passwordHash: pwd,
      role: 'zone_officer',
      locationId: zone._id,
      mustChangePassword: false,
      status: 'active'
    });
    const backupToken = await loginAs('zone_officer_backup');

    await User.updateOne({ username: 'zone_officer' }, { status: 'inactive' });

    const ackRes = await request(app)
      .post(`/api/v1/supply-orders/${ordId}/acknowledge-shortage`)
      .set('Authorization', `Bearer ${backupToken}`)
      .send({
        shortage_status: 'accepted',
        shortage_reason: 'Backup officer verified and accepted shortage'
      });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.shortage_status).toBe('accepted');

    const auditEntry = await AuditLog.findOne({
      action: 'SUPPLY_ORDER_SHORTAGE_ACK',
      entityId: ordId
    });
    expect(auditEntry).toBeTruthy();
    expect(auditEntry.details.originalOfficerInactive).toBe(true);
    expect(auditEntry.details.originalDecidedBy).toBeTruthy();
  });

  test('Cumulative monthly threshold: (1) five 2% write-offs trigger pending on 4th/5th; (2) small reduction after pending request also becomes pending', async () => {
    // (1) Set adjustmentApprovalPct = 7% on a 100 kg batch -> 1st(2), 2nd(4), 3rd(6) immediate; 4th(8) & 5th(10) pending
    await request(app)
      .put('/api/v1/settings/adjustmentApprovalPct')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({ value: 7 });

    await Inventory.create({
      locationId: kebele._id,
      goodsId: sugar._id,
      batchNumber: 'SUG-CUM-01',
      quantity: 100,
      expiryDate: new Date(Date.now() + 90 * 86400000),
      status: 'available'
    });

    const statuses = [];
    for (let i = 1; i <= 5; i++) {
      const res = await request(app)
        .post('/api/v1/inventory/write-off')
        .set('Authorization', `Bearer ${kebeleDistToken}`)
        .send({
          goodsId: sugar._id,
          batchNumber: 'SUG-CUM-01',
          quantity: 2,
          reason: `Damaged bag batch slice #${i} in warehouse`
        });
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
    expect(statuses[3]).toBe(202);
    expect(statuses[4]).toBe(202);

    const cumBatch = await Inventory.findOne({ locationId: kebele._id, batchNumber: 'SUG-CUM-01' });
    expect(cumBatch.quantity).toBe(94);
    expect(cumBatch.originalQuantity).toBe(100);

    // (2) On a fresh 100 kg batch with 5% threshold, a 6% pending request makes a subsequent 1% reduction pending too
    await request(app)
      .put('/api/v1/settings/adjustmentApprovalPct')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({ value: 5 });

    await Inventory.create({
      locationId: kebele._id,
      goodsId: sugar._id,
      batchNumber: 'SUG-PEND-02',
      quantity: 100,
      expiryDate: new Date(Date.now() + 90 * 86400000),
      status: 'available'
    });

    const firstLarge = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-PEND-02',
        newQuantity: 94,
        reason: 'Torn sack spillage of 6 kg pending review'
      });
    expect(firstLarge.status).toBe(202);
    expect(firstLarge.body.data.pendingApproval).toBe(true);

    const smallAfterPending = await request(app)
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-PEND-02',
        newQuantity: 99,
        reason: 'Small 1 kg variance while prior request is pending'
      });
    expect(smallAfterPending.status).toBe(202);
    expect(smallAfterPending.body.data.pendingApproval).toBe(true);

    const pendBatch = await Inventory.findOne({ locationId: kebele._id, batchNumber: 'SUG-PEND-02' });
    expect(pendBatch.quantity).toBe(100);
  });

  test('Approval refuses when batch quantity dropped below requested reduction (leaves request pending); legacy batch originalQuantity backfilled from first StockMovement', async () => {
    // 1. Insert a legacy batch without originalQuantity (simulating existing batch: first received 100, later distributed 60 -> 40 left)
    const legacyInsert = await Inventory.collection.insertOne({
      locationId: new mongoose.Types.ObjectId(kebele._id),
      goodsId: new mongoose.Types.ObjectId(sugar._id),
      batchNumber: 'SUG-LEG-01',
      quantity: 40,
      receivedDate: new Date(Date.now() - 10 * 86400000),
      expiryDate: new Date(Date.now() + 90 * 86400000),
      status: 'available',
      createdAt: new Date(Date.now() - 10 * 86400000),
      updatedAt: new Date()
    });
    const kebeleDistUser = await User.findOne({ username: 'kebele_distributer' });
    await StockMovement.create([
      {
        type: 'transfer_in',
        locationId: kebele._id,
        goodsId: sugar._id,
        batchNumber: 'SUG-LEG-01',
        quantityChange: 100,
        balanceAfter: 100,
        refType: 'supply_order',
        reason: 'Confirmed transfer receipt',
        createdBy: kebeleDistUser._id,
        createdAt: new Date(Date.now() - 10 * 86400000)
      },
      {
        type: 'distribution',
        locationId: kebele._id,
        goodsId: sugar._id,
        batchNumber: 'SUG-LEG-01',
        quantityChange: -60,
        balanceAfter: 40,
        refType: 'distribution',
        reason: 'Household distributions',
        createdBy: kebeleDistUser._id,
        createdAt: new Date(Date.now() - 5 * 86400000)
      }
    ]);

    // Backfill fills originalQuantity = 100 (from first StockMovement), NOT current 40
    const backfilledCount = await inventoryService.backfillMissingOriginalQuantities();
    expect(backfilledCount).toBeGreaterThanOrEqual(1);
    const backfilledBatch = await Inventory.findById(legacyInsert.insertedId);
    expect(backfilledBatch.originalQuantity).toBe(100);

    // With 5% of original 100 = 5 kg allowed, a 4 kg write-off (which is 10% of current 40, but 4% of original 100) applies immediately!
    const withinOrig = await request(app)
      .post('/api/v1/inventory/write-off')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-LEG-01',
        quantity: 4,
        reason: 'Damaged 4 kg packet within 5% of original 100 kg'
      });
    expect(withinOrig.status).toBe(200);
    expect(withinOrig.body.data.quantity).toBe(36);

    // 2. Request a 25 kg write-off (pending), then reduce batch via distribution/adjustment below 25 -> approval must fail and leave request pending
    const pendingBig = await request(app)
      .post('/api/v1/inventory/write-off')
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        goodsId: sugar._id,
        batchNumber: 'SUG-LEG-01',
        quantity: 25,
        reason: 'Large spoilage write-off awaiting Officer approval'
      });
    expect(pendingBig.status).toBe(202);
    const pendingReqId = pendingBig.body.data.request._id;

    // Simulate stock dropping from 36 to 15 before Officer approves
    await Inventory.updateOne({ _id: legacyInsert.insertedId }, { $set: { quantity: 15 } });

    const approveFail = await request(app)
      .post(`/api/v1/inventory/adjustment-requests/${pendingReqId}/decide`)
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ decision: 'approve', decisionReason: 'Attempting approval after stock fell' });
    expect(approveFail.status).toBe(400);
    expect(approveFail.body.message).toMatch(/remains pending|less than the requested reduction/i);

    const reqAfterFail = await StockAdjustmentRequest.findById(pendingReqId);
    expect(reqAfterFail.status).toBe('pending');
    const batchAfterFail = await Inventory.findById(legacyInsert.insertedId);
    expect(batchAfterFail.quantity).toBe(15);
  });

  test('Kebele Officer bulk-imports households via CSV and Woreda Officer bulk-verifies them (BR-11)', async () => {
    const importRes = await request(app)
      .post('/api/v1/beneficiaries/bulk-import')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        kebeleId: kebele._id,
        households: [
          {
            headName: 'Almaz Tesfaye',
            gender: 'female',
            idType: 'fayda',
            idNumber: '5555666677778881',
            phone: '0911556677',
            familySize: 4
          },
          {
            headName: 'Bekele Tadesse',
            gender: 'male',
            idType: 'fayda',
            idNumber: '5555666677778882',
            phone: '0911556678',
            familySize: 3
          }
        ]
      });

    expect(importRes.status).toBe(201);
    expect(importRes.body.data.importedCount).toBe(2);
    const importedIds = importRes.body.data.imported.map(h => h._id);

    // Kebele Officer cannot bulk-verify their own imported households (One Owner Per Step)
    const kebeleAttempt = await request(app)
      .post('/api/v1/beneficiaries/bulk-verify')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ beneficiaryIds: importedIds });
    expect(kebeleAttempt.status).toBe(403);

    // Woreda Officer bulk-verifies both households in one action
    const verifyRes = await request(app)
      .post('/api/v1/beneficiaries/bulk-verify')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ beneficiaryIds: importedIds });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verifiedCount).toBe(2);
    expect(verifyRes.body.data.skippedCount).toBe(0);

    const Beneficiary = require('../src/models/Beneficiary');
    const verifiedRows = await Beneficiary.find({ _id: { $in: importedIds } });
    expect(verifiedRows.every(r => r.status === 'verified' && r.verifiedBy)).toBe(true);

    const auditEntry = await AuditLog.findOne({ action: 'BENEFICIARY_BULK_VERIFY' });
    expect(auditEntry).toBeTruthy();
    expect(auditEntry.details.verifiedCount).toBe(2);
  });

  test('Option B Got-locked Distributer & Quota-based Fair Allocation Plan', async () => {
    // 1. Kebele Officer creates a Got-01-locked Distributer
    const got1DistCreate = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        fullName: 'Got 01 Distributer',
        username: 'got1_dist',
        password: 'Strong#Pass2026!',
        role: 'distributer',
        assignedGots: ['Got 01 (መሀል ሰፈር)'],
        mustChangePassword: false
      });
    expect(got1DistCreate.status).toBe(201);
    const got1DistToken = await loginAs('got1_dist');

    // 2. Register and Woreda-verify two households in Got 01 and Got 02
    const hh1Res = await request(app)
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        headName: 'Got One Citizen',
        gender: 'male',
        idType: 'fayda',
        idNumber: '6666777788889991',
        phone: '0911667781',
        got: 'Got 01 (መሀል ሰፈር)',
        kebeleId: kebele._id,
        familySize: 2 // Quota = 2 * 3 = 6 kg Sugar
      });
    expect(hh1Res.status).toBe(201);

    const hh2Res = await request(app)
      .post('/api/v1/beneficiaries')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({
        headName: 'Got Two Citizen',
        gender: 'female',
        idType: 'fayda',
        idNumber: '6666777788889992',
        phone: '0911667782',
        got: 'Got 02 (አባይ ማዶ)',
        kebeleId: kebele._id,
        familySize: 1 // Quota = 1 * 3 = 3 kg Sugar
      });
    expect(hh2Res.status).toBe(201);

    const hh1Id = hh1Res.body.data.beneficiary._id;
    const hh2Id = hh2Res.body.data.beneficiary._id;

    const bulkVerifyRes = await request(app)
      .post('/api/v1/beneficiaries/bulk-verify')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ beneficiaryIds: [hh1Id, hh2Id] });
    expect(bulkVerifyRes.status).toBe(200);

    // 3. Seed 6 kg Sugar in Kebele store (total demand = 6 + 3 = 9 kg -> fair balance = 4 kg Got 01, 2 kg Got 02; netOrderRecommended = 3 kg)
    await Inventory.create({
      locationId: kebele._id,
      goodsId: sugar._id,
      batchNumber: 'SUG-GOT-BAL-01',
      quantity: 6,
      receivedDate: new Date(),
      expiryDate: new Date(Date.now() + 90 * 86400000),
      status: 'available'
    });

    const planRes = await request(app)
      .get('/api/v1/supply-orders/allocation-plan')
      .set('Authorization', `Bearer ${kebeleOfficerToken}`);
    expect(planRes.status).toBe(200);
    const sugarPlan = planRes.body.data.commodities.find(c => c.goodsName === 'Sugar');
    expect(sugarPlan.remainingQuotaDemand).toBe(9);
    expect(sugarPlan.currentStock).toBe(6);
    expect(sugarPlan.netOrderRecommended).toBe(3);
    expect(sugarPlan.isBalancedWithoutShortage).toBe(false);
    const g1Plan = sugarPlan.byGot.find(g => g.got === 'Got 01 (መሀል ሰፈር)');
    const g2Plan = sugarPlan.byGot.find(g => g.got === 'Got 02 (አባይ ማዶ)');
    expect(g1Plan.fairAllocated).toBe(4);
    expect(g2Plan.fairAllocated).toBe(2);

    // 4. Got-01 Distributer can distribute to Got 01 household (201) but is strictly blocked (403) on Got 02 household
    const okDist = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${got1DistToken}`)
      .send({
        beneficiaryId: hh1Id,
        kebeleId: kebele._id,
        items: [{ goodsId: sugar._id, quantity: 3 }]
      });
    expect(okDist.status).toBe(201);

    const blockedDist = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${got1DistToken}`)
      .send({
        beneficiaryId: hh2Id,
        kebeleId: kebele._id,
        items: [{ goodsId: sugar._id, quantity: 2 }]
      });
    expect(blockedDist.status).toBe(403);
    expect(blockedDist.body.message).toMatch(/Option B|assigned strictly/i);
  });
});
