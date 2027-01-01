require('./setup');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const Location = require('../src/models/Location');
const User = require('../src/models/User');
const Goods = require('../src/models/Goods');
const QuotaRule = require('../src/models/QuotaRule');
const Inventory = require('../src/models/Inventory');
const Beneficiary = require('../src/models/Beneficiary');
const Setting = require('../src/models/Setting');
const AuditLog = require('../src/models/AuditLog');
const FingerprintVerification = require('../src/models/FingerprintVerification');

describe('Simulated Fingerprint Verification & Security Rules', () => {
  const signToken = (user) =>
    jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const createFixtures = async () => {
    const zone = await Location.create({ name: 'North Shewa Zone', code: 'Z-FP', type: 'zone' });
    const woreda = await Location.create({ name: 'Minjar Woreda', code: 'W-FP', type: 'woreda', parentId: zone._id });
    const kebele1 = await Location.create({
      name: 'Kebele 01',
      code: 'K-FP1',
      type: 'kebele',
      parentId: woreda._id,
      gots: ['Got 1']
    });
    const kebele2 = await Location.create({
      name: 'Kebele 02',
      code: 'K-FP2',
      type: 'kebele',
      parentId: woreda._id,
      gots: ['Got 1']
    });

    const passwordHash = await User.hashPassword('Strong#Pass2026!');
    const zoneOfficer = await User.create({
      fullName: 'Zone Officer FP',
      username: 'zo_fp',
      passwordHash,
      role: 'zone_officer',
      locationId: zone._id
    });
    const woredaOfficer = await User.create({
      fullName: 'Woreda Officer FP',
      username: 'wo_fp',
      passwordHash,
      role: 'woreda_officer',
      locationId: woreda._id
    });
    const kebeleOfficer1 = await User.create({
      fullName: 'Kebele Officer 1',
      username: 'ko1_fp',
      passwordHash,
      role: 'kebele_officer',
      locationId: kebele1._id
    });
    const kebeleOfficer2 = await User.create({
      fullName: 'Kebele Officer 2',
      username: 'ko2_fp',
      passwordHash,
      role: 'kebele_officer',
      locationId: kebele2._id
    });
    const distributer1 = await User.create({
      fullName: 'Kebele Dist 1',
      username: 'kd1_fp',
      passwordHash,
      role: 'distributer',
      locationId: kebele1._id,
      assignedGots: ['Got 1']
    });
    const distributer2 = await User.create({
      fullName: 'Kebele Dist 2',
      username: 'kd2_fp',
      passwordHash,
      role: 'distributer',
      locationId: kebele1._id,
      assignedGots: ['Got 1']
    });

    const sugar = await Goods.create({ name: 'Sugar', unit: 'kg', priceCeiling: 70, isActive: true });
    await QuotaRule.create({ goodsId: sugar._id, quantityPerPerson: 2, minPerHousehold: 2, maxPerHousehold: 10 });
    await Inventory.create({
      locationId: kebele1._id,
      goodsId: sugar._id,
      batchNumber: 'SUG-FP-01',
      quantity: 500,
      expiryDate: new Date(Date.now() + 180 * 86400000),
      status: 'available'
    });

    const household = await Beneficiary.create({
      headName: 'Abebe Tesfaye',
      gender: 'male',
      idType: 'fayda',
      idNumber: '1111222233334444',
      faydaId: '1111222233334444',
      phone: '0911001122',
      familySize: 5,
      kebeleId: kebele1._id,
      woredaId: woreda._id,
      got: 'Got 1',
      status: 'verified',
      rationCardId: 'RC-FP-001',
      registeredBy: kebeleOfficer1._id
    });

    return {
      zone,
      woreda,
      kebele1,
      kebele2,
      zoneOfficer,
      woredaOfficer,
      kebeleOfficer1,
      kebeleOfficer2,
      distributer1,
      distributer2,
      sugar,
      household
    };
  };

  it('allows toggling fingerprintSimulationEnabled ON/OFF and skips scan when OFF', async () => {
    const f = await createFixtures();

    // Setting OFF by default -> distribution succeeds without scan
    const resOff = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({
        beneficiaryId: f.household._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'HEAD' }
      });
    expect(resOff.status).toBe(201);
    expect(resOff.body.data.verificationMethod).toBe('none');

    // Zone Officer turns setting ON
    const setRes = await request(app)
      .put('/api/v1/settings/fingerprintSimulationEnabled')
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`)
      .send({ value: true });
    expect(setRes.status).toBe(200);
    expect(setRes.body.data.value).toBe(true);

    // Without verification -> refused (403)
    const noVerRes = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({
        beneficiaryId: f.household._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'HEAD' }
      });
    expect(noVerRes.status).toBe(403);
  });

  it('supports enroll (hash-only), match, one-time use, proxy match, and reversal without scan', async () => {
    const f = await createFixtures();
    await Setting.create({ key: 'fingerprintSimulationEnabled', value: true });

    // Officer from another Kebele cannot enroll
    const otherEnroll = await request(app)
      .post('/api/v1/fingerprints/enroll')
      .set('Authorization', `Bearer ${signToken(f.kebeleOfficer2)}`)
      .send({ beneficiaryId: f.household._id, collectorType: 'HEAD' });
    expect(otherEnroll.status).toBe(403);

    // Kebele Officer 1 enrolls Head
    const enrollHead = await request(app)
      .post('/api/v1/fingerprints/enroll')
      .set('Authorization', `Bearer ${signToken(f.kebeleOfficer1)}`)
      .send({ beneficiaryId: f.household._id, collectorType: 'HEAD' });
    expect(enrollHead.status).toBe(201);
    const headCode = enrollHead.body.data.testCode;
    expect(headCode).toMatch(/^FP-/);

    // Stored hash is not equal to plaintext code
    const dbBen = await Beneficiary.findById(f.household._id).select('+fingerprintSimulation.headHash');
    expect(dbBen.fingerprintSimulation.headHash).toBeTruthy();
    expect(dbBen.fingerprintSimulation.headHash).not.toBe(headCode);

    // Scan match as Distributer 1
    const scanRes = await request(app)
      .post('/api/v1/fingerprints/verify')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({ beneficiaryId: f.household._id, collectorType: 'HEAD', testCode: headCode });
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.data.status).toBe('matched');

    // Different Distributer cannot use Distributer 1's verification
    const wrongDist = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.distributer2)}`)
      .send({
        beneficiaryId: f.household._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'HEAD' }
      });
    expect(wrongDist.status).toBe(403);

    // Collector type mismatch (verified HEAD, distributing PROXY) -> refused
    const mismatchCollector = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({
        beneficiaryId: f.household._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'PROXY', collectorName: 'Kebede', collectorId: 'ID-99' }
      });
    expect(mismatchCollector.status).toBe(403);

    // Distributer 1 distributes -> succeeds & marks verification used
    const distRes = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({
        beneficiaryId: f.household._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'HEAD' }
      });
    expect(distRes.status).toBe(201);
    expect(distRes.body.data.verificationMethod).toBe('fingerprint');

    // Receipt includes verificationMethod
    const receiptRes = await request(app)
      .get(`/api/v1/distributions/${distRes.body.data._id}/receipt`)
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`);
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.body.data.verificationMethod).toBe('fingerprint');

    // Reused verification -> refused
    const reuseRes = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({
        beneficiaryId: f.household._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'HEAD' }
      });
    expect(reuseRes.status).toBe(403);

    // Reversal does NOT require a fingerprint scan
    const revReq = await request(app)
      .post(`/api/v1/distributions/${distRes.body.data._id}/request-reversal`)
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({ reason: 'Wrong amount entered' });
    expect(revReq.status).toBe(200);

    const revDecide = await request(app)
      .post(`/api/v1/distributions/${distRes.body.data._id}/decide-reversal`)
      .set('Authorization', `Bearer ${signToken(f.kebeleOfficer1)}`)
      .send({ decision: 'approve', decisionNote: 'Approved' });
    expect(revDecide.status).toBe(200);

    // Proxy enrollment + proxy scan + proxy distribution
    const enrollProxy = await request(app)
      .post('/api/v1/fingerprints/enroll')
      .set('Authorization', `Bearer ${signToken(f.kebeleOfficer1)}`)
      .send({
        beneficiaryId: f.household._id,
        collectorType: 'PROXY',
        proxyName: 'Sara Alemu',
        proxyIdNumber: '1234567890123456'
      });
    expect(enrollProxy.status).toBe(201);

    const scanProxy = await request(app)
      .post('/api/v1/fingerprints/verify')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({
        beneficiaryId: f.household._id,
        collectorType: 'PROXY',
        testCode: enrollProxy.body.data.testCode
      });
    expect(scanProxy.status).toBe(200);

    const distProxy = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({
        beneficiaryId: f.household._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'PROXY', collectorName: 'Sara Alemu', collectorId: '1234567890123456' }
      });
    expect(distProxy.status).toBe(201);
    expect(distProxy.body.data.collectorType).toBe('PROXY');
    expect(distProxy.body.data.verificationMethod).toBe('fingerprint');
  });

  it('rejects expired verification, locks out after 3 failed scans, enforces Kebele Officer override, and reports to higher offices', async () => {
    const f = await createFixtures();
    await Setting.create({ key: 'fingerprintSimulationEnabled', value: true });

    const enroll = await request(app)
      .post('/api/v1/fingerprints/enroll')
      .set('Authorization', `Bearer ${signToken(f.kebeleOfficer1)}`)
      .send({ beneficiaryId: f.household._id, collectorType: 'HEAD' });
    const headCode = enroll.body.data.testCode;

    // Create an expired (>5 min old) verification directly and verify distribution rejects it
    await FingerprintVerification.create({
      beneficiaryId: f.household._id,
      kebeleId: f.kebele1._id,
      distributerId: f.distributer1._id,
      collectorType: 'HEAD',
      status: 'matched',
      used: false,
      expiresAt: new Date(Date.now() - 60 * 1000)
    });

    const expDist = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({
        beneficiaryId: f.household._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'HEAD' }
      });
    expect(expDist.status).toBe(403);

    // 3 failed scans in a row -> lockout for 10 minutes
    const fail1 = await request(app)
      .post('/api/v1/fingerprints/verify')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({ beneficiaryId: f.household._id, collectorType: 'HEAD', testCode: 'FP-WRONG1' });
    expect(fail1.status).toBe(400);

    const fail2 = await request(app)
      .post('/api/v1/fingerprints/verify')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({ beneficiaryId: f.household._id, collectorType: 'HEAD', testCode: 'FP-WRONG2' });
    expect(fail2.status).toBe(400);

    const fail3 = await request(app)
      .post('/api/v1/fingerprints/verify')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({ beneficiaryId: f.household._id, collectorType: 'HEAD', testCode: 'FP-WRONG3' });
    expect(fail3.status).toBe(423);

    // Even right code is blocked during lockout
    const lockedScan = await request(app)
      .post('/api/v1/fingerprints/verify')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({ beneficiaryId: f.household._id, collectorType: 'HEAD', testCode: headCode });
    expect(lockedScan.status).toBe(423);

    const lockoutAudit = await AuditLog.findOne({ action: 'FINGERPRINT_LOCKOUT', entityId: f.household._id });
    expect(lockoutAudit).toBeTruthy();
    expect(lockoutAudit.details.actorName).toBe('Kebele Dist 1');

    // Distributer cannot override
    const distOverride = await request(app)
      .post('/api/v1/fingerprints/override')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({ beneficiaryId: f.household._id, reason: 'Try skip' });
    expect(distOverride.status).toBe(403);

    // Officer from another Kebele cannot override
    const otherOfficerOverride = await request(app)
      .post('/api/v1/fingerprints/override')
      .set('Authorization', `Bearer ${signToken(f.kebeleOfficer2)}`)
      .send({ beneficiaryId: f.household._id, distributerId: f.distributer1._id, reason: 'Wrong kebele' });
    expect(otherOfficerOverride.status).toBe(403);

    // Override without a reason rejected
    const noReasonOverride = await request(app)
      .post('/api/v1/fingerprints/override')
      .set('Authorization', `Bearer ${signToken(f.kebeleOfficer1)}`)
      .send({ beneficiaryId: f.household._id, distributerId: f.distributer1._id, reason: '' });
    expect(noReasonOverride.status).toBe(400);

    // Kebele Officer 1 approves override with required reason
    const okOverride = await request(app)
      .post('/api/v1/fingerprints/override')
      .set('Authorization', `Bearer ${signToken(f.kebeleOfficer1)}`)
      .send({
        beneficiaryId: f.household._id,
        distributerId: f.distributer1._id,
        collectorType: 'HEAD',
        reason: 'Sensor smudge during demo'
      });
    expect(okOverride.status).toBe(200);

    // Distribution now succeeds and records officer_override + officer name + reason
    const distAfterOverride = await request(app)
      .post('/api/v1/distributions')
      .set('Authorization', `Bearer ${signToken(f.distributer1)}`)
      .send({
        beneficiaryId: f.household._id,
        items: [{ goodsId: f.sugar._id, quantity: 2 }],
        collectedBy: { collectorType: 'HEAD' }
      });
    expect(distAfterOverride.status).toBe(201);
    expect(distAfterOverride.body.data.verificationMethod).toBe('officer_override');
    expect(distAfterOverride.body.data.verificationOverrideByName).toBe('Kebele Officer 1');
    expect(distAfterOverride.body.data.verificationOverrideReason).toBe('Sensor smudge during demo');

    // Higher office (Zone Officer & Woreda Officer) sees failed attempts + overrides with counts per Kebele
    const reportRes = await request(app)
      .get('/api/v1/reports/fingerprint-overrides')
      .set('Authorization', `Bearer ${signToken(f.zoneOfficer)}`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.summary.totalFailed).toBe(3);
    expect(reportRes.body.data.summary.totalOverrides).toBe(1);
    expect(reportRes.body.data.countsByKebele.length).toBe(1);
    expect(reportRes.body.data.countsByKebele[0].failedCount).toBe(3);
    expect(reportRes.body.data.countsByKebele[0].overrideCount).toBe(1);
  });
});
