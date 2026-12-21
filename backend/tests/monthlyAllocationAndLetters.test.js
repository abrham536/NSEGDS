require('./setup');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Goods = require('../src/models/Goods');
const QuotaRule = require('../src/models/QuotaRule');
const Inventory = require('../src/models/Inventory');
const Notification = require('../src/models/Notification');
const MonthlyAllocation = require('../src/models/MonthlyAllocation');

jest.setTimeout(60000);

describe('Monthly Allocations, Collection Letters, Verified Directories & Dual-Level Officer Notifications', () => {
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
  let oil;

  const loginAs = async (username, password = 'Strong#Pass2026!') => {
    const res = await request(app).post('/api/v1/auth/login').send({ username, password });
    expect(res.status).toBe(200);
    return res.body.data.token;
  };

  beforeEach(async () => {
    const pwd = await User.hashPassword('Strong#Pass2026!');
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
    zoneOfficerToken = await loginAs('zone_officer');

    const zoneDistRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        fullName: 'Zone Distributer',
        username: 'zone_distributer',
        password: 'Strong#Pass2026!',
        role: 'distributer',
        mustChangePassword: false
      });
    expect(zoneDistRes.status).toBe(201);
    zoneDistToken = await loginAs('zone_distributer');

    const oilRes = await request(app)
      .post('/api/v1/goods')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({ name: 'Cooking Oil', nameAm: 'ዘይት', unit: 'liter', priceCeiling: 120 });
    expect(oilRes.status).toBe(201);
    oil = oilRes.body.data;
  });

  test('Zone Officer registers Woreda + valid Woreda Officer + valid Woreda Distributer; Woreda Officer can also register Woreda Distributer', async () => {
    // 1. Zone Officer creates Woreda + Officer + Distributer together
    const wRes = await request(app)
      .post('/api/v1/locations/woreda-with-officer')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        name: 'Basona Werana',
        code: 'NSZ-W11',
        officer: {
          fullName: 'Basona Woreda Officer',
          username: 'basona_officer',
          password: 'Strong#Pass2026!',
          phone: '+251911223344'
        },
        distributer: {
          fullName: 'Basona Primary Distributer',
          username: 'basona_dist_1',
          password: 'Strong#Pass2026!',
          phone: '+251911556677'
        }
      });
    expect(wRes.status).toBe(201);
    expect(wRes.body.data.officer.role).toBe('woreda_officer');
    expect(wRes.body.data.distributer.role).toBe('distributer');
    const createdWoreda = wRes.body.data.woreda;

    // 2. Zone Officer can register a second Woreda Distributer directly via /users
    const extraByZone = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        fullName: 'Basona Second Distributer',
        username: 'basona_dist_2',
        password: 'Strong#Pass2026!',
        role: 'distributer',
        locationId: createdWoreda._id,
        mustChangePassword: false
      });
    expect(extraByZone.status).toBe(201);
    expect(extraByZone.body.data.locationId).toBe(createdWoreda._id);

    // 3. Woreda Officer can ALSO still register & view Woreda Distributers in their own Woreda
    const wOfficerToken = await loginAs('basona_officer');
    const extraByWoreda = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${wOfficerToken}`)
      .send({
        fullName: 'Basona Third Distributer',
        username: 'basona_dist_3',
        password: 'Strong#Pass2026!',
        role: 'distributer',
        mustChangePassword: false
      });
    expect(extraByWoreda.status).toBe(201);
    expect(extraByWoreda.body.data.locationId).toBe(createdWoreda._id);

    // 4. Zone Distributer retrieves verified Woreda Distributers & Valid Officers directory
    const dirRes = await request(app)
      .get('/api/v1/users/receiving-directory')
      .set('Authorization', `Bearer ${zoneDistToken}`);
    expect(dirRes.status).toBe(200);
    expect(dirRes.body.data.childType).toBe('woreda');
    const basonaEntry = dirRes.body.data.offices.find(o => o.code === 'NSZ-W11');
    expect(basonaEntry).toBeTruthy();
    expect(basonaEntry.validOfficers.map(o => o.username)).toContain('basona_officer');
    expect(basonaEntry.distributers.map(d => d.username)).toEqual(
      expect.arrayContaining(['basona_dist_1', 'basona_dist_2', 'basona_dist_3'])
    );
  });

  test('End-to-end Zone -> Woreda -> Kebele monthly allocation, one-time letter, dispatch & receipt with dual-level officer notifications', async () => {
    // Setup Woreda + Officer + Distributer, and Kebele + Officer + Distributer
    const wRes = await request(app)
      .post('/api/v1/locations/woreda-with-officer')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        name: 'Debre Berhan City',
        code: 'NSZ-W01',
        officer: {
          fullName: 'DB Woreda Officer',
          username: 'db_woreda_officer',
          password: 'Strong#Pass2026!'
        },
        distributer: {
          fullName: 'DB Woreda Distributer',
          username: 'db_woreda_dist',
          password: 'Strong#Pass2026!',
          phone: '+251911001122'
        }
      });
    expect(wRes.status).toBe(201);
    woreda = wRes.body.data.woreda;
    const woredaDistId = wRes.body.data.distributer._id;
    woredaOfficerToken = await loginAs('db_woreda_officer');
    woredaDistToken = await loginAs('db_woreda_dist');

    const kRes = await request(app)
      .post('/api/v1/locations/kebele-with-officer')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({
        name: 'Kebele 01',
        code: 'NSZ-W01-K01',
        officer: {
          fullName: 'K01 Officer',
          username: 'k01_officer',
          password: 'Strong#Pass2026!'
        },
        distributer: {
          fullName: 'K01 Distributer',
          username: 'k01_dist',
          password: 'Strong#Pass2026!'
        }
      });
    expect(kRes.status).toBe(201);
    kebele = kRes.body.data.kebele;
    const kebeleDistId = kRes.body.data.distributer._id;
    kebeleOfficerToken = await loginAs('k01_officer');
    kebeleDistToken = await loginAs('k01_dist');

    // 1. Goods arrive at Zone
    const zRec = await request(app)
      .post('/api/v1/inventory/receive')
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({
        goodsId: oil._id,
        batchNumber: 'OIL-Z-001',
        quantity: 500,
        expiryDate: new Date(Date.now() + 90 * 86400000).toISOString()
      });
    expect(zRec.status).toBe(201);

    // Over-allocation above Zone stock (500) is rejected
    const overAlloc = await request(app)
      .post('/api/v1/allocations/publish')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        goodsId: oil._id,
        unitPrice: 135,
        quotaPerPerson: 2.5,
        maxPerHousehold: 10,
        allocations: [{ toLocationId: woreda._id, allocatedQuantity: 600 }]
      });
    expect(overAlloc.status).toBe(400);

    // 2. Zone Officer publishes monthly allocation + sets price (135) + sets family quota (2.5 / 10)
    const pubZoneRes = await request(app)
      .post('/api/v1/allocations/publish')
      .set('Authorization', `Bearer ${zoneOfficerToken}`)
      .send({
        goodsId: oil._id,
        unitPrice: 135,
        quotaPerPerson: 2.5,
        maxPerHousehold: 10,
        allocations: [{ toLocationId: woreda._id, allocatedQuantity: 300 }]
      });
    expect(pubZoneRes.status).toBe(201);
    const zoneAllocId = pubZoneRes.body.data.allocations[0]._id;

    // Price & QuotaRule updated
    const updatedOil = await Goods.findById(oil._id).lean();
    expect(updatedOil.priceCeiling).toBe(135);
    const savedRule = await QuotaRule.findOne({ goodsId: oil._id }).lean();
    expect(savedRule.quantityPerPerson).toBe(2.5);
    expect(savedRule.maxPerHousehold).toBe(10);

    // Zone Distributer sees allocated total for Woredas
    const zdAllocRes = await request(app)
      .get('/api/v1/allocations')
      .set('Authorization', `Bearer ${zoneDistToken}`);
    expect(zdAllocRes.status).toBe(200);
    expect(zdAllocRes.body.data.outgoingSummaryByGoods[0].totalAllocated).toBe(300);
    expect(zdAllocRes.body.data.outgoing[0].toLocationId._id).toBe(woreda._id);

    // Woreda Officer sees their allocated good for the month
    const woAllocRes = await request(app)
      .get('/api/v1/allocations')
      .set('Authorization', `Bearer ${woredaOfficerToken}`);
    expect(woAllocRes.status).toBe(200);
    expect(woAllocRes.body.data.incoming).toHaveLength(1);
    expect(woAllocRes.body.data.incoming[0].allocatedQuantity).toBe(300);
    expect(woAllocRes.body.data.incoming[0].unitPrice).toBe(135);

    // 3. Woreda Officer issues one-time Collection Letter to Woreda Distributer
    // Assigning a distributer from another office fails
    const badDistLetter = await request(app)
      .post(`/api/v1/allocations/${zoneAllocId}/issue-letter`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ assignedDistributerId: kebeleDistId });
    expect(badDistLetter.status).toBe(400);

    const letterRes = await request(app)
      .post(`/api/v1/allocations/${zoneAllocId}/issue-letter`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ assignedDistributerId: woredaDistId, letterNote: 'Collect 300L Oil from Zone' });
    expect(letterRes.status).toBe(200);
    expect(letterRes.body.data.status).toBe('letter_issued');
    expect(letterRes.body.data.letterNo).toMatch(/^LTR-/);
    const supplyOrderId = letterRes.body.data.supplyOrderId._id;

    // One-time check: issuing a second letter for same allocation is blocked (409)
    const dupLetterRes = await request(app)
      .post(`/api/v1/allocations/${zoneAllocId}/issue-letter`)
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({ assignedDistributerId: woredaDistId });
    expect(dupLetterRes.status).toBe(409);

    // Printable letter retrieval works for assigned Woreda Distributer
    const viewLetterRes = await request(app)
      .get(`/api/v1/allocations/${zoneAllocId}/letter`)
      .set('Authorization', `Bearer ${woredaDistToken}`);
    expect(viewLetterRes.status).toBe(200);
    expect(viewLetterRes.body.data.letterVerificationCode).toBeTruthy();

    // 4. Zone Distributer dispatches directly without extra Zone Officer approval click
    const dispatchRes = await request(app)
      .post(`/api/v1/supply-orders/${supplyOrderId}/dispatch`)
      .set('Authorization', `Bearer ${zoneDistToken}`)
      .send({});
    expect(dispatchRes.status).toBe(200);
    const tn = dispatchRes.body.data.transfer_note_number;
    expect(tn).toBeTruthy();

    // Both Zone Officer AND Woreda Officer notified on dispatch!
    const [zOfficerUser, wOfficerUser, kOfficerUser, zDistUser, wDistUser] = await Promise.all([
      User.findOne({ username: 'zone_officer' }),
      User.findOne({ username: 'db_woreda_officer' }),
      User.findOne({ username: 'k01_officer' }),
      User.findOne({ username: 'zone_distributer' }),
      User.findOne({ username: 'db_woreda_dist' })
    ]);

    expect(
      await Notification.findOne({ userId: zOfficerUser._id, type: 'order_dispatched', refId: supplyOrderId })
    ).toBeTruthy();
    expect(
      await Notification.findOne({ userId: wOfficerUser._id, type: 'order_dispatched', refId: supplyOrderId })
    ).toBeTruthy();
    expect(
      await Notification.findOne({ userId: wDistUser._id, type: 'order_dispatched', refId: supplyOrderId })
    ).toBeTruthy();

    // 5. Woreda Distributer accepts goods
    const recvRes = await request(app)
      .post(`/api/v1/supply-orders/${supplyOrderId}/receive`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({
        transfer_note_number: tn,
        receivedItems: [{ goodsId: oil._id, quantityReceived: 300 }]
      });
    expect(recvRes.status).toBe(200);

    // Allocation synced to 'received' & both Zone Officer and Woreda Officer notified on acceptance!
    const syncedAlloc = await MonthlyAllocation.findById(zoneAllocId).lean();
    expect(syncedAlloc.status).toBe('received');
    expect(
      await Notification.findOne({ userId: zOfficerUser._id, type: 'order_received', refId: supplyOrderId })
    ).toBeTruthy();
    expect(
      await Notification.findOne({ userId: wOfficerUser._id, type: 'order_received', refId: supplyOrderId })
    ).toBeTruthy();
    expect(
      await Notification.findOne({ userId: zDistUser._id, type: 'order_received', refId: supplyOrderId })
    ).toBeTruthy();

    const woredaInv = await Inventory.findOne({ locationId: woreda._id, goodsId: oil._id });
    expect(woredaInv.quantity).toBe(300);

    // 6. Woreda -> Kebele flow: Woreda Officer cannot override Zone's price/quota; inherits Zone values
    const woredaOverrideAttempt = await request(app)
      .post('/api/v1/allocations/publish')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({
        goodsId: oil._id,
        unitPrice: 200,
        allocations: [{ toLocationId: kebele._id, allocatedQuantity: 150 }]
      });
    expect(woredaOverrideAttempt.status).toBe(403);

    const pubKebeleRes = await request(app)
      .post('/api/v1/allocations/publish')
      .set('Authorization', `Bearer ${woredaOfficerToken}`)
      .send({
        goodsId: oil._id,
        allocations: [{ toLocationId: kebele._id, allocatedQuantity: 150 }]
      });
    expect(pubKebeleRes.status).toBe(201);
    const kebeleAllocId = pubKebeleRes.body.data.allocations[0]._id;

    // Woreda Distributer sees Kebele Distributers directory
    const wdDirRes = await request(app)
      .get('/api/v1/users/receiving-directory')
      .set('Authorization', `Bearer ${woredaDistToken}`);
    expect(wdDirRes.status).toBe(200);
    expect(wdDirRes.body.data.childType).toBe('kebele');
    expect(wdDirRes.body.data.offices[0].distributers.map(d => d.username)).toContain('k01_dist');

    // Kebele Officer issues Collection Letter to Kebele Distributer
    const kLetterRes = await request(app)
      .post(`/api/v1/allocations/${kebeleAllocId}/issue-letter`)
      .set('Authorization', `Bearer ${kebeleOfficerToken}`)
      .send({ assignedDistributerId: kebeleDistId });
    expect(kLetterRes.status).toBe(200);
    const kOrderId = kLetterRes.body.data.supplyOrderId._id;

    // Woreda Distributer dispatches -> both Woreda Officer & Kebele Officer notified
    const kDispatchRes = await request(app)
      .post(`/api/v1/supply-orders/${kOrderId}/dispatch`)
      .set('Authorization', `Bearer ${woredaDistToken}`)
      .send({});
    expect(kDispatchRes.status).toBe(200);
    expect(
      await Notification.findOne({ userId: wOfficerUser._id, type: 'order_dispatched', refId: kOrderId })
    ).toBeTruthy();
    expect(
      await Notification.findOne({ userId: kOfficerUser._id, type: 'order_dispatched', refId: kOrderId })
    ).toBeTruthy();

    // Kebele Distributer accepts -> both Woreda Officer & Kebele Officer notified
    const kRecvRes = await request(app)
      .post(`/api/v1/supply-orders/${kOrderId}/receive`)
      .set('Authorization', `Bearer ${kebeleDistToken}`)
      .send({
        transfer_note_number: kDispatchRes.body.data.transfer_note_number,
        receivedItems: [{ goodsId: oil._id, quantityReceived: 150 }]
      });
    expect(kRecvRes.status).toBe(200);
    expect(
      await Notification.findOne({ userId: wOfficerUser._id, type: 'order_received', refId: kOrderId })
    ).toBeTruthy();
    expect(
      await Notification.findOne({ userId: kOfficerUser._id, type: 'order_received', refId: kOrderId })
    ).toBeTruthy();

    // 7. Reports: Allocations & Letters + Transfers & Shortages Reconciliation summary totals
    const allocRepRes = await request(app)
      .get('/api/v1/reports/allocations')
      .set('Authorization', `Bearer ${zoneOfficerToken}`);
    expect(allocRepRes.status).toBe(200);
    expect(allocRepRes.body.data.summary.totalAllocations).toBe(2);
    expect(allocRepRes.body.data.summary.lettersIssued).toBe(2);
    expect(allocRepRes.body.data.summary.received).toBe(2);
    expect(allocRepRes.body.data.summary.totalAllocatedQuantity).toBe(450);
    expect(allocRepRes.body.data.summary.totalEstimatedValueEtb).toBe(450 * 135);

    const reconRepRes = await request(app)
      .get('/api/v1/reports/reconciliation')
      .set('Authorization', `Bearer ${zoneOfficerToken}`);
    expect(reconRepRes.status).toBe(200);
    expect(reconRepRes.body.data.summary.totalTransfers).toBe(2);
    expect(reconRepRes.body.data.summary.receivedInFull).toBe(2);
    expect(reconRepRes.body.data.summary.totalDispatchedQty).toBe(450);
    expect(reconRepRes.body.data.summary.totalReceivedQty).toBe(450);
    expect(reconRepRes.body.data.summary.totalShortageQty).toBe(0);
  });
});
