const mongoose = require('mongoose');
const { validate } = require('../src/middleware/validate');
const {
  escapeRegex,
  objectIdSchema,
  ethiopianPhoneSchema,
  householdPhoneSchema,
  fayda16DigitSchema,
  beneficiaryIdNumberSchema,
  personNameSchema,
  positiveNumberSchema,
  nonNegativeNumberSchema
} = require('../src/validators/common');
const { registerBeneficiarySchema, bulkImportSchema } = require('../src/validators/beneficiaryValidators');
const { receiveStockSchema, adjustStockSchema } = require('../src/validators/inventoryValidators');
const {
  posHandoverSchema,
  updatePriceCeilingSchema,
  allocateWoredasSchema
} = require('../src/validators/enterpriseValidators');
const { createStockRequestSchema, dispatchTransferSchema } = require('../src/validators/requestTransferValidators');
const { upsertSettingSchema } = require('../src/validators/settingValidators');
const { receiveSupplierStock } = require('../src/controllers/inventoryController');
const { executePosHandover } = require('../src/controllers/enterpriseDistributionController');
const { changePassword } = require('../src/controllers/authController');
const {
  registerBeneficiary,
  approveHouseholdTransfer
} = require('../src/controllers/beneficiaryController');
const User = require('../src/models/User');
const Location = require('../src/models/Location');
const Counter = require('../src/models/Counter');
const Beneficiary = require('../src/models/Beneficiary');
const CooperativeStore = require('../src/models/CooperativeStore');
const DistributionCycle = require('../src/models/DistributionCycle');
const DistributionTransaction = require('../src/models/DistributionTransaction');
const Goods = require('../src/models/Goods');

jest.mock('../src/middleware/audit', () => ({
  logAudit: jest.fn().mockResolvedValue({})
}));

const createMockRes = () => {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  return { status, json };
};

const VALID_ID_1 = '65e000000000000000000001';
const VALID_ID_2 = '65e000000000000000000002';
const VALID_ID_3 = '65e000000000000000000003';

