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
const {
  registerBeneficiarySchema,
  bulkImportSchema,
  bulkVerifyBeneficiariesSchema,
  returnBeneficiarySchema,
  reassignHeadSchema
} = require('../src/validators/beneficiaryValidators');
const {
  receiveStockSchema,
  adjustStockSchema,
  recordStockCountSchema
} = require('../src/validators/inventoryValidators');
const {
  createSupplyOrderSchema,
  decideSupplyOrderSchema
} = require('../src/validators/supplyOrderValidators');
const {
  recordDistributionSchema,
  requestReversalSchema,
  decideReversalSchema,
  updateGoodSchema
} = require('../src/validators/distributionValidators');
const { upsertSettingSchema } = require('../src/validators/settingValidators');
const { receiveSupplierStock } = require('../src/controllers/inventoryController');
const { changePassword } = require('../src/controllers/authController');
const {
  registerBeneficiary,
  approveHouseholdTransfer
} = require('../src/controllers/beneficiaryController');
const User = require('../src/models/User');
const Location = require('../src/models/Location');
const Counter = require('../src/models/Counter');
const Beneficiary = require('../src/models/Beneficiary');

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

const VALID_ID_1 = '65e000000000000000000001';
const VALID_ID_2 = '65e000000000000000000002';
const VALID_ID_3 = '65e000000000000000000003';

