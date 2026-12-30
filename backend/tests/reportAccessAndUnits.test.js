require('./setup');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Location = require('../src/models/Location');
const Goods = require('../src/models/Goods');
const Inventory = require('../src/models/Inventory');
const StockMovement = require('../src/models/StockMovement');
const Beneficiary = require('../src/models/Beneficiary');
const Distribution = require('../src/models/Distribution');

jest.setTimeout(60000);

describe('Step 1 Reports: Distributor Own-Office Scope, No Mixed Units, By-Item & Cash Only', () => {
  let zone;
  let woredaA;
  let kebeleA;
  let kebeleB;
  let sugar;
  let oil;

  let adminToken;
  let zoneDistToken;
  let woredaDistToken;
  let kebeleDistAToken;
  let kebeleOfficerAToken;

  const loginAs = async (username, password = 'Strong#Pass2026!') => {
    const res = await request(app).post('/api/v1/auth/login').send({ username, password });
    expect(res.status).toBe(200);
    return res.body.data.token;
  };

  beforeEach(async () => {
    const pwd = await User.hashPassword('Strong#Pass2026!');

    zone = await Location.create({ name: 'North Shewa Zone', code: 'NSZ', type: 'zone' });
    woredaA = await Location.create({ name: 'Woreda A', code: 'NSZ-W01', type: 'woreda', parentId: zone._id });
    kebeleA = await Location.create({ name: 'Kebele A', code: 'NSZ-W01-K01', type: 'kebele', parentId: woredaA._id });
    kebeleB = await Location.create({ name: 'Kebele B', code: 'NSZ-W01-K02', type: 'kebele', parentId: woredaA._id });

    sugar = await Goods.create({ name: 'Sugar', nameAm: 'ስኳር', unit: 'kg', priceCeiling: 80 });
    oil = await Goods.create({ name: 'Cooking Oil', nameAm: 'ዘይት', unit: 'liter', priceCeiling: 120 });

    await User.create({ fullName: 'Admin', username: 'admin', passwordHash: pwd, role: 'admin' });
    const zd = await User.create({ fullName: 'Zone Dist', username: 'zone_dist', passwordHash: pwd, role: 'distributer', locationId: zone._id });
    const wd = await User.create({ fullName: 'Woreda Dist', username: 'woreda_dist', passwordHash: pwd, role: 'distributer', locationId: woredaA._id });
    const kd = await User.create({ fullName: 'Kebele A Dist', username: 'kebele_dist_a', passwordHash: pwd, role: 'distributer', locationId: kebeleA._id });
    const ko = await User.create({ fullName: 'Kebele A Officer', username: 'kebele_off_a', passwordHash: pwd, role: 'kebele_officer', locationId: kebeleA._id });

    adminToken = await loginAs('admin');
    zoneDistToken = await loginAs('zone_dist');
    woredaDistToken = await loginAs('woreda_dist');
    kebeleDistAToken = await loginAs('kebele_dist_a');
    kebeleOfficerAToken = await loginAs('kebele_off_a');

    const futureExp = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

    // Zone stock: Sugar 100 kg received, 40 kg sent -> 60 kg left; Oil 50 L received -> 50 L left
    await Inventory.create([
      { locationId: zone._id, goodsId: sugar._id, batchNumber: 'SUG-Z1', quantity: 60, expiryDate: futureExp, status: 'available' },
      { locationId: zone._id, goodsId: oil._id, batchNumber: 'OIL-Z1', quantity: 50, expiryDate: futureExp, status: 'available' },
      { locationId: woredaA._id, goodsId: sugar._id, batchNumber: 'SUG-W1', quantity: 25, expiryDate: futureExp, status: 'available' },
      { locationId: kebeleA._id, goodsId: sugar._id, batchNumber: 'SUG-KA1', quantity: 10, expiryDate: futureExp, status: 'available' },
      { locationId: kebeleB._id, goodsId: sugar._id, batchNumber: 'SUG-KB1', quantity: 5, expiryDate: futureExp, status: 'available' }
    ]);

    await StockMovement.create([
      { locationId: zone._id, goodsId: sugar._id, batchNumber: 'SUG-Z1', type: 'receipt', quantityChange: 100, balanceAfter: 100, createdBy: zd._id },
      { locationId: zone._id, goodsId: sugar._id, batchNumber: 'SUG-Z1', type: 'transfer_out', quantityChange: -40, balanceAfter: 60, createdBy: zd._id },
      { locationId: zone._id, goodsId: oil._id, batchNumber: 'OIL-Z1', type: 'receipt', quantityChange: 50, balanceAfter: 50, createdBy: zd._id },
      { locationId: woredaA._id, goodsId: sugar._id, batchNumber: 'SUG-W1', type: 'transfer_in', quantityChange: 40, balanceAfter: 40, createdBy: wd._id },
      { locationId: woredaA._id, goodsId: sugar._id, batchNumber: 'SUG-W1', type: 'transfer_out', quantityChange: -15, balanceAfter: 25, createdBy: wd._id },
      { locationId: kebeleA._id, goodsId: sugar._id, batchNumber: 'SUG-KA1', type: 'transfer_in', quantityChange: 15, balanceAfter: 15, createdBy: kd._id },
      { locationId: kebeleA._id, goodsId: sugar._id, batchNumber: 'SUG-KA1', type: 'distribution', quantityChange: -5, balanceAfter: 10, createdBy: kd._id }
    ]);

    const ben = await Beneficiary.create({
      rationCardId: 'RC-KA-0001',
      headName: 'Abebe Kebede',
      gender: 'male',
      idNumber: '1234567890123456',
      faydaId: '1234567890123456',
      normalizedId: '1234567890123456',
      phone: '0911223344',
      kebeleId: kebeleA._id,
      woredaId: woredaA._id,
      familySize: 4,
      status: 'verified',
      registeredBy: ko._id
    });

    await Distribution.create([
      {
        receiptNo: 'REC-CASH-01',
        beneficiaryId: ben._id,
        kebeleId: kebeleA._id,
        periodKey: '2019-04',
        items: [{ goodsId: sugar._id, batchNumber: 'SUG-KA1', quantity: 5, unitPrice: 80, subtotal: 400 }],
        totalCash: 400,
        paymentMethod: 'CASH',
        paymentStatus: 'PAID',
        distributedBy: kd._id
      },
      {
        receiptNo: 'REC-SAMPLE-01',
        beneficiaryId: ben._id,
        kebeleId: kebeleA._id,
        periodKey: '2019-04',
        items: [{ goodsId: oil._id, batchNumber: 'OIL-KA1', quantity: 1, unitPrice: 120, subtotal: 120 }],
        totalCash: 120,
        paymentMethod: 'TELEBIRR_SAMPLE',
        paymentStatus: 'PAID',
        distributedBy: kd._id
      }
    ]);
  });

  test('Zone Distributor sees ONLY own Zone store in reports and gets 403 for Woreda/Kebele', async () => {
    const invRes = await request(app)
      .get('/api/v1/reports/inventory')
      .set('Authorization', `Bearer ${zoneDistToken}`);
    expect(invRes.status).toBe(200);
    invRes.body.data.forEach(b => {
      expect(b.locationId._id.toString()).toBe(zone._id.toString());
    });

    const forbiddenRes = await request(app)
      .get(`/api/v1/reports/inventory?locationId=${woredaA._id}`)
      .set('Authorization', `Bearer ${zoneDistToken}`);
    expect(forbiddenRes.status).toBe(403);

    const storeItemsRes = await request(app)
      .get('/api/v1/reports/store-items')
      .set('Authorization', `Bearer ${zoneDistToken}`);
    expect(storeItemsRes.status).toBe(200);
    const sugarRow = storeItemsRes.body.data.items.find(i => i.goodsName === 'Sugar');
    const oilRow = storeItemsRes.body.data.items.find(i => i.goodsName === 'Cooking Oil');
    expect(sugarRow).toMatchObject({ unit: 'kg', received: 100, givenOut: 40, left: 60 });
    expect(oilRow).toMatchObject({ unit: 'liter', received: 50, givenOut: 0, left: 50 });
  });

  test('Woreda Distributor sees ONLY own Woreda store and gets 403 for Zone or Kebele', async () => {
    const invRes = await request(app)
      .get('/api/v1/reports/inventory')
      .set('Authorization', `Bearer ${woredaDistToken}`);
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.length).toBe(1);
    expect(invRes.body.data[0].locationId._id.toString()).toBe(woredaA._id.toString());

    const zoneForbidden = await request(app)
      .get(`/api/v1/reports/store-items?locationId=${zone._id}`)
      .set('Authorization', `Bearer ${woredaDistToken}`);
    expect(zoneForbidden.status).toBe(403);

    const kebeleForbidden = await request(app)
      .get(`/api/v1/reports/store-items?locationId=${kebeleA._id}`)
      .set('Authorization', `Bearer ${woredaDistToken}`);
    expect(kebeleForbidden.status).toBe(403);
  });

  test('Kebele Distributor sees own store distributions, cash-only total, and gets 403 for another Kebele', async () => {
    const distRes = await request(app)
      .get('/api/v1/reports/distribution')
      .set('Authorization', `Bearer ${kebeleDistAToken}`);
    expect(distRes.status).toBe(200);
    expect(distRes.body.data.totalCashCollected).toBe(400);

    const forbiddenRes = await request(app)
      .get(`/api/v1/reports/inventory?locationId=${kebeleB._id}`)
      .set('Authorization', `Bearer ${kebeleDistAToken}`);
    expect(forbiddenRes.status).toBe(403);

    const itemsRes = await request(app)
      .get('/api/v1/reports/store-items')
      .set('Authorization', `Bearer ${kebeleDistAToken}`);
    expect(itemsRes.status).toBe(200);
    const sugarRow = itemsRes.body.data.items.find(i => i.goodsName === 'Sugar');
    expect(sugarRow).toMatchObject({ unit: 'kg', received: 15, givenOut: 5, left: 10 });
  });

  test('Movements, reconciliation, and allocations never return mixed-unit scalar totals', async () => {
    const moveRes = await request(app)
      .get('/api/v1/reports/movements')
      .set('Authorization', `Bearer ${zoneDistToken}`);
    expect(moveRes.status).toBe(200);
    expect(moveRes.body.data.summary.totalIn).toBeUndefined();
    expect(moveRes.body.data.summary.totalOut).toBeUndefined();
    expect(Array.isArray(moveRes.body.data.totalsByGoods)).toBe(true);

    const reconRes = await request(app)
      .get('/api/v1/reports/reconciliation')
      .set('Authorization', `Bearer ${zoneDistToken}`);
    expect(reconRes.status).toBe(200);
    expect(reconRes.body.data.summary.totalDispatchedQty).toBeUndefined();
    expect(reconRes.body.data.summary.totalReceivedQty).toBeUndefined();
    expect(reconRes.body.data.summary.totalShortageQty).toBeUndefined();
    expect(Array.isArray(reconRes.body.data.totalsByGoods)).toBe(true);

    const allocRes = await request(app)
      .get('/api/v1/reports/allocations')
      .set('Authorization', `Bearer ${zoneDistToken}`);
    expect(allocRes.status).toBe(200);
    expect(allocRes.body.data.summary.totalAllocatedQuantity).toBeUndefined();
    expect(Array.isArray(allocRes.body.data.totalsByGoods)).toBe(true);
  });

  test('Admin is blocked from reports (403) and allowed on audit logs (200)', async () => {
    const repRes = await request(app)
      .get('/api/v1/reports/store-items')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(repRes.status).toBe(403);

    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
  });
});