describe('Centralized Zod Validation Middleware & Business Rules', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('common.js primitives', () => {
    test('objectIdSchema accepts valid 24-hex ObjectIds and rejects malformed IDs', () => {
      expect(objectIdSchema('ID').safeParse(VALID_ID_1).success).toBe(true);
      expect(objectIdSchema('ID').safeParse('not-an-id').success).toBe(false);
      expect(objectIdSchema('ID').safeParse('').success).toBe(false);
    });

    test('ethiopianPhoneSchema normalizes and validates Ethiopian mobile formats', () => {
      const res1 = ethiopianPhoneSchema().safeParse('0911-22-33-44');
      expect(res1.success).toBe(true);
      expect(res1.data).toBe('0911223344');

      expect(ethiopianPhoneSchema().safeParse('+251911223344').success).toBe(true);
      expect(ethiopianPhoneSchema().safeParse('0711223344').success).toBe(true);
      expect(ethiopianPhoneSchema().safeParse('12345').success).toBe(false);
      expect(ethiopianPhoneSchema().safeParse('0811223344').success).toBe(false);
    });

    test('householdPhoneSchema enforces exact 10-digit numeric phone only', () => {
      expect(householdPhoneSchema().safeParse('0911223344').success).toBe(true);
      expect(householdPhoneSchema().safeParse('0711223344').success).toBe(true);
      expect(householdPhoneSchema().safeParse('+251911223344').success).toBe(false);
      expect(householdPhoneSchema().safeParse('0911-22-33-44').success).toBe(false);
      expect(householdPhoneSchema().safeParse('091122334').success).toBe(false);
      expect(householdPhoneSchema().safeParse('091122334a').success).toBe(false);
    });

    test('fayda16DigitSchema enforces exact 16-digit numeric National ID only', () => {
      expect(fayda16DigitSchema().safeParse('1234567890123456').success).toBe(true);
      expect(fayda16DigitSchema().safeParse('123456789012').success).toBe(false);
      expect(fayda16DigitSchema().safeParse('123456789012345a').success).toBe(false);
      expect(fayda16DigitSchema().safeParse('1234-5678-9012-3456').success).toBe(false);
    });

    test('beneficiaryIdNumberSchema enforces 16 digits when numeric and valid alphanumeric IDs', () => {
      expect(beneficiaryIdNumberSchema().safeParse('1234567890123456').success).toBe(true);
      const shortNum = beneficiaryIdNumberSchema().safeParse('12345');
      expect(shortNum.success).toBe(false);
      expect(shortNum.error.issues[0].message).toContain('16 numeric digits');

      expect(beneficiaryIdNumberSchema().safeParse('KEB-01/2026').success).toBe(true);
      expect(beneficiaryIdNumberSchema().safeParse('??').success).toBe(false);
    });

    test('positiveNumberSchema and nonNegativeNumberSchema reject empty strings, booleans, NaN, and negatives', () => {
      expect(positiveNumberSchema('Qty').safeParse(5).success).toBe(true);
      expect(positiveNumberSchema('Qty').safeParse('12.5').success).toBe(true);
      expect(positiveNumberSchema('Qty').safeParse(0).success).toBe(false);
      expect(positiveNumberSchema('Qty').safeParse(-3).success).toBe(false);
      expect(positiveNumberSchema('Qty').safeParse('').success).toBe(false);
      expect(positiveNumberSchema('Qty').safeParse(true).success).toBe(false);
      expect(positiveNumberSchema('Qty').safeParse('abc').success).toBe(false);

      expect(nonNegativeNumberSchema('Price').safeParse(0).success).toBe(true);
      expect(nonNegativeNumberSchema('Price').safeParse('').success).toBe(false);
      expect(nonNegativeNumberSchema('Price').safeParse(-1).success).toBe(false);
    });

    test('escapeRegex neutralizes regex metacharacters', () => {
      expect(escapeRegex('Abebe (Kebede) [01]+')).toBe('Abebe \\(Kebede\\) \\[01\\]\\+');
    });

    test('personNameSchema accepts English and Amharic names and rejects digits/symbols only', () => {
      expect(personNameSchema().safeParse('Abebe Kebede').success).toBe(true);
      expect(personNameSchema().safeParse('አበበ ከበደ').success).toBe(true);
      expect(personNameSchema().safeParse('12345').success).toBe(false);
      expect(personNameSchema().safeParse('---').success).toBe(false);
    });
  });

  describe('validate() Express middleware', () => {
    test('returns 400 with structured field errors on invalid params/body', () => {
      const mw = validate(updatePriceCeilingSchema);
      const req = {
        params: { goodsId: 'bad-id' },
        query: {},
        body: { priceCeiling: -50 }
      };
      const res = createMockRes();
      const next = jest.fn();

      mw(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          errors: expect.arrayContaining([
            expect.objectContaining({ field: 'goodsId' })
          ])
        })
      );
    });

    test('strips unexpected fields and calls next() on valid input', () => {
      const mw = validate(upsertSettingSchema);
      const req = {
        params: { key: 'expiryWarningDays' },
        query: {},
        body: { value: 30, unexpectedAdminOverride: true }
      };
      const res = createMockRes();
      const next = jest.fn();

      mw(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(req.body).toEqual({ value: 30 });
      expect(req.body.unexpectedAdminOverride).toBeUndefined();
    });
  });

  describe('Domain Zod schemas', () => {
    test('registerBeneficiarySchema validates 10-digit phone, 16-digit National ID, multiple members & underage exemptions', () => {
      const valid = registerBeneficiarySchema.body.safeParse({
        headName: 'Abebe Kebede',
        gender: 'male',
        faydaId: '1234567890123456',
        phone: '0911223344',
        kebeleId: VALID_ID_1,
        familyMembers: [
          {
            name: 'Tirhas Mengesha',
            relationship: 'Spouse',
            faydaOrBirthId: '1234567890123457',
            age: 30,
            gender: 'female'
          },
          {
            name: 'Selam Abebe',
            relationship: 'Child',
            idExempt: true,
            idExemptReason: 'UNDERAGE_NO_ID',
            age: 4,
            gender: 'female'
          },
          {
            name: 'Dawit Abebe',
            relationship: 'Child',
            idExempt: true,
            idExemptReason: 'UNDERAGE_NO_ID',
            age: 2,
            gender: 'male'
          }
        ]
      });
      expect(valid.success).toBe(true);
      expect(valid.data.familyMembers.length).toBe(3);
      expect(valid.data.familyMembers[1].faydaOrBirthId).toBeUndefined();

      const badPhone = registerBeneficiarySchema.body.safeParse({
        headName: 'Abebe Kebede',
        gender: 'male',
        faydaId: '1234567890123456',
        phone: '0911-223344',
        kebeleId: VALID_ID_1
      });
      expect(badPhone.success).toBe(false);

      const nonNumericFayda = registerBeneficiarySchema.body.safeParse({
        headName: 'Abebe Kebede',
        gender: 'male',
        faydaId: 'FAYDA-1234567890',
        phone: '0911223344',
        kebeleId: VALID_ID_1
      });
      expect(nonNumericFayda.success).toBe(false);

      const mismatchFamilySize = registerBeneficiarySchema.body.safeParse({
        headName: 'Abebe Kebede',
        gender: 'male',
        faydaId: '1234567890123456',
        phone: '0911223344',
        kebeleId: VALID_ID_1,
        familySize: 5,
        familyMembers: [
          {
            name: 'Tirhas Mengesha',
            relationship: 'Spouse',
            faydaOrBirthId: '1234567890123457',
            age: 30,
            gender: 'female'
          }
        ]
      });
      expect(mismatchFamilySize.success).toBe(false);

      const intraDuplicate = registerBeneficiarySchema.body.safeParse({
        headName: 'Abebe Kebede',
        gender: 'male',
        faydaId: '1234567890123456',
        phone: '0911223344',
        kebeleId: VALID_ID_1,
        familyMembers: [
          {
            name: 'Tirhas Mengesha',
            relationship: 'Spouse',
            faydaOrBirthId: '1234567890123456',
            age: 30,
            gender: 'female'
          }
        ]
      });
      expect(intraDuplicate.success).toBe(false);
    });

    test('bulkImportSchema enforces 1..200 rows and valid kebeleId', () => {
      expect(bulkImportSchema.body.safeParse({ kebeleId: VALID_ID_1, households: [] }).success).toBe(false);
      expect(
        bulkImportSchema.body.safeParse({
          kebeleId: VALID_ID_1,
          households: Array.from({ length: 201 }, () => ({ headName: 'A' }))
        }).success
      ).toBe(false);
    });

    test('receiveStockSchema rejects invalid or past expiryDate', () => {
      const futureIso = new Date(Date.now() + 86400000).toISOString();
      expect(
        receiveStockSchema.body.safeParse({
          locationId: VALID_ID_1,
          goodsId: VALID_ID_2,
          batchNumber: 'BATCH-01',
          quantity: 100,
          expiryDate: futureIso
        }).success
      ).toBe(true);

      expect(
        receiveStockSchema.body.safeParse({
          locationId: VALID_ID_1,
          goodsId: VALID_ID_2,
          batchNumber: 'BATCH-01',
          quantity: 100,
          expiryDate: 'not-a-date'
        }).success
      ).toBe(false);

      expect(
        receiveStockSchema.body.safeParse({
          locationId: VALID_ID_1,
          goodsId: VALID_ID_2,
          batchNumber: 'BATCH-01',
          quantity: 100,
          expiryDate: '2020-01-01'
        }).success
      ).toBe(false);
    });

    test('adjustStockSchema requires non-negative quantity and reason >= 3 chars', () => {
      expect(
        adjustStockSchema.body.safeParse({
          locationId: VALID_ID_1,
          goodsId: VALID_ID_2,
          batchNumber: 'BATCH-01',
          newQuantity: 0,
          reason: 'Physical recount'
        }).success
      ).toBe(true);

      expect(
        adjustStockSchema.body.safeParse({
          locationId: VALID_ID_1,
          goodsId: VALID_ID_2,
          batchNumber: 'BATCH-01',
          newQuantity: -1,
          reason: 'Physical recount'
        }).success
      ).toBe(false);
    });

    test('rejects duplicate commodities in stock requests, transfers, zone allocations, and POS handover', () => {
      expect(
        createStockRequestSchema.body.safeParse({
          fromLocationId: VALID_ID_1,
          items: [
            { goodsId: VALID_ID_2, quantityRequested: 10 },
            { goodsId: VALID_ID_2, quantityRequested: 20 }
          ]
        }).success
      ).toBe(false);

      expect(
        dispatchTransferSchema.body.safeParse({
          fromLocationId: VALID_ID_1,
          toLocationId: VALID_ID_1,
          items: [{ goodsId: VALID_ID_2, quantitySent: 10 }]
        }).success
      ).toBe(false);

      expect(
        allocateWoredasSchema.body.safeParse({
          cycleCode: 'CYC-01',
          month: '2026-11',
          allocations: [
            { goodsId: VALID_ID_2, totalZoneQuantity: 100 },
            { goodsId: VALID_ID_2, totalZoneQuantity: 50 }
          ]
        }).success
      ).toBe(false);

      expect(
        posHandoverSchema.body.safeParse({
          householdId: VALID_ID_1,
          cycleId: VALID_ID_2,
          storeId: VALID_ID_3,
          items: [
            { goodsId: VALID_ID_1, quantity: 2 },
            { goodsId: VALID_ID_1, quantity: 3 }
          ]
        }).success
      ).toBe(false);
    });
  });

  describe('Hardened controller business-rule checks', () => {
    test('receiveSupplierStock rejects invalid date strings even if called directly', async () => {
      const res = createMockRes();
      await receiveSupplierStock(
        {
          user: { _id: VALID_ID_1 },
          body: {
            locationId: VALID_ID_1,
            goodsId: VALID_ID_2,
            batchNumber: 'B-100',
            quantity: 50,
            expiryDate: 'not-a-valid-date'
          }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/valid future date/i)
        })
      );
    });

    test('executePosHandover blocks suspended/unverified households', async () => {
      jest.spyOn(mongoose, 'startSession').mockRejectedValue(new Error('No replica set'));
      jest.spyOn(DistributionTransaction, 'findOne').mockResolvedValue(null);
      jest.spyOn(Beneficiary, 'findById').mockResolvedValue({
        _id: VALID_ID_1,
        status: 'suspended',
        kebeleId: VALID_ID_2,
        familySize: 4
      });

      const res = createMockRes();
      await executePosHandover(
        {
          user: { _id: VALID_ID_1 },
          body: {
            householdId: VALID_ID_1,
            cycleId: VALID_ID_2,
            storeId: VALID_ID_3,
            items: [{ goodsId: VALID_ID_1, quantity: 2, unitPrice: 100 }]
          }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/Only 'verified' households/i)
        })
      );
    });

    test('executePosHandover enforces household quota and price ceiling', async () => {
      jest.spyOn(mongoose, 'startSession').mockRejectedValue(new Error('No replica set'));
      jest.spyOn(DistributionTransaction, 'findOne').mockResolvedValue(null);
      jest.spyOn(Beneficiary, 'findById').mockResolvedValue({
        _id: VALID_ID_1,
        status: 'verified',
        kebeleId: VALID_ID_2,
        familySize: 2
      });
      jest.spyOn(CooperativeStore, 'findById').mockResolvedValue({
        _id: VALID_ID_3,
        kebeleId: VALID_ID_2,
        stocks: [{ goodsId: VALID_ID_1, totalStock: 100 }]
      });
      jest.spyOn(DistributionCycle, 'findById').mockResolvedValue({
        _id: VALID_ID_2,
        cycleCode: 'CYCLE-2026-11',
        status: 'active',
        kebeleAllocations: [
          {
            kebeleId: VALID_ID_2,
            goodsId: VALID_ID_1,
            quotaRule: { quantityPerPerson: 2, maxPerHousehold: 10, unitPrice: 130 }
          }
        ]
      });
      jest.spyOn(Goods, 'findById').mockResolvedValue({
        _id: VALID_ID_1,
        name: 'Edible Cooking Oil',
        unit: 'liter',
        priceCeiling: 130
      });

      // Quota exceeded: familySize 2 * 2 = 4 allowed, requesting 6
      const quotaRes = createMockRes();
      await executePosHandover(
        {
          user: { _id: VALID_ID_1 },
          body: {
            householdId: VALID_ID_1,
            cycleId: VALID_ID_2,
            storeId: VALID_ID_3,
            items: [{ goodsId: VALID_ID_1, quantity: 6, unitPrice: 130 }]
          }
        },
        quotaRes
      );
      expect(quotaRes.status).toHaveBeenCalledWith(400);
      expect(quotaRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringMatching(/QUOTA EXCEEDED/i)
        })
      );

      // Price ceiling violation: requesting within quota (4) but price 200 > ceiling 130
      const priceRes = createMockRes();
      await executePosHandover(
        {
          user: { _id: VALID_ID_1 },
          body: {
            householdId: VALID_ID_1,
            cycleId: VALID_ID_2,
            storeId: VALID_ID_3,
            items: [{ goodsId: VALID_ID_1, quantity: 4, unitPrice: 200 }]
          }
        },
        priceRes
      );
      expect(priceRes.status).toHaveBeenCalledWith(400);
      expect(priceRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringMatching(/PRICE CEILING VIOLATION/i)
        })
      );
    });

    test('changePassword blocks reusing the current password', async () => {
      jest.spyOn(User, 'findById').mockResolvedValue({
        _id: VALID_ID_1,
        username: 'kebele_officer',
        comparePassword: jest.fn().mockResolvedValue(true)
      });

      const res = createMockRes();
      await changePassword(
        {
          user: { _id: VALID_ID_1 },
          body: {
            currentPassword: 'Strong#Pass2026',
            newPassword: 'Strong#Pass2026'
          }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/different from your current password/i)
        })
      );
    });

    test('registerBeneficiary blocks cross-Kebele duplicate headName + phone even with different ID', async () => {
      // 1. No direct ID collision
      const emptyChain = { populate: jest.fn().mockResolvedValue(null) };
      // 2. Zone-wide headName + phone match found in another Kebele/Woreda
      const matchChain = {
        populate: jest.fn().mockResolvedValue({
          _id: VALID_ID_3,
          rationCardId: 'NSZ-W01-K04-000125',
          headName: 'Abebe Kebede',
          kebeleId: { name: 'Baso Kebele' },
          woredaId: { name: 'Debre Berhan' }
        })
      };

      jest
        .spyOn(Beneficiary, 'findOne')
        .mockReturnValueOnce(emptyChain)
        .mockReturnValueOnce(emptyChain)
        .mockReturnValueOnce(matchChain);

      jest.spyOn(Location, 'findById').mockResolvedValue({
        _id: VALID_ID_2,
        type: 'kebele',
        code: 'NSZ-W02-K01',
        name: 'Other Kebele',
        parentId: VALID_ID_1
      });

      const res = createMockRes();
      await registerBeneficiary(
        {
          user: { _id: VALID_ID_1, role: 'SYSTEM_ADMIN' },
          ip: '127.0.0.1',
          body: {
            headName: 'Abebe Kebede',
            gender: 'male',
            idType: 'kebele',
            idNumber: 'KEB-OTHER-999',
            phone: '0911223344',
            kebeleId: VALID_ID_2
          }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/Duplicate household blocked/i)
        })
      );
    });

    test('approveHouseholdTransfer blocks transferring a suspended household', async () => {
      jest.spyOn(Beneficiary, 'findById').mockReturnValue({
        populate: jest.fn().mockResolvedValue({
          _id: VALID_ID_1,
          status: 'suspended',
          kebeleId: VALID_ID_2,
          woredaId: VALID_ID_3,
          transferHistory: [{ status: 'pending', toKebeleId: VALID_ID_3 }]
        })
      });

      const res = createMockRes();
      await approveHouseholdTransfer(
        {
          params: { id: VALID_ID_1 },
          user: { _id: VALID_ID_1, role: 'SYSTEM_ADMIN' }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/suspended household/i)
        })
      );
    });

    test('executePosHandover blocks underage dependent and allows verified adult family representative', async () => {
      jest.spyOn(mongoose, 'startSession').mockRejectedValue(new Error('No replica set'));
      jest.spyOn(DistributionTransaction, 'findOne').mockResolvedValue(null);

      const childId = '65e000000000000000000011';
      const spouseId = '65e000000000000000000012';

      jest.spyOn(Beneficiary, 'findById').mockResolvedValue({
        _id: VALID_ID_1,
        rationCardId: 'NSZ-W01-K04-000125',
        headName: 'Abebe Kebede',
        faydaId: '123456789012',
        status: 'verified',
        kebeleId: VALID_ID_2,
        got: 'Got 01',
        familySize: 3,
        familyMembers: [
          {
            _id: childId,
            name: 'Yohannes Abebe',
            relationship: 'Child',
            faydaOrBirthId: 'BC-DB-2018-091',
            age: 8
          },
          {
            _id: spouseId,
            name: 'Tirhas Mengesha',
            relationship: 'Spouse',
            faydaOrBirthId: '123456789013',
            age: 34
          }
        ]
      });
      jest.spyOn(CooperativeStore, 'findById').mockResolvedValue({
        _id: VALID_ID_3,
        kebeleId: VALID_ID_2,
        stocks: [{ goodsId: VALID_ID_1, totalStock: 100 }],
        save: jest.fn().mockResolvedValue(true)
      });
      jest.spyOn(DistributionCycle, 'findById').mockResolvedValue({
        _id: VALID_ID_2,
        cycleCode: 'CYCLE-2026-11',
        month: '2026-11',
        status: 'active',
        kebeleAllocations: []
      });
      jest.spyOn(Goods, 'findById').mockResolvedValue({
        _id: VALID_ID_1,
        name: 'Edible Cooking Oil',
        nameAm: 'የምግብ ዘይት',
        unit: 'liter',
        priceCeiling: 130
      });
      jest.spyOn(Location, 'findById').mockResolvedValue({
        _id: VALID_ID_2,
        code: 'NSZ-W01-K04'
      });
      jest.spyOn(Counter, 'getNextSequence').mockResolvedValue(1);
      jest.spyOn(DistributionTransaction.prototype, 'save').mockResolvedValue(true);

      // 1. Underage child must be blocked
      const childRes = createMockRes();
      await executePosHandover(
        {
          user: { _id: VALID_ID_1 },
          body: {
            householdId: VALID_ID_1,
            cycleId: VALID_ID_2,
            storeId: VALID_ID_3,
            collectedBy: { collectorType: 'FAMILY_MEMBER', memberId: childId },
            items: [{ goodsId: VALID_ID_1, quantity: 4, unitPrice: 130 }]
          }
        },
        childRes
      );
      expect(childRes.status).toHaveBeenCalledWith(400);
      expect(childRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringMatching(/under 18/i)
        })
      );

      // 2. Mismatched counter ID must be blocked
      const mismatchRes = createMockRes();
      await executePosHandover(
        {
          user: { _id: VALID_ID_1 },
          body: {
            householdId: VALID_ID_1,
            cycleId: VALID_ID_2,
            storeId: VALID_ID_3,
            collectedBy: { collectorType: 'FAMILY_MEMBER', memberId: spouseId, idNumber: '999999999999' },
            items: [{ goodsId: VALID_ID_1, quantity: 4, unitPrice: 130 }]
          }
        },
        mismatchRes
      );
      expect(mismatchRes.status).toHaveBeenCalledWith(400);
      expect(mismatchRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringMatching(/verification failed/i)
        })
      );

      // 3. Verified adult spouse succeeds and records collectedBy
      const okRes = createMockRes();
      await executePosHandover(
        {
          user: { _id: VALID_ID_1 },
          body: {
            householdId: VALID_ID_1,
            cycleId: VALID_ID_2,
            storeId: VALID_ID_3,
            collectedBy: { collectorType: 'FAMILY_MEMBER', memberId: spouseId, idNumber: '123456789013' },
            items: [{ goodsId: VALID_ID_1, quantity: 4, unitPrice: 130 }]
          }
        },
        okRes
      );
      expect(okRes.status).toHaveBeenCalledWith(201);
      expect(okRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            collectedBy: expect.objectContaining({
              collectorType: 'FAMILY_MEMBER',
              name: 'Tirhas Mengesha',
              relationship: 'Spouse',
              idNumber: '123456789013'
            })
          })
        })
      );
    });

    test('executePosHandover blocks idExempt adult member from proxy pickup', async () => {
      jest.spyOn(mongoose, 'startSession').mockRejectedValue(new Error('No replica set'));
      jest.spyOn(DistributionTransaction, 'findOne').mockResolvedValue(null);

      const exemptAdultId = '65e000000000000000000019';
      jest.spyOn(Beneficiary, 'findById').mockResolvedValue({
        _id: VALID_ID_1,
        status: 'verified',
        kebeleId: VALID_ID_2,
        familySize: 2,
        familyMembers: [
          {
            _id: exemptAdultId,
            name: 'Elder Member',
            relationship: 'Parent',
            age: 72,
            idExempt: true,
            idExemptReason: 'ELDERLY_UNABLE'
          }
        ]
      });
      jest.spyOn(CooperativeStore, 'findById').mockResolvedValue({
        _id: VALID_ID_3,
        kebeleId: VALID_ID_2,
        stocks: [{ goodsId: VALID_ID_1, totalStock: 100 }]
      });
      jest.spyOn(DistributionCycle, 'findById').mockResolvedValue({
        _id: VALID_ID_2,
        cycleCode: 'CYCLE-2026-11',
        status: 'active',
        kebeleAllocations: []
      });

      const res = createMockRes();
      await executePosHandover(
        {
          user: { _id: VALID_ID_1 },
          body: {
            householdId: VALID_ID_1,
            cycleId: VALID_ID_2,
            storeId: VALID_ID_3,
            collectedBy: { collectorType: 'FAMILY_MEMBER', memberId: exemptAdultId },
            items: [{ goodsId: VALID_ID_1, quantity: 2, unitPrice: 130 }]
          }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringMatching(/ID-exempt registration/i)
        })
      );
    });
  });
});
