require('dotenv').config();
const { connectDB, disconnectDB } = require('./database');
const Location = require('../models/Location');
const User = require('../models/User');
const Goods = require('../models/Goods');
const Setting = require('../models/Setting');
const QuotaRule = require('../models/QuotaRule');
const QuotaBalance = require('../models/QuotaBalance');
const StockLevel = require('../models/StockLevel');
const Inventory = require('../models/Inventory');
const StockMovement = require('../models/StockMovement');
const StockCount = require('../models/StockCount');
const SupplyOrder = require('../models/SupplyOrder');
const Beneficiary = require('../models/Beneficiary');
const Distribution = require('../models/Distribution');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const Counter = require('../models/Counter');
const { NORTH_SHEWA_WOREDAS, INITIAL_KEBELES } = require('../constants/northShewaWoredas');

const WOREDA_DEMOGRAPHICS = {
  'NSZ-W01': { population: 185000, householdCount: 45000 },
  'NSZ-W02': { population: 65000, householdCount: 16000 },
  'NSZ-W03': { population: 42000, householdCount: 10500 },
  'NSZ-W04': { population: 38000, householdCount: 9500 },
  'NSZ-W05': { population: 35000, householdCount: 8800 },
  'NSZ-W06': { population: 48000, householdCount: 12000 },
  'NSZ-W07': { population: 92000, householdCount: 21000 },
  'NSZ-W08': { population: 88000, householdCount: 20000 },
  'NSZ-W09': { population: 95000, householdCount: 22000 },
  'NSZ-W10': { population: 72000, householdCount: 16500 },
  'NSZ-W11': { population: 145000, householdCount: 33000 },
  'NSZ-W12': { population: 48000, householdCount: 11000 },
  'NSZ-W13': { population: 130000, householdCount: 30000 },
  'NSZ-W14': { population: 68000, householdCount: 15500 },
  'NSZ-W15': { population: 76000, householdCount: 17500 },
  'NSZ-W16': { population: 64000, householdCount: 14800 },
  'NSZ-W17': { population: 142000, householdCount: 32500 },
  'NSZ-W18': { population: 138000, householdCount: 31500 },
  'NSZ-W19': { population: 56000, householdCount: 13000 },
  'NSZ-W20': { population: 62000, householdCount: 14200 },
  'NSZ-W21': { population: 98000, householdCount: 22500 },
  'NSZ-W22': { population: 152000, householdCount: 35000 },
  'NSZ-W23': { population: 94000, householdCount: 21500 },
  'NSZ-W24': { population: 146000, householdCount: 33500 },
  'NSZ-W25': { population: 82000, householdCount: 19000 },
  'NSZ-W26': { population: 104000, householdCount: 24000 },
  'NSZ-W27': { population: 74000, householdCount: 17000 },
  'NSZ-W28': { population: 95000, householdCount: 22000 }
};

const totalZonePopulation = Object.values(WOREDA_DEMOGRAPHICS).reduce((acc, curr) => acc + curr.population, 0);
const totalZoneHouseholds = Object.values(WOREDA_DEMOGRAPHICS).reduce((acc, curr) => acc + curr.householdCount, 0);

