const { getJwtSecret } = require('../src/utils/jwtSecret');
const { logout } = require('../src/controllers/authController');
const { updateUser, resetPassword, updateUserStatus } = require('../src/controllers/userController');
const { canAccessLocation } = require('../src/utils/locationScope');
const User = require('../src/models/User');
const Location = require('../src/models/Location');
const { logAudit } = require('../src/middleware/audit');

jest.mock('../src/models/User');
jest.mock('../src/models/Location');
jest.mock('../src/middleware/audit', () => ({
  logAudit: jest.fn().mockResolvedValue({})
}));

const createMockRes = () => {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  return { status, json };
};

describe('Step 3 Security & Access-Control Guards', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('jwtSecret helper', () => {
    test('returns configured JWT_SECRET when set', () => {
      process.env.JWT_SECRET = 'configured_secret_value';
      process.env.NODE_ENV = 'production';
      expect(getJwtSecret()).toBe('configured_secret_value');
    });

    test('throws in production when JWT_SECRET is missing', () => {
      delete process.env.JWT_SECRET;
      process.env.NODE_ENV = 'production';
      expect(() => getJwtSecret()).toThrow(/JWT_SECRET/i);
    });

    test('returns dev fallback outside production when JWT_SECRET is missing', () => {
      delete process.env.JWT_SECRET;
      process.env.NODE_ENV = 'development';
      expect(getJwtSecret()).toBe('dev_local_secret_change_me');
    });
  });

  describe('authController.logout', () => {
    test('logs AUTH_LOGOUT audit entry and returns 200', async () => {
      const res = createMockRes();
      const req = {
        user: { _id: 'user1', username: 'kebele_officer', role: 'KEBELE_OFFICER' },
        ip: '127.0.0.1'
      };

      await logout(req, res);

      expect(logAudit).toHaveBeenCalledWith(
        req,
        'AUTH_LOGOUT',
        'User',
        'user1',
        { username: 'kebele_officer', role: 'KEBELE_OFFICER' }
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
  });

  describe('locationScope.canAccessLocation', () => {
    test('grants unrestricted access to SYSTEM_ADMIN', async () => {
      const allowed = await canAccessLocation({ role: 'SYSTEM_ADMIN' }, 'any-loc-id');
      expect(allowed).toBe(true);
    });

    test('restricts KEBELE_OFFICER to their own Kebele only', async () => {
      Location.findById = jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'kebele-1', type: 'kebele' })
      });

      const ownAllowed = await canAccessLocation(
        { role: 'KEBELE_OFFICER', locationId: 'kebele-1' },
        'kebele-1'
      );
      const otherAllowed = await canAccessLocation(
        { role: 'KEBELE_OFFICER', locationId: 'kebele-1' },
        'kebele-2'
      );

      expect(ownAllowed).toBe(true);
      expect(otherAllowed).toBe(false);
    });
  });

  describe('userController Woreda Officer boundary & role-escalation guards', () => {
    beforeEach(() => {
      Location.findById = jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'woreda-1', type: 'woreda' })
      });
      Location.find = jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: 'kebele-1' }])
      });
    });

    test('blocks Woreda Officer from escalating a user role to SYSTEM_ADMIN', async () => {
      User.findById = jest.fn().mockResolvedValue({
        _id: 'target-1',
        username: 'kebele_staff',
        role: 'KEBELE_OFFICER',
        locationId: 'kebele-1'
      });

      const res = createMockRes();
      await updateUser(
        {
          params: { id: 'target-1' },
          body: { role: 'SYSTEM_ADMIN' },
          user: { _id: 'woreda-off-1', role: 'WOREDA_OFFICER', locationId: 'woreda-1' }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/One user has one role/i)
        })
      );
    });

    test('blocks Woreda Officer from resetting password for staff outside their Woreda', async () => {
      User.findById = jest.fn().mockResolvedValue({
        _id: 'target-2',
        username: 'other_kebele_staff',
        role: 'KEBELE_OFFICER',
        locationId: 'kebele-999'
      });

      const res = createMockRes();
      await resetPassword(
        {
          params: { id: 'target-2' },
          body: { newPassword: 'Strong#Password2026' },
          user: { _id: 'woreda-off-1', role: 'WOREDA_OFFICER', locationId: 'woreda-1' }
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          message: expect.stringMatching(/outside your office jurisdiction/i)
        })
      );
    });

    test('allows Woreda Officer to toggle status of a Kebele Officer inside their Woreda', async () => {
      const mockSave = jest.fn().mockResolvedValue(true);
      User.findById = jest.fn().mockResolvedValue({
        _id: 'target-3',
        username: 'kebele_1_officer',
        role: 'KEBELE_OFFICER',
        locationId: 'kebele-1',
        status: 'active',
        save: mockSave,
        toObject: () => ({
          _id: 'target-3',
          username: 'kebele_1_officer',
          role: 'KEBELE_OFFICER',
          status: 'inactive'
        })
      });

      const res = createMockRes();
      await updateUserStatus(
        {
          params: { id: 'target-3' },
          body: { status: 'inactive' },
          user: { _id: 'woreda-off-1', role: 'WOREDA_OFFICER', locationId: 'woreda-1' },
          ip: '127.0.0.1'
        },
        res
      );

      expect(mockSave).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
  });
});