describe('Centralized Zod Validation Middleware & Revised Business Rules', () => {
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

    test('householdPhoneSchema enforces strict 10-digit numeric Ethiopian phones (09 or 07)', () => {
      expect(householdPhoneSchema().safeParse('0911223344').success).toBe(true);
      expect(householdPhoneSchema().safeParse('0711223344').success).toBe(true);

      expect(householdPhoneSchema().safeParse('+251911223344').success).toBe(false);
      expect(householdPhoneSchema().safeParse('09112233445').success).toBe(false);
      expect(householdPhoneSchema().safeParse('0911-22-33-44').success).toBe(false);
      expect(householdPhoneSchema().safeParse('091122334').success).toBe(false);
      expect(householdPhoneSchema().safeParse('091122334a').success).toBe(false);
      expect(householdPhoneSchema().safeParse('0811223344').success).toBe(false);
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
      const mw = validate(updateGoodSchema);
      const req = {
        params: { id: 'bad-id' },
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
            expect.objectContaining({ field: 'id' })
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

  describe('Domain Zod schemas (Revised Spec + BR-19..BR-21)', () => {
    test('registerBeneficiarySchema validates 10-digit phone, 16-digit National ID & underage exemptions', () => {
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
          }
        ]
      });
      expect(valid.success).toBe(true);
      expect(valid.data.familyMembers.length).toBe(2);

      expect(
        registerBeneficiarySchema.body.safeParse({
          headName: 'Abebe Kebede',
          gender: 'male',
          faydaId: '1234567890123456',
          phone: '0911-223344',
          kebeleId: VALID_ID_1
        }).success
      ).toBe(false);

      expect(
        registerBeneficiarySchema.body.safeParse({
          headName: 'Abebe Kebede',
          gender: 'male',
          faydaId: '1234567890123456',
          phone: '09112233445',
          kebeleId: VALID_ID_1
        }).success
      ).toBe(false);

      expect(
        registerBeneficiarySchema.body.safeParse({
          headName: 'Abebe Kebede',
          gender: 'male',
          faydaId: '1234567890123456',
          phone: '0811223344',
          kebeleId: VALID_ID_1
        }).success
      ).toBe(false);
    });

    test('bulkImportSchema enforces 1..1000 rows and valid kebeleId', () => {
      expect(bulkImportSchema.body.safeParse({ kebeleId: VALID_ID_1, households: [] }).success).toBe(false);
      expect(
        bulkImportSchema.body.safeParse({
          kebeleId: VALID_ID_1,
          households: Array.from({ length: 1000 }, () => ({ headName: 'A' }))
        }).success
      ).toBe(true);
      expect(
        bulkImportSchema.body.safeParse({
          kebeleId: VALID_ID_1,
          households: Array.from({ length: 1001 }, () => ({ headName: 'A' }))
        }).success
      ).toBe(false);
    });

    test('bulkVerifyBeneficiariesSchema enforces 1..1000 valid beneficiaryIds', () => {
      expect(bulkVerifyBeneficiariesSchema.body.safeParse({ beneficiaryIds: [] }).success).toBe(false);
      expect(bulkVerifyBeneficiariesSchema.body.safeParse({ beneficiaryIds: ['bad-id'] }).success).toBe(false);
      expect(
        bulkVerifyBeneficiariesSchema.body.safeParse({ beneficiaryIds: [VALID_ID_1, VALID_ID_2] }).success
      ).toBe(true);
    });

    test('receiveStockSchema and recordStockCountSchema validate batch & quantities', () => {
      const futureIso = new Date(Date.now() + 86400000).toISOString();
      expect(
        receiveStockSchema.body.safeParse({
          goodsId: VALID_ID_2,
          batchNumber: 'BATCH-01',
          quantity: 100,
          expiryDate: futureIso
        }).success
      ).toBe(true);

      expect(
        receiveStockSchema.body.safeParse({
          goodsId: VALID_ID_2,
          batchNumber: 'BATCH-01',
          quantity: 100,
          expiryDate: '2020-01-01'
        }).success
      ).toBe(false);

      expect(
        recordStockCountSchema.body.safeParse({
          goodsId: VALID_ID_2,
          batchNumber: 'BATCH-01',
          countedQuantity: 95
        }).success
      ).toBe(true);

      expect(
        adjustStockSchema.body.safeParse({
          goodsId: VALID_ID_2,
          batchNumber: 'BATCH-01',
          newQuantity: -1,
          reason: 'Count'
        }).success
      ).toBe(false);
    });

    test('supplyOrderValidators reject duplicate commodities and require reason on rejection', () => {
      expect(
        createSupplyOrderSchema.body.safeParse({
          items: [
            { goodsId: VALID_ID_2, quantityRequested: 10 },
            { goodsId: VALID_ID_2, quantityRequested: 20 }
          ]
        }).success
      ).toBe(false);

      expect(
        decideSupplyOrderSchema.body.safeParse({
          decision: 'reject',
          decisionNote: ''
        }).success
      ).toBe(false);

      expect(
        decideSupplyOrderSchema.body.safeParse({
          decision: 'reject',
          decisionNote: 'Insufficient stock at Zone'
        }).success
      ).toBe(true);
    });

    test('distributionValidators enforce proxy collector fields (BR-20) and reversal reasons (BR-21)', () => {
      expect(
        recordDistributionSchema.body.safeParse({
          beneficiaryId: VALID_ID_1,
          items: [{ goodsId: VALID_ID_2, quantity: 5 }],
          collectedBy: { collectorType: 'PROXY' }
        }).success
      ).toBe(false);

      expect(
        recordDistributionSchema.body.safeParse({
          beneficiaryId: VALID_ID_1,
          items: [{ goodsId: VALID_ID_2, quantity: 5 }],
          collectedBy: { collectorType: 'PROXY', collectorName: 'Kebede Alemu', collectorId: '1234567890123456' }
        }).success
      ).toBe(true);

      expect(requestReversalSchema.body.safeParse({ reason: 'OK' }).success).toBe(false);
      expect(requestReversalSchema.body.safeParse({ reason: 'Wrong quantity entered' }).success).toBe(true);
      expect(decideReversalSchema.body.safeParse({ decision: 'reject', decisionNote: '' }).success).toBe(false);
      expect(decideReversalSchema.body.safeParse({ decision: 'approve' }).success).toBe(true);
    });

    test('returnBeneficiarySchema and reassignHeadSchema validate required inputs', () => {
      expect(returnBeneficiarySchema.body.safeParse({ reason: 'ab' }).success).toBe(false);
      expect(returnBeneficiarySchema.body.safeParse({ reason: 'House number unclear' }).success).toBe(true);
      expect(reassignHeadSchema.body.safeParse({ newHeadMemberId: VALID_ID_1 }).success).toBe(true);
    });
  });

  describe('Controller business-rule guards', () => {
    test('receiveSupplierStock blocks non-Zone stores (BR-05)', async () => {
      const res = createMockRes();
      await receiveSupplierStock(
        {
          user: { _id: VALID_ID_1, locationId: { _id: VALID_ID_2, type: 'woreda' } },
          body: {
            goodsId: VALID_ID_2,
            batchNumber: 'B-100',
            quantity: 50,
            expiryDate: new Date(Date.now() + 86400000).toISOString()
          }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/BR-05 Violation/i)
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

    test('registerBeneficiary creates household as Registered (not Verified) and warns on matching name+phone (BR-08, BR-11)', async () => {
      const emptyPhoneChain = {
        populate: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(null)
        })
      };
      const emptyChain = { populate: jest.fn().mockResolvedValue(null) };
      const emptyDepChain = { populate: jest.fn().mockResolvedValue([]) };

      jest
        .spyOn(Beneficiary, 'findOne')
        .mockReturnValueOnce(emptyPhoneChain) // existingPhone
        .mockReturnValueOnce(emptyChain) // headMatch
        .mockResolvedValueOnce({ headName: 'Abebe Kebede', rationCardId: 'NSZ-W01-K04-000001' }); // sameKebeleMatch
      jest.spyOn(Beneficiary, 'find').mockReturnValueOnce(emptyDepChain);

      jest.spyOn(Location, 'findById').mockResolvedValue({
        _id: VALID_ID_2,
        type: 'kebele',
        code: 'NSZ-W01-K04',
        name: 'Baso Kebele',
        parentId: VALID_ID_3
      });
      jest.spyOn(Location, 'findByIdAndUpdate').mockResolvedValue({});
      jest.spyOn(Counter, 'getNextSequence').mockResolvedValue(2);
      const createSpy = jest.spyOn(Beneficiary, 'create').mockImplementation(async doc => ({
        _id: VALID_ID_1,
        ...doc
      }));

      const res = createMockRes();
      await registerBeneficiary(
        {
          user: { _id: VALID_ID_1, role: 'kebele_officer', locationId: VALID_ID_2 },
          ip: '127.0.0.1',
          body: {
            headName: 'Abebe Kebede',
            gender: 'male',
            idType: 'kebele',
            idNumber: 'KEB-UNIQUE-999',
            phone: '0911223344',
            kebeleId: VALID_ID_2
          }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(201);
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'registered',
          verifiedBy: null
        })
      );
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            warning: expect.stringMatching(/matching name/i)
          })
        })
      );
    });

    test('approveHouseholdTransfer blocks transferring a suspended household', async () => {
      jest.spyOn(Location, 'findById').mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: VALID_ID_3, type: 'woreda' })
      });
      jest.spyOn(Location, 'find').mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: VALID_ID_2 }])
      });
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
          user: { _id: VALID_ID_1, role: 'woreda_officer', locationId: VALID_ID_3 }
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
  });
});
