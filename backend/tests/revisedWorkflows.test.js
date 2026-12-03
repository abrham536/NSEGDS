require('./setup');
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
});
