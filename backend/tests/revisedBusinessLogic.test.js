const { getEthiopianPeriodKey, getEthiopianMonthStart, toEthiopianDate } = require('../src/utils/ethiopianDate');
const { requireRoles, normalizeRole } = require('../src/middleware/auth');
const User = require('../src/models/User');
const Location = require('../src/models/Location');
const { createUser, updateUserStatus } = require('../src/controllers/userController');
const inventoryService = require('../src/services/inventoryService');
const Inventory = require('../src/models/Inventory');
const StockCount = require('../src/models/StockCount');
const Setting = require('../src/models/Setting');
const Goods = require('../src/models/Goods');
const modelsIndex = require('../src/models');
const { upsertSetting } = require('../src/controllers/settingController');
const { upsertSettingSchema } = require('../src/validators/settingValidators');
const {
  getInventoryReport,
  getDistributionReport,
  getBeneficiariesReport,
  getStockMovementsReport,
  getAllocationsReport,
  getReconciliationReport
} = require('../src/controllers/reportController');
const {
  getExpiringBatches,
  getStockMovements,
  getStockLevels
} = require('../src/controllers/inventoryController');
const {
  inventoryReportSchema,
  beneficiariesReportSchema,
  allocationsReportSchema,
  reconciliationReportSchema
} = require('../src/validators/reportValidators');
const { decideAdjustmentRequestSchema } = require('../src/validators/inventoryValidators');
const { validate } = require('../src/middleware/validate');
const { notifyUsers } = require('../src/utils/notify');

jest.mock('../src/middleware/audit', () => ({
  logAudit: jest.fn().mockResolvedValue({})
}));
jest.mock('../src/utils/notify', () => ({
  notifyUsers: jest.fn().mockResolvedValue(1)
}));

const createMockRes = () => {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  return { status, json };
};

