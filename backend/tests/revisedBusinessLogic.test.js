const { getEthiopianPeriodKey, toEthiopianDate } = require('../src/utils/ethiopianDate');
const { requireRoles, normalizeRole } = require('../src/middleware/auth');
const User = require('../src/models/User');
const Location = require('../src/models/Location');
const { createUser, updateUserStatus } = require('../src/controllers/userController');
const inventoryService = require('../src/services/inventoryService');
const Inventory = require('../src/models/Inventory');
const StockCount = require('../src/models/StockCount');
const Setting = require('../src/models/Setting');
const Goods = require('../src/models/Goods');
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

    test('blocks deactivating the last active Officer in an office', async () => {
      jest.spyOn(Location, 'findById').mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'wor1', type: 'woreda' })
      });
      jest.spyOn(Location, 'find').mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: 'keb1' }])
      });
      jest.spyOn(User, 'findById').mockResolvedValue({
        _id: 'ko1',
        username: 'kebele_officer',
        role: 'kebele_officer',
        locationId: 'keb1',
        status: 'active'
      });
      jest.spyOn(User, 'countDocuments').mockResolvedValue(0);

      const res = createMockRes();
      await updateUserStatus(
        {
          params: { id: 'ko1' },
          user: { _id: 'wo1', role: 'woreda_officer', locationId: 'wor1' },
          body: { status: 'inactive' }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/last active Officer/i)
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
});
