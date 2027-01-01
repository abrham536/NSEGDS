require('./setup');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const Location = require('../src/models/Location');
const User = require('../src/models/User');
const Goods = require('../src/models/Goods');
const Inventory = require('../src/models/Inventory');
const Beneficiary = require('../src/models/Beneficiary');
const MonthlyAllocation = require('../src/models/MonthlyAllocation');
const AuditLog = require('../src/models/AuditLog');
const { getEthiopianPeriodKey } = require('../src/utils/ethiopianDate');

describe('Quota Tiers, Shortage Mode, Need Summary, Woreda Inheritance & Got Report', () => {
  const signToken = (user) =>
    jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const createFixtures = async () => {
    const zone = await Location.create({ name: 'North Shewa Zone', code: 'Z-QT', type: 'zone' });
    const woreda1 = await Location.create({ name: 'Minjar Woreda', code: 'W1-QT', type: 'woreda', parentId: zone._id });
    const woreda2 = await Location.create({ name: 'Basona Woreda', code: 'W2-QT', type: 'woreda', parentId: zone._id });
    const kebele1 = await Location.create({
      name: 'Kebele 01',
      code: 'K1-QT',
      type: 'kebele',
      parentId: woreda1._id,
      gots: ['Got A', 'Got B']
    });
    const kebele2 = await Location.create({
      name: 'Kebele 02',
      code: 'K2-QT',
      type: 'kebele',
      parentId: woreda2._id,
      gots: ['Got 1']
    });

    const passwordHash = await User.hashPassword('Strong#Pass2026!');
    const zoneOfficer = await User.create({ fullName: 'Zone Officer', username: 'zo_qt', passwordHash, role: 'zone_officer', locationId: zone._id });
    const woredaOfficer1 = await User.create({ fullName: 'Woreda Officer 1', username: 'wo1_qt', passwordHash, role: 'woreda_officer', locationId: woreda1._id });
    const kebeleOfficer1 = await User.create({ fullName: 'Kebele Officer 1', username: 'ko1_qt', passwordHash, role: 'kebele_officer', locationId: kebele1._id });
    const kebeleDist1 = await User.create({ fullName: 'Kebele Dist 1', username: 'kd1_qt', passwordHash, role: 'distributer', locationId: kebele1._id });

    const sugar = await Goods.create({ name: 'Sugar', unit: 'kg', priceCeiling: 70, isActive: true });

    // Verified households in Kebele 1 (Woreda 1):
    // Got A: familySize 2 (group 1-2 => 2 normal / 1 shortage), familySize 4 (group 3-5 => 3 normal / 2 shortage)
    // Got B: familySize 6 (group 6+ => 5 normal / 2 shortage)
    // Plus 1 unverified household ('registered') that MUST NOT be counted!
    const hh1 = await Beneficiary.create({
      headName: 'HH Small', gender: 'male', idType: 'fayda', idNumber: '1000000000000001', faydaId: '1000000000000001',
      phone: '0911000001', familySize: 2, kebeleId: kebele1._id, woredaId: woreda1._id, got: 'Got A', status: 'verified',
      rationCardId: 'RC-QT-1', registeredBy: kebeleOfficer1._id
    });
    const hh2 = await Beneficiary.create({
      headName: 'HH Medium', gender: 'female', idType: 'fayda', idNumber: '1000000000000002', faydaId: '1000000000000002',
      phone: '0911000002', familySize: 4, kebeleId: kebele1._id, woredaId: woreda1._id, got: 'Got A', status: 'verified',
      rationCardId: 'RC-QT-2', registeredBy: kebeleOfficer1._id
    });
    const hh3 = await Beneficiary.create({
      headName: 'HH Large', gender: 'male', idType: 'fayda', idNumber: '1000000000000003', faydaId: '1000000000000003',
      phone: '0911000003', familySize: 6, kebeleId: kebele1._id, woredaId: woreda1._id, got: 'Got B', status: 'verified',
      rationCardId: 'RC-QT-3', registeredBy: kebeleOfficer1._id
    });
    await Beneficiary.create({
      headName: 'HH Unverified', gender: 'male', idType: 'fayda', idNumber: '1000000000000004', faydaId: '1000000000000004',
      phone: '0911000004', familySize: 7, kebeleId: kebele1._id, woredaId: woreda1._id, got: 'Got B', status: 'registered',
      rationCardId: 'RC-QT-4', registeredBy: kebeleOfficer1._id
    });

    // Verified household in Kebele 2 (Woreda 2): familySize 3 (group 3-5 => 3 normal / 2 shortage)
    await Beneficiary.create({
      headName: 'HH Woreda2', gender: 'female', idType: 'fayda', idNumber: '1000000000000005', faydaId: '1000000000000005',
      phone: '0911000005', familySize: 3, kebeleId: kebele2._id, woredaId: woreda2._id, got: 'Got 1', status: 'verified',
      rationCardId: 'RC-QT-5', registeredBy: kebeleOfficer1._id
    });

    // Zone stock: 8 kg (less than Normal total need 13 kg, more than Shortage total need 7 kg)
    await Inventory.create({
      locationId: zone._id, goodsId: sugar._id, batchNumber: 'Z-SUG-1', quantity: 8,
      expiryDate: new Date(Date.now() + 180 * 86400000), status: 'available'
    });
    // Woreda 1 stock: 10 kg; Kebele 1 stock: 10 kg
    await Inventory.create({
      locationId: woreda1._id, goodsId: sugar._id, batchNumber: 'W-SUG-1', quantity: 10,
      expiryDate: new Date(Date.now() + 180 * 86400000), status: 'available'
    });
    await Inventory.create({
      locationId: kebele1._id, goodsId: sugar._id, batchNumber: 'K-SUG-1', quantity: 10,
      expiryDate: new Date(Date.now() + 180 * 86400000), status: 'available'
    });

    return { zone, woreda1, woreda2, kebele1, kebele2, zoneOfficer, woredaOfficer1, kebeleOfficer1, kebeleDist1, sugar, hh1, hh2, hh3 };
  };

  it('Step 1-5: quota settings, Zone need table & shortage mode, Woreda inheritance, household distribution, and Got report', async () => {
    const f = await createFixtures();
    const periodKey = getEthiopianPeriodKey();

    // STEP 1: Quota Settings (presets stored in Setting + Zone Officer sets Normal/Shortage tiers + Woreda override)
    const getRules = await request(app)
      .get('/api/v1/quota-rules')
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`);
    expect(getRules.status).toBe(200);

    const settingsRes = await request(app)
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`);
    expect(settingsRes.status).toBe(200);
    const presetRow = settingsRes.body.data.find(s => s.key === 'quotaTierPresets');
    expect(presetRow.value.normal).toHaveLength(3);
    expect(presetRow.value.shortage).toHaveLength(3);

    // Woreda Officer cannot set quota rules
    const woSetRule = await request(app)
      .post('/api/v1/quota-rules')
      .set('Authorization', `Bearer ${signToken(f.woredaOfficer1)}`)
      .send({
        goodsId: f.sugar._id,
        useFamilyTiers: true,
        familyTiers: [
          { minMembers: 1, maxMembers: 2, quantity: 2 },
          { minMembers: 3, maxMembers: 5, quantity: 3 },
          { minMembers: 6, maxMembers: null, quantity: 5 }
        ]
      });
    expect(woSetRule.status).toBe(403);

    // Zone Officer sets Normal & Shortage tiers
    const setRule = await request(app)
      .post('/api/v1/quota-rules')
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`)
      .send({
        goodsId: f.sugar._id,
        useFamilyTiers: true,
        shortageMode: false,
        familyTiers: [
          { minMembers: 1, maxMembers: 2, quantity: 2 },
          { minMembers: 3, maxMembers: 5, quantity: 3 },
          { minMembers: 6, maxMembers: null, quantity: 5 }
        ],
        shortageTiers: [
          { minMembers: 1, maxMembers: 2, quantity: 1 },
          { minMembers: 3, maxMembers: 5, quantity: 2 },
          { minMembers: 6, maxMembers: null, quantity: 2 }
        ]
      });
    expect(setRule.status).toBe(200);

    // STEP 2: Zone Need Table (Normal mode: Woreda1 = 2+3+5 = 10 kg, Woreda2 = 3 kg, Total = 13 kg > 8 kg Zone stock)
    const needNormal = await request(app)
      .get(`/api/v1/allocations/need-summary?goodsId=${f.sugar._id}&periodKey=${periodKey}`)
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`);
    expect(needNormal.status).toBe(200);
    expect(needNormal.body.data.totalNeed).toBe(13);
    expect(needNormal.body.data.availableStock).toBe(8);
    expect(needNormal.body.data.exceedsStock).toBe(true);

    // Block allocation above Zone available stock (8 kg)
    const overAlloc = await request(app)
      .post('/api/v1/allocations/publish')
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`)
      .send({
        periodKey,
        goodsId: f.sugar._id,
        allocations: [
          { toLocationId: f.woreda1._id, allocatedQuantity: 10 },
          { toLocationId: f.woreda2._id, allocatedQuantity: 3 }
        ]
      });
    expect(overAlloc.status).toBe(400);

    // Zone Officer activates Shortage Mode -> Woreda1 = 1+2+2 = 5 kg, Woreda2 = 2 kg, Total = 7 kg <= 8 kg stock
    const toggleShortage = await request(app)
      .post('/api/v1/quota-rules')
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`)
      .send({ goodsId: f.sugar._id, shortageMode: true });
    expect(toggleShortage.status).toBe(200);

    const needShortage = await request(app)
      .get(`/api/v1/allocations/need-summary?goodsId=${f.sugar._id}&periodKey=${periodKey}`)
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`);
    expect(needShortage.status).toBe(200);
    expect(needShortage.body.data.totalNeed).toBe(7);
    expect(needShortage.body.data.exceedsStock).toBe(false);

    // Zone publishes allocation in Shortage mode -> snapshot saved on MonthlyAllocation
    const pubZone = await request(app)
      .post('/api/v1/allocations/publish')
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`)
      .send({
        periodKey,
        goodsId: f.sugar._id,
        allocations: [
          { toLocationId: f.woreda1._id, allocatedQuantity: 5 },
          { toLocationId: f.woreda2._id, allocatedQuantity: 2 }
        ]
      });
    expect(pubZone.status).toBe(201);
    const allocW1 = await MonthlyAllocation.findById(pubZone.body.data.allocations[0]._id);
    expect(allocW1.quotaMode).toBe('shortage');
    expect(allocW1.quotaTiersSnapshot).toHaveLength(3);

    // Zone sets a Woreda override for Woreda 1 with reason -> logged in AuditLog
    const ovRes = await request(app)
      .put(`/api/v1/quota-rules/${f.sugar._id}/woreda-override`)
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`)
      .send({
        woredaId: f.woreda1._id,
        reason: 'Drought relief priority',
        familyTiers: [
          { minMembers: 1, maxMembers: 2, quantity: 3 },
          { minMembers: 3, maxMembers: 5, quantity: 4 },
          { minMembers: 6, maxMembers: null, quantity: 6 }
        ],
        shortageTiers: [
          { minMembers: 1, maxMembers: 2, quantity: 2 },
          { minMembers: 3, maxMembers: 5, quantity: 2 },
          { minMembers: 6, maxMembers: null, quantity: 3 }
        ]
      });
    expect(ovRes.status).toBe(200);
    // Past allocation snapshot remains unchanged ('shortage' [1,2,2])!
    const pastAlloc = await MonthlyAllocation.findById(allocW1._id);
    expect(pastAlloc.quotaTiersSnapshot[0].quantity).toBe(1);

    const quotaAudit = await AuditLog.findOne({ action: 'QUOTA_WOREDA_OVERRIDE' });
    expect(quotaAudit).toBeTruthy();

    // STEP 3: Woreda Need Table & Allocation (inherits Zone's override for Woreda 1: 2+2+3 = 7 kg)
    const woredaNeed = await request(app)
      .get(`/api/v1/allocations/need-summary?goodsId=${f.sugar._id}&periodKey=${periodKey}`)
      .set('Authorization', `Bearer ${signToken(f.woredaOfficer1)}`);
    expect(woredaNeed.status).toBe(200);
    expect(woredaNeed.body.data.rows[0].totalHouseholds).toBe(3);
    expect(woredaNeed.body.data.rows[0].need).toBe(7);

    // Woreda Officer cannot change quotaPerPerson
    const woTamper = await request(app)
      .post('/api/v1/allocations/publish')
      .set('Authorization', `Bearer ${signToken(f.woredaOfficer1)}`)
      .send({
        periodKey,
        goodsId: f.sugar._id,
        quotaPerPerson: 99,
        allocations: [{ toLocationId: f.kebele1._id, allocatedQuantity: 7 }]
      });
    expect(woTamper.status).toBe(403);

    // Woreda Officer publishes Kebele allocation within Woreda stock (10 kg)
    const pubWoreda = await request(app)
      .post('/api/v1/allocations/publish')
      .set('Authorization', `Bearer ${signToken(f.woredaOfficer1)}`)
      .send({
        periodKey,
        goodsId: f.sugar._id,
        allocations: [{ toLocationId: f.kebele1._id, allocatedQuantity: 7 }]
      });
    expect(pubWoreda.status).toBe(201);

    // STEP 4: Household Distribution uses Woreda 1's active tier (hh1 familySize 2 => 2 kg; trying 3 kg blocked)
    const overQuotaDist = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.kebeleDist1)}`)
      .send({
        beneficiaryId: f.hh1._id,
        items: [{ goodsId: f.sugar._id, quantity: 3 }],
        collectedBy: { collectorType: 'HEAD' }
      });
    expect(overQuotaDist.status).toBe(400);

    const okDist = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.kebeleDist1)}`)
      .send({
        beneficiaryId: f.hh1._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'HEAD' }
      });
    expect(okDist.status).toBe(201);

    // STEP 5: Got Report (Got A: 2 verified hh, need 2+2=4, collected 2, remaining 2; Got B: 1 verified hh, need 3, collected 0, remaining 3)
    const gotRep = await request(app)
      .get(`/api/v1/reports/got-summary?goodsId=${f.sugar._id}&periodKey=${periodKey}`)
      .set('Authorization', `Bearer ${signToken(f.kebeleOfficer1)}`);
    expect(gotRep.status).toBe(200);
    const gotA = gotRep.body.data.rows.find(r => r.got === 'Got A');
    const gotB = gotRep.body.data.rows.find(r => r.got === 'Got B');
    expect(gotA.households).toBe(2);
    expect(gotA.need).toBe(4);
    expect(gotA.collected).toBe(2);
    expect(gotA.remaining).toBe(2);
    expect(gotB.households).toBe(1);
    expect(gotB.need).toBe(3);
    expect(gotB.collected).toBe(0);
    expect(gotB.remaining).toBe(3);

    // Zone Officer cannot view Got/household breakdown
    const zoneGotRep = await request(app)
      .get(`/api/v1/reports/got-summary?goodsId=${f.sugar._id}&periodKey=${periodKey}`)
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`);
    expect(zoneGotRep.status).toBe(403);
  });
});