describe('Revised Business Logic & Defense Additions (Unit Tests)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Ethiopian Calendar Monthly Quota Period', () => {
    test('formats Ethiopian period key YYYY-MM and folds Pagume (month 13) into Nehase (month 12)', () => {
      // Sept 11, 2026 Gregorian is Meskerem 1, 2019 EC
      const meskerem1 = new Date(Date.UTC(2026, 8, 11));
      const etMeskerem = toEthiopianDate(meskerem1);
      expect(etMeskerem.year).toBe(2019);
      expect(etMeskerem.month).toBe(1);
      expect(getEthiopianPeriodKey(meskerem1)).toBe('2019-01');

      // Sept 8, 2026 Gregorian is Pagumen 3, 2018 EC -> folded into 2018-12
      const pagumeDay = new Date(Date.UTC(2026, 8, 8));
      const etPagume = toEthiopianDate(pagumeDay);
      expect(etPagume.month).toBe(13);
      expect(getEthiopianPeriodKey(pagumeDay)).toBe('2018-12');
    });
  });

  describe('Strict Role Normalization & Admin Separation of Duties', () => {
    test('normalizeRole resolves canonical 5 roles and legacy aliases cleanly', () => {
      expect(normalizeRole('SYSTEM_ADMIN')).toBe('admin');
      expect(normalizeRole('ZONE_EXPERT')).toBe('zone_officer');
      expect(normalizeRole('WOREDA_OFFICER')).toBe('woreda_officer');
      expect(normalizeRole('KEBELE_OFFICER')).toBe('kebele_officer');
      expect(normalizeRole('STOREKEEPER')).toBe('distributer');
      expect(normalizeRole('store_manager')).toBe('distributer');
      expect(normalizeRole('distributer')).toBe('distributer');
    });

    test('requireRoles strictly blocks Admin from operational endpoints', () => {
      const mw = requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer');
      const req = { user: { _id: 'a1', role: 'admin' } };
      const res = createMockRes();
      const next = jest.fn();

      mw(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    });
  });

  describe('Who Creates Whom & Last Active Officer Guard (Section 3)', () => {
    test('Admin cannot create a Woreda Officer, Kebele Officer, or Distributer', async () => {
      const res = createMockRes();
      await createUser(
        {
          user: { _id: 'adm1', role: 'admin', username: 'admin' },
          body: {
            fullName: 'Test Woreda Officer',
            username: 'wo_test',
            password: 'Strong#Pass2026',
            role: 'woreda_officer',
            locationId: '65e000000000000000000001'
          }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/Admin can only create the first Zone Officer/i)
        })
      );
    });

    test('allows Woreda Officer to deactivate a subordinate Kebele Officer in their Woreda', async () => {
      jest.spyOn(Location, 'findById').mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'wor1', type: 'woreda' })
      });
      jest.spyOn(Location, 'find').mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: 'keb1' }])
      });
      const mockSave = jest.fn().mockResolvedValue(true);
      const targetUser = {
        _id: 'ko1',
        username: 'kebele_officer',
        role: 'kebele_officer',
        locationId: 'keb1',
        status: 'active',
        save: mockSave,
        toObject: () => ({
          _id: 'ko1',
          username: 'kebele_officer',
          role: 'kebele_officer',
          locationId: 'keb1',
          status: 'inactive'
        })
      };
      jest.spyOn(User, 'findById').mockResolvedValue(targetUser);

      const res = createMockRes();
      await updateUserStatus(
        {
          params: { id: 'ko1' },
          user: { _id: 'wo1', role: 'woreda_officer', locationId: 'wor1' },
          body: { status: 'inactive' }
        },
        res
      );

      expect(mockSave).toHaveBeenCalled();
      expect(targetUser.status).toBe('inactive');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          message: expect.stringMatching(/updated successfully/i)
        })
      );
    });
  });

  describe('BR-19 Physical Stock Count & Variance Notification', () => {
    test('records immutable StockCount and notifies office Officer when variance > 5%', async () => {
      jest.spyOn(Inventory, 'findOne').mockResolvedValue({
        _id: 'inv1',
        locationId: 'loc1',
        goodsId: 'g1',
        batchNumber: 'SUG-01',
        quantity: 100
      });
      jest.spyOn(Setting, 'findOne').mockResolvedValue({ key: 'stockCountVariancePct', value: 5 });
      jest.spyOn(Goods, 'findById').mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'g1', name: 'Sugar' })
      });
      jest.spyOn(StockCount, 'create').mockImplementation(async doc => ({
        _id: 'cnt1',
        ...doc
      }));

      const countDoc = await inventoryService.recordStockCount({
        locationId: 'loc1',
        goodsId: 'g1',
        batchNumber: 'SUG-01',
        countedQuantity: 90, // 10% variance > 5%
        notes: 'Physical shelf count',
        userId: 'dist1'
      });

      expect(countDoc.bookQuantity).toBe(100);
      expect(countDoc.countedQuantity).toBe(90);
      expect(countDoc.difference).toBe(-10);
      expect(countDoc.variancePercentage).toBe(10);
      expect(countDoc.isAboveThreshold).toBe(true);
      expect(notifyUsers).toHaveBeenCalledWith(
        expect.objectContaining({
          locationId: 'loc1',
          type: 'stock_count_variance'
        })
      );
    });
  });

  describe('Settings Alignment, Model Registry & Report/Inventory Scoping', () => {
    test('models/index.js excludes legacy GotSchedule model', () => {
      expect(modelsIndex.GotSchedule).toBeUndefined();
      expect(modelsIndex.SupplyOrder).toBeDefined();
      expect(modelsIndex.StockCount).toBeDefined();
      expect(modelsIndex.StockAdjustmentRequest).toBeDefined();
    });

    test('upsertSettingSchema & upsertSetting support adjustmentApprovalPct and reject invalid rejection reasons on decideAdjustmentRequestSchema', async () => {
      jest.spyOn(Setting, 'findOneAndUpdate').mockImplementation(async (filter, update) => ({
        _id: 'set-adj',
        key: filter.key,
        value: update.value,
        description: update.description
      }));

      const mw = validate(upsertSettingSchema);
      const req = { params: { key: 'adjustmentApprovalPct' }, query: {}, body: { value: 10 } };
      const mwRes = createMockRes();
      const next = jest.fn();
      mw(req, mwRes, next);
      expect(next).toHaveBeenCalledTimes(1);

      const res = createMockRes();
      await upsertSetting({ params: { key: 'adjustmentApprovalPct' }, body: { value: 10 }, user: { _id: 'z1' }, ip: '127.0.0.1' }, res);
      expect(res.status).toHaveBeenCalledWith(200);

      expect(
        decideAdjustmentRequestSchema.body.safeParse({ decision: 'reject', decisionReason: 'short' }).success
      ).toBe(false);
      expect(
        decideAdjustmentRequestSchema.body.safeParse({ decision: 'reject', decisionReason: 'Needs physical recount verification' }).success
      ).toBe(true);

      // getEthiopianMonthStart returns a valid Date <= input date
      const sampleDate = new Date(Date.UTC(2026, 8, 15));
      const start = getEthiopianMonthStart(sampleDate);
      expect(start instanceof Date).toBe(true);
      expect(start.getTime()).toBeLessThanOrEqual(sampleDate.getTime());
    });

    test('upsertSettingSchema & upsertSetting support all 6 seeded settings and reject invalid values', async () => {
      const saveSpy = jest.spyOn(Setting, 'findOneAndUpdate').mockImplementation(async (filter, update) => ({
        _id: 'set1',
        key: filter.key,
        value: update.value,
        description: update.description
      }));

      for (const [key, value] of [
        ['expiryWarningDays', 30],
        ['transferOverdueDays', 3],
        ['stockCountVariancePct', 5],
        ['proxyHouseholdWarningLimit', 3],
        ['reversalWindowDays', 7],
        ['calendar', 'ethiopian']
      ]) {
        const mw = validate(upsertSettingSchema);
        const req = { params: { key }, query: {}, body: { value } };
        const mwRes = createMockRes();
        const next = jest.fn();
        mw(req, mwRes, next);
        expect(next).toHaveBeenCalledTimes(1);

        const res = createMockRes();
        await upsertSetting({ params: { key }, body: { value }, user: { _id: 'z1' }, ip: '127.0.0.1' }, res);
        expect(res.status).toHaveBeenCalledWith(200);
      }

      expect(saveSpy).toHaveBeenCalledTimes(6);

      // Invalid integer / enum / range
      const badProxyRes = createMockRes();
      await upsertSetting(
        { params: { key: 'proxyHouseholdWarningLimit' }, body: { value: 2.5 }, user: { _id: 'z1' } },
        badProxyRes
      );
      expect(badProxyRes.status).toHaveBeenCalledWith(400);

      const badCalRes = createMockRes();
      await upsertSetting(
        { params: { key: 'calendar' }, body: { value: 'gregorian' }, user: { _id: 'z1' } },
        badCalRes
      );
      expect(badCalRes.status).toHaveBeenCalledWith(400);

      const badPctRes = createMockRes();
      await upsertSetting(
        { params: { key: 'stockCountVariancePct' }, body: { value: 150 }, user: { _id: 'z1' } },
        badPctRes
      );
      expect(badPctRes.status).toHaveBeenCalledWith(400);
    });

    test('report & inventory read endpoints reject out-of-scope explicit location/kebele/woreda IDs with 403', async () => {
      jest.spyOn(Location, 'findById').mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'keb-own', type: 'kebele' })
      });

      const kebeleUser = { _id: 'ko1', role: 'kebele_officer', locationId: 'keb-own' };
      const foreignId = '65e000000000000000000099';

      for (const [fn, query] of [
        [getInventoryReport, { locationId: foreignId }],
        [getDistributionReport, { kebeleId: foreignId }],
        [getBeneficiariesReport, { kebeleId: foreignId }],
        [getBeneficiariesReport, { woredaId: foreignId }],
        [getStockMovementsReport, { locationId: foreignId }],
        [getAllocationsReport, { locationId: foreignId }],
        [getReconciliationReport, { locationId: foreignId }],
        [getExpiringBatches, { locationId: foreignId }],
        [getStockMovements, { locationId: foreignId }],
        [getStockLevels, { locationId: foreignId }]
      ]) {
        const res = createMockRes();
        await fn({ user: kebeleUser, query }, res);
        expect(res.status).toHaveBeenCalledWith(403);
      }
    });

    test('reportValidators reject malformed ObjectId and invalid status query parameters', () => {
      expect(
        inventoryReportSchema.query.safeParse({ locationId: 'not-an-object-id' }).success
      ).toBe(false);
      expect(
        beneficiariesReportSchema.query.safeParse({ status: 'unknown_status' }).success
      ).toBe(false);
      expect(
        beneficiariesReportSchema.query.safeParse({ status: 'verified' }).success
      ).toBe(true);
      expect(
        allocationsReportSchema.query.safeParse({ level: 'invalid_level' }).success
      ).toBe(false);
      expect(
        reconciliationReportSchema.query.safeParse({ status: 'dispatched' }).success
      ).toBe(true);
    });

    test('allocateFairShare gives 100% when stock covers demand and balances proportionally when constrained', () => {
      const { allocateFairShare } = require('../src/services/supplyOrderService');

      const full = allocateFairShare(100, [
        { key: 'Got 01', demand: 60 },
        { key: 'Got 02', demand: 30 }
      ]);
      expect(full).toEqual({ 'Got 01': 60, 'Got 02': 30 });

      const tight = allocateFairShare(60, [
        { key: 'Got 01', demand: 60 },
        { key: 'Got 02', demand: 30 }
      ]);
      expect(tight['Got 01']).toBe(40);
      expect(tight['Got 02']).toBe(20);
      expect(tight['Got 01'] + tight['Got 02']).toBe(60);
    });

    test('computeAllowedQuota enforces Zone family-size floor and cap (1-2->2, 3->3, 4->4, 5+->5)', () => {
      const { computeAllowedQuota } = require('../src/utils/quotaHelper');
      const sugarRule = { quantityPerPerson: 1, minPerHousehold: 2, maxPerHousehold: 5 };

      expect(computeAllowedQuota(sugarRule, 1)).toBe(2);
      expect(computeAllowedQuota(sugarRule, 2)).toBe(2);
      expect(computeAllowedQuota(sugarRule, 3)).toBe(3);
      expect(computeAllowedQuota(sugarRule, 4)).toBe(4);
      expect(computeAllowedQuota(sugarRule, 5)).toBe(5);
      expect(computeAllowedQuota(sugarRule, 8)).toBe(5);
    });
  });
});
