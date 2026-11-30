const { verifyReceiptByNumber } = require('../src/controllers/distributionController');
const { bulkImportBeneficiaries } = require('../src/controllers/beneficiaryController');
const Distribution = require('../src/models/Distribution');
const DistributionTransaction = require('../src/models/DistributionTransaction');
const Beneficiary = require('../src/models/Beneficiary');
const Location = require('../src/models/Location');
const Counter = require('../src/models/Counter');

jest.mock('../src/models/Distribution');
jest.mock('../src/models/DistributionTransaction');
jest.mock('../src/models/Beneficiary');
jest.mock('../src/models/Location');
jest.mock('../src/models/Counter');
jest.mock('../src/middleware/audit', () => ({
  logAudit: jest.fn().mockResolvedValue({})
}));

const createMockRes = () => {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  return { status, json };
};

describe('Defense Features: Receipt Verification & Bulk Household CSV Import', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('verifyReceiptByNumber', () => {
    test('verifies a valid Distribution receipt within admin scope', async () => {
      const mockDist = {
        _id: 'dist-1',
        receiptNo: 'RC-KEB01-2026-11-0001',
        distributedAt: new Date('2026-11-26T10:00:00Z'),
        periodKey: '2026-11',
        kebeleId: { _id: 'keb-1', name: 'Baso Kebele', nameAm: 'ባሶ ቀበሌ', code: 'NSZ-W01-K04' },
        beneficiaryId: { headName: 'Abebe Bikila', idNumber: '123456789012', rationCardId: 'NSZ-W01-K04-000001', familySize: 4 },
        items: [{ goodsId: { name: 'Sugar', nameAm: 'ስኳር', unit: 'kg' }, batchNumber: 'SUG-B1', quantity: 12 }],
        distributedBy: { fullName: 'Kebele Officer', username: 'kebele_officer' }
      };

      const chain = {
        populate: jest.fn().mockReturnThis()
      };
      chain.populate
        .mockReturnValueOnce(chain)
        .mockReturnValueOnce(chain)
        .mockReturnValueOnce(chain)
        .mockResolvedValueOnce(mockDist);

      Distribution.findOne = jest.fn().mockReturnValue(chain);

      const res = createMockRes();
      await verifyReceiptByNumber(
        { params: { receiptNo: 'rc-keb01-2026-11-0001' }, user: { role: 'SYSTEM_ADMIN' }, ip: '127.0.0.1' },
        res
      );

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            valid: true,
            receiptNumber: 'RC-KEB01-2026-11-0001',
            status: 'VERIFIED'
          })
        })
      );
    });

    test('returns valid: false when receipt does not exist', async () => {
      const distChain = { populate: jest.fn().mockReturnThis() };
      distChain.populate
        .mockReturnValueOnce(distChain)
        .mockReturnValueOnce(distChain)
        .mockReturnValueOnce(distChain)
        .mockResolvedValueOnce(null);
      Distribution.findOne = jest.fn().mockReturnValue(distChain);

      const posChain = { populate: jest.fn().mockReturnThis() };
      posChain.populate
        .mockReturnValueOnce(posChain)
        .mockReturnValueOnce(posChain)
        .mockReturnValueOnce(posChain)
        .mockResolvedValueOnce(null);
      DistributionTransaction.findOne = jest.fn().mockReturnValue(posChain);

      const res = createMockRes();
      await verifyReceiptByNumber(
        { params: { receiptNo: 'FAKE-9999' }, user: { role: 'SYSTEM_ADMIN' }, ip: '127.0.0.1' },
        res
      );

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({ valid: false })
        })
      );
    });
  });

  describe('bulkImportBeneficiaries', () => {
    test('imports valid rows and skips intra-CSV duplicates and invalid Fayda IDs', async () => {
      Location.findById = jest.fn().mockResolvedValue({
        _id: 'keb-1',
        type: 'kebele',
        code: 'NSZ-W01-K04',
        parentId: 'wor-1',
        gots: ['Got 01']
      });
      Location.findByIdAndUpdate = jest.fn().mockResolvedValue({});

      Beneficiary.findOne = jest.fn().mockReturnValue({
        populate: jest.fn().mockResolvedValue(null)
      });
      Counter.getNextSequence = jest.fn().mockResolvedValue(1);
      Beneficiary.create = jest.fn().mockImplementation(async (doc) => ({ _id: 'ben-1', ...doc }));

      const res = createMockRes();
      await bulkImportBeneficiaries(
        {
          user: { _id: 'admin-1', role: 'SYSTEM_ADMIN' },
          ip: '127.0.0.1',
          body: {
            kebeleId: 'keb-1',
            households: [
              { headName: 'Abebe Kebede', gender: 'male', idNumber: '1234567890123456', phone: '0911223344', familySize: 4 },
              { headName: 'Duplicate Row', gender: 'female', idNumber: '1234567890123456', phone: '0911000000', familySize: 2 },
              { headName: 'Bad Fayda', gender: 'male', idNumber: '12345', phone: '0922334455', familySize: 3 }
            ]
          }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            importedCount: 1,
            skippedCount: 2
          })
        })
      );
    });
  });
});
