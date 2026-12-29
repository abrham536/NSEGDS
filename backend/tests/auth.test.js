require('./setup');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Location = require('../src/models/Location');

describe('FR-AUTH: Authentication and User Security', () => {
  let zone;

  beforeEach(async () => {
    zone = await Location.create({
      name: 'North Shewa Zone',
      code: 'ETH-AM-NSZ',
      type: 'zone'
    });

    const pwd = await User.hashPassword('Admin@123456');
    await User.create({
      fullName: 'Test Admin',
      username: 'admin',
      passwordHash: pwd,
      role: 'admin',
      locationId: zone._id,
      status: 'active'
    });
  });

  test('FR-AUTH-01: Successful login issues JWT token', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'admin', password: 'Admin@123456' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.user.username).toBe('admin');
  });

  test('FR-AUTH-04: Block login for deactivated users', async () => {
    await User.updateOne({ username: 'admin' }, { status: 'inactive' });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'admin', password: 'Admin@123456' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/deactivated/i);
  });

  test('FR-AUTH-02: Change own password with strong password enforcement', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'admin', password: 'Admin@123456' });
    const token = loginRes.body.data.token;

    // Reject weak password (< 8 chars)
    const weakRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'Admin@123456',
        newPassword: 'short'
      });
    expect(weakRes.status).toBe(400);
    expect(weakRes.body.message).toMatch(/between 8 and 64 characters/i);

    // Reject common password
    const commonRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'Admin@123456',
        newPassword: 'Password@123'
      });
    expect(commonRes.status).toBe(400);
    expect(commonRes.body.message).toMatch(/common/i);

    // Reject password containing username
    const usernameRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'Admin@123456',
        newPassword: 'Admin#Password99!'
      });
    expect(usernameRes.status).toBe(400);
    expect(usernameRes.body.message).toMatch(/username/i);

    // Accept valid strong password
    const changeRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'Admin@123456',
        newPassword: 'Strong#NewPass2026!'
      });

    expect(changeRes.status).toBe(200);
    expect(changeRes.body.success).toBe(true);

    // Verify login with new password works
    const newLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'admin', password: 'Strong#NewPass2026!' });

    expect(newLoginRes.status).toBe(200);
  });
});