const seedData = async ({ shouldConnect = true, shouldDisconnect = true } = {}) => {
  try {
    console.log('--- Seeding North Shewa Zone Revised Essential Goods System ---');
    if (shouldConnect) {
      await connectDB();
    }

    await Promise.all([
      Location.deleteMany({}),
      User.deleteMany({}),
      Goods.deleteMany({}),
      Setting.deleteMany({}),
      QuotaRule.deleteMany({}),
      QuotaBalance.deleteMany({}),
      StockLevel.deleteMany({}),
      Inventory.deleteMany({}),
      StockMovement.deleteMany({}),
      StockCount.deleteMany({}),
      SupplyOrder.deleteMany({}),
      Beneficiary.deleteMany({}),
      Distribution.deleteMany({}),
      Notification.deleteMany({}),
      AuditLog.deleteMany({}),
      Counter.deleteMany({})
    ]);

    // 1. Administrative Hierarchy (Zone -> Woredas -> Kebeles)
    const zone = await Location.create({
      name: 'North Shewa Zone Administration',
      nameAm: 'የሰሜን ሸዋ ዞን አስተዳደር',
      code: 'NSZ',
      type: 'zone',
      adminType: 'ZONE',
      parentId: null,
      population: totalZonePopulation,
      householdCount: totalZoneHouseholds
    });

    const woredas = await Location.create(
      NORTH_SHEWA_WOREDAS.map(w => ({
        name: w.nameEn,
        nameAm: w.nameAm,
        code: w.woredaCode,
        woredaCode: w.woredaCode,
        type: 'woreda',
        adminType: w.type,
        parentId: zone._id,
        population: WOREDA_DEMOGRAPHICS[w.woredaCode]?.population || 80000,
        householdCount: WOREDA_DEMOGRAPHICS[w.woredaCode]?.householdCount || 18000
      }))
    );

    const debreBerhan = woredas.find(w => w.code === 'NSZ-W01') || woredas[0];
    const initialBaso = INITIAL_KEBELES[0];

    const kebeles = await Location.create([
      {
        name: initialBaso.nameEn,
        nameAm: initialBaso.nameAm,
        code: initialBaso.kebeleCode,
        type: 'kebele',
        adminType: 'KEBELE',
        parentId: debreBerhan._id,
        population: 18500,
        householdCount: 4200,
        gots: ['Got 01 (መሀል ሰፈር)', 'Got 02 (አባይ ማዶ)', 'Got 03 (ወይራ ሰፈር)', 'Got 04 (ብርሃን ሰፈር)']
      },
      {
        name: 'Kebele 01 (Tegbared)',
        nameAm: 'ቀበሌ 01 (ተግባረዕድ)',
        code: 'NSZ-W01-K01',
        type: 'kebele',
        adminType: 'KEBELE',
        parentId: debreBerhan._id,
        population: 14200,
        householdCount: 3400,
        gots: ['Got 01 (ተግባረዕድ)', 'Got 02 (ገበያ ማዶ)']
      },
      {
        name: 'Kebele 02',
        nameAm: 'ቀበሌ 02',
        code: 'NSZ-W01-K02',
        type: 'kebele',
        adminType: 'KEBELE',
        parentId: debreBerhan._id,
        population: 12800,
        householdCount: 3100,
        gots: ['Got 01 (መሀል ከተማ)', 'Got 02 (ሰላም ሰፈር)']
      }
    ]);

    const basoKebele = kebeles[0];

    // 2. Canonical 5-Role Accounts (Who Creates Whom hierarchy)
    const defaultPassword = await User.hashPassword('Admin@123456');

    const adminUser = await User.create({
      fullName: 'System Administrator',
      username: 'admin',
      email: 'admin@northshewa.gov.et',
      phone: '0911000001',
      passwordHash: defaultPassword,
      role: 'admin',
      locationId: zone._id,
      language: 'en',
      mustChangePassword: false
    });

    const zoneOfficerUser = await User.create({
      fullName: 'Abebe Tadesse (Zone Officer)',
      username: 'zone_officer',
      email: 'zone.officer@northshewa.gov.et',
      phone: '0911000002',
      passwordHash: defaultPassword,
      role: 'zone_officer',
      locationId: zone._id,
      language: 'en',
      mustChangePassword: false,
      createdBy: adminUser._id
    });

    const zoneDistributerUser = await User.create({
      fullName: 'Tesfaye Mekonnen (Zone Distributer)',
      username: 'zone_distributer',
      email: 'zone.store@northshewa.gov.et',
      phone: '0911000003',
      passwordHash: defaultPassword,
      role: 'distributer',
      locationId: zone._id,
      language: 'en',
      mustChangePassword: false,
      createdBy: zoneOfficerUser._id
    });

    const woredaOfficerUser = await User.create({
      fullName: 'Almaz Belay (Woreda Officer)',
      username: 'woreda_officer',
      email: 'woreda.officer@northshewa.gov.et',
      phone: '0911000004',
      passwordHash: defaultPassword,
      role: 'woreda_officer',
      locationId: debreBerhan._id,
      language: 'en',
      mustChangePassword: false,
      createdBy: zoneOfficerUser._id
    });

    const woredaDistributerUser = await User.create({
      fullName: 'Berhanu Bekele (Woreda Distributer)',
      username: 'woreda_distributer',
      email: 'woreda.store@northshewa.gov.et',
      phone: '0911000005',
      passwordHash: defaultPassword,
      role: 'distributer',
      locationId: debreBerhan._id,
      language: 'en',
      mustChangePassword: false,
      createdBy: woredaOfficerUser._id
    });

    const kebeleOfficerUser = await User.create({
      fullName: 'Kebede Bekele (Baso Kebele Officer)',
      username: 'kebele_officer',
      email: 'baso.officer@northshewa.gov.et',
      phone: '0911000006',
      passwordHash: defaultPassword,
      role: 'kebele_officer',
      locationId: basoKebele._id,
      language: 'en',
      mustChangePassword: false,
      createdBy: woredaOfficerUser._id
    });

    const kebeleDistributerUser = await User.create({
      fullName: 'Getachew Alemu (Baso Kebele Distributer)',
      username: 'kebele_distributer',
      email: 'baso.distributer@northshewa.gov.et',
      phone: '0911000007',
      passwordHash: defaultPassword,
      role: 'distributer',
      locationId: basoKebele._id,
      language: 'en',
      mustChangePassword: false,
      createdBy: kebeleOfficerUser._id
    });

    // 3. Goods & Monthly Quota Rules (matches Defense Plan example: Sugar 3 kg/person, max 10 kg)
    const [sugar, oil, wheat, teff] = await Goods.create([
      {
        name: 'Sugar',
        nameAm: 'ስኳር',
        category: 'Subsidized Essential',
        unit: 'kg',
        priceCeiling: 75,
        defaultQuotaPerPerson: 3,
        defaultMaxPerHousehold: 10,
        status: 'active'
      },
      {
        name: 'Edible Cooking Oil',
        nameAm: 'የምግብ ዘይት',
        category: 'Subsidized Essential',
        unit: 'liter',
        priceCeiling: 130,
        defaultQuotaPerPerson: 2,
        defaultMaxPerHousehold: 10,
        status: 'active'
      },
      {
        name: 'Wheat Flour',
        nameAm: 'የስንዴ ዱቄት',
        category: 'Subsidized Essential',
        unit: 'kg',
        priceCeiling: 65,
        defaultQuotaPerPerson: 10,
        defaultMaxPerHousehold: 50,
        status: 'active'
      },
      {
        name: 'Teff',
        nameAm: 'ጤፍ',
        category: 'Subsidized Essential',
        unit: 'kg',
        priceCeiling: 95,
        defaultQuotaPerPerson: 15,
        defaultMaxPerHousehold: 60,
        status: 'active'
      }
    ]);

    await QuotaRule.create([
      { goodsId: sugar._id, quantityPerPerson: 3, maxPerHousehold: 10, periodType: 'monthly', active: true },
      { goodsId: oil._id, quantityPerPerson: 2, maxPerHousehold: 10, periodType: 'monthly', active: true },
      { goodsId: wheat._id, quantityPerPerson: 10, maxPerHousehold: 50, periodType: 'monthly', active: true },
      { goodsId: teff._id, quantityPerPerson: 15, maxPerHousehold: 60, periodType: 'monthly', active: true }
    ]);

    // 4. FEFO Batch Inventory (Supplier -> Zone -> Woreda -> Kebele)
    const now = new Date();
    const addDays = d => new Date(Date.now() + d * 24 * 60 * 60 * 1000);

    await Inventory.create([
      // Zone Store (2 batches per commodity for FEFO demonstration + 1 expiring within 20 days)
      { locationId: zone._id, goodsId: sugar._id, batchNumber: 'SUG-ZONE-01', quantity: 5000, receivedDate: now, expiryDate: addDays(20), status: 'available' },
      { locationId: zone._id, goodsId: sugar._id, batchNumber: 'SUG-ZONE-02', quantity: 15000, receivedDate: now, expiryDate: addDays(180), status: 'available' },
      { locationId: zone._id, goodsId: oil._id, batchNumber: 'OIL-ZONE-01', quantity: 12000, receivedDate: now, expiryDate: addDays(120), status: 'available' },
      { locationId: zone._id, goodsId: wheat._id, batchNumber: 'WHT-ZONE-01', quantity: 25000, receivedDate: now, expiryDate: addDays(150), status: 'available' },

      // Debre Berhan Woreda Store
      { locationId: debreBerhan._id, goodsId: sugar._id, batchNumber: 'SUG-WOR-01', quantity: 2500, receivedDate: now, expiryDate: addDays(90), status: 'available' },
      { locationId: debreBerhan._id, goodsId: oil._id, batchNumber: 'OIL-WOR-01', quantity: 3000, receivedDate: now, expiryDate: addDays(100), status: 'available' },

      // Baso Kebele Store
      { locationId: basoKebele._id, goodsId: sugar._id, batchNumber: 'SUG-KEB-01', quantity: 400, receivedDate: now, expiryDate: addDays(45), status: 'available' },
      { locationId: basoKebele._id, goodsId: sugar._id, batchNumber: 'SUG-KEB-02', quantity: 800, receivedDate: now, expiryDate: addDays(140), status: 'available' },
      { locationId: basoKebele._id, goodsId: oil._id, batchNumber: 'OIL-KEB-01', quantity: 900, receivedDate: now, expiryDate: addDays(110), status: 'available' },
      { locationId: basoKebele._id, goodsId: wheat._id, batchNumber: 'WHT-KEB-01', quantity: 2000, receivedDate: now, expiryDate: addDays(130), status: 'available' }
    ]);

    await StockMovement.create([
      {
        type: 'receipt',
        locationId: zone._id,
        goodsId: sugar._id,
        batchNumber: 'SUG-ZONE-01',
        expiryDate: addDays(20),
        quantityChange: 5000,
        balanceAfter: 5000,
        refType: 'supplier_receipt',
        reason: 'Initial supplier delivery to Zone',
        createdBy: zoneDistributerUser._id
      },
      {
        type: 'receipt',
        locationId: zone._id,
        goodsId: sugar._id,
        batchNumber: 'SUG-ZONE-02',
        expiryDate: addDays(180),
        quantityChange: 15000,
        balanceAfter: 20000,
        refType: 'supplier_receipt',
        reason: 'Second supplier delivery to Zone',
        createdBy: zoneDistributerUser._id
      },
      {
        type: 'transfer_in',
        locationId: basoKebele._id,
        goodsId: sugar._id,
        batchNumber: 'SUG-KEB-01',
        expiryDate: addDays(45),
        quantityChange: 400,
        balanceAfter: 400,
        refType: 'supply_order',
        reason: 'Confirmed receipt from Debre Berhan Woreda store',
        createdBy: kebeleDistributerUser._id
      }
    ]);

    await StockLevel.create([
      { locationId: zone._id, goodsId: sugar._id, minLevel: 2000 },
      { locationId: debreBerhan._id, goodsId: sugar._id, minLevel: 500 },
      { locationId: basoKebele._id, goodsId: sugar._id, minLevel: 200 },
      { locationId: basoKebele._id, goodsId: oil._id, minLevel: 150 }
    ]);

    // 5. Sample SupplyOrder History
    const sampleDispatchDate = addDays(-4);
    const sampleTnYYYY = String(sampleDispatchDate.getFullYear());
    const sampleTnMM = String(sampleDispatchDate.getMonth() + 1).padStart(2, '0');
    const sampleTransferNote = `TN-NSZ-W01-${sampleTnYYYY}-${sampleTnMM}-0001`;

    await SupplyOrder.create([
      {
        orderNo: 'ORD-2026-0001',
        fromLocationId: basoKebele._id,
        toLocationId: debreBerhan._id,
        items: [
          {
            goodsId: sugar._id,
            quantityRequested: 500,
            quantityApproved: 500,
            quantitySent: 500,
            quantityReceived: 400,
            shortageQuantity: 100,
            dispatchedBatches: [{ batchNumber: 'SUG-KEB-01', expiryDate: addDays(45), quantitySent: 500 }]
          }
        ],
        status: 'received_with_shortage',
        requestedBy: kebeleOfficerUser._id,
        decidedBy: woredaOfficerUser._id,
        decisionNote: 'Approved in full for Baso Kebele monthly supply',
        decidedAt: addDays(-5),
        dispatchedBy: woredaDistributerUser._id,
        dispatchedAt: sampleDispatchDate,
        transfer_note_number: sampleTransferNote,
        receivedBy: kebeleDistributerUser._id,
        receivedAt: addDays(-3),
        receipt_remark: '2 bags (100 kg) damaged/missing in transit',
        shortage_status: 'none',
        shortage_reason: null,
        shortageNote: '2 bags (100 kg) damaged/missing in transit'
      },
      {
        orderNo: 'ORD-2026-0002',
        fromLocationId: debreBerhan._id,
        toLocationId: zone._id,
        items: [
          {
            goodsId: oil._id,
            quantityRequested: 2000,
            quantityApproved: 0,
            quantitySent: 0,
            quantityReceived: 0,
            shortageQuantity: 0
          }
        ],
        status: 'pending',
        requestedBy: woredaOfficerUser._id
      }
    ]);

    await Counter.create({ key: `ORD-${now.getFullYear()}`, seq: 2 });
    await Counter.create({ key: `TN-NSZ-W01-${sampleTnYYYY}-${sampleTnMM}`, seq: 1 });
    await Counter.create({ key: 'RATION-NSZ-W01-K04', seq: 128 });

    // 6. Households (BR-11: verified by Woreda Officer, registered & returned samples)
    await Beneficiary.create([
      {
        rationCardId: 'NSZ-W01-K04-000125',
        faydaId: '1234567890123456',
        idNumber: '1234567890123456',
        idType: 'fayda',
        headName: 'Abebe Kebede Tessema',
        gender: 'male',
        maritalStatus: 'Married',
        phone: '0911223344',
        got: 'Got 01 (መሀል ሰፈር)',
        houseNumber: 'H-104',
        address: 'Baso Kebele, Got 01',
        kebeleId: basoKebele._id,
        woredaId: debreBerhan._id,
        familySize: 5,
        familyMembers: [
          { name: 'Tirhas Mengesha', relationship: 'Spouse', faydaOrBirthId: '1234567890123457', age: 34, gender: 'female', status: 'active' },
          { name: 'Yohannes Abebe', relationship: 'Child', faydaOrBirthId: 'BC-DB-2018-091', age: 19, gender: 'male', status: 'active' },
          { name: 'Selam Abebe', relationship: 'Child', idExempt: true, idExemptReason: 'UNDERAGE_NO_ID', age: 8, gender: 'female', status: 'active' },
          { name: 'Dawit Abebe', relationship: 'Child', idExempt: true, idExemptReason: 'UNDERAGE_NO_ID', age: 4, gender: 'male', status: 'active' }
        ],
        status: 'verified',
        registeredBy: kebeleOfficerUser._id,
        verifiedBy: woredaOfficerUser._id,
        verifiedAt: now
      },
      {
        rationCardId: 'NSZ-W01-K04-000126',
        faydaId: '1234567890123460',
        idNumber: '1234567890123460',
        idType: 'fayda',
        headName: 'Aster Tadesse Wolde',
        gender: 'female',
        maritalStatus: 'Widowed',
        phone: '0922334455',
        got: 'Got 02 (አባይ ማዶ)',
        houseNumber: 'H-215',
        address: 'Baso Kebele, Got 02',
        kebeleId: basoKebele._id,
        woredaId: debreBerhan._id,
        familySize: 3,
        familyMembers: [
          { name: 'Dawit Girma', relationship: 'Child', faydaOrBirthId: '1234567890123461', age: 21, gender: 'male', status: 'active' },
          { name: 'Bethlehem Girma', relationship: 'Child', idExempt: true, idExemptReason: 'UNDERAGE_NO_ID', age: 12, gender: 'female', status: 'active' }
        ],
        status: 'verified',
        registeredBy: kebeleOfficerUser._id,
        verifiedBy: woredaOfficerUser._id,
        verifiedAt: now
      },
      {
        rationCardId: 'NSZ-W01-K04-000127',
        faydaId: '1234567890123470',
        idNumber: '1234567890123470',
        idType: 'fayda',
        headName: 'Dereje Haile Mariam',
        gender: 'male',
        maritalStatus: 'Single',
        phone: '0933445566',
        got: 'Got 01 (መሀል ሰፈር)',
        houseNumber: 'H-034',
        address: 'Baso Kebele, Got 01',
        kebeleId: basoKebele._id,
        woredaId: debreBerhan._id,
        familySize: 1,
        familyMembers: [],
        status: 'registered',
        registeredBy: kebeleOfficerUser._id
      },
      {
        rationCardId: 'NSZ-W01-K04-000128',
        faydaId: '1234567890123480',
        idNumber: '1234567890123480',
        idType: 'fayda',
        headName: 'Genet Worku Negash',
        gender: 'female',
        maritalStatus: 'Divorced',
        phone: '0944556677',
        got: 'Got 03 (ወይራ ሰፈር)',
        houseNumber: 'H-412',
        address: 'Baso Kebele, Got 03',
        kebeleId: basoKebele._id,
        woredaId: debreBerhan._id,
        familySize: 2,
        familyMembers: [
          { name: 'Kalkidan Berhanu', relationship: 'Child', idExempt: true, idExemptReason: 'UNDERAGE_NO_ID', age: 7, gender: 'female', status: 'active' }
        ],
        status: 'returned',
        returnReason: 'House number does not match Kebele registry; please verify and resubmit.',
        returnedBy: woredaOfficerUser._id,
        returnedAt: now,
        registeredBy: kebeleOfficerUser._id
      }
    ]);

    // 7. System Settings (BR-18, BR-19, BR-20, BR-21)
    await Setting.create([
      { key: 'expiryWarningDays', value: 30, description: 'Days before batch expiry to alert' },
      { key: 'transferOverdueDays', value: 3, description: 'Days in transit before transfer is overdue' },
      { key: 'stockCountVariancePct', value: 5, description: 'Physical stock count variance % threshold to notify Officer' },
      { key: 'proxyHouseholdWarningLimit', value: 3, description: 'Distinct households per month before proxy collector warning' },
      { key: 'reversalWindowDays', value: 7, description: 'Maximum days after distribution to request reversal' },
      { key: 'calendar', value: 'ethiopian', description: 'Active monthly quota calendar system' }
    ]);

    console.log('--- Seeding Completed Successfully ---');
    console.log('Accounts (Password for all: Admin@123456):');
    console.log('  admin              (Admin)');
    console.log('  zone_officer       (Zone Officer)');
    console.log('  zone_distributer   (Zone Distributer)');
    console.log('  woreda_officer     (Woreda Officer - Debre Berhan)');
    console.log('  woreda_distributer (Woreda Distributer - Debre Berhan)');
    console.log('  kebele_officer     (Kebele Officer - Baso Kebele)');
    console.log('  kebele_distributer (Kebele Distributer - Baso Kebele)');
  } catch (error) {
    console.error('Seeding failed:', error);
    process.exitCode = 1;
  } finally {
    if (shouldDisconnect) {
      await disconnectDB();
    }
  }
};

if (require.main === module) {
  seedData();
}

module.exports = seedData;
