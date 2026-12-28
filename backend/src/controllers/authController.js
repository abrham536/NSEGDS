const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { successResponse, errorResponse } = require('../utils/response');
const { logAudit } = require('../middleware/audit');
const { validatePassword } = require('../utils/passwordValidator');
const { getJwtSecret } = require('../utils/jwtSecret');

const login = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return errorResponse(res, 'Username and password are required', 400);
    }

    const cleanUsername = String(username).trim().toLowerCase();
    const user = await User.findOne({ username: cleanUsername }).populate('locationId');
    if (!user) {
      return errorResponse(res, 'Invalid username or password', 401);
    }

    // Check if account is active
    if (user.status !== 'active') {
      return errorResponse(res, 'Your account has been deactivated. Please contact an administrator.', 403);
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return errorResponse(res, 'Invalid username or password', 401);
    }

    // Clear any previously stored lockout state on successful login
    if (user.failedLogins || user.lockedUntil) {
      user.failedLogins = 0;
      user.lockedUntil = null;
      await user.save();
    }

    const token = jwt.sign(
      { id: user._id, role: user.role, username: user.username },
      getJwtSecret(),
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );

    await logAudit(
      { user, ip: req.ip },
      'AUTH_LOGIN',
      'User',
      user._id,
      { username: user.username, role: user.role }
    );

    return successResponse(res, {
      token,
      user: {
        id: user._id,
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        phone: user.phone,
        role: user.role,
        language: user.language,
        location: user.locationId,
        assignedGots: user.assignedGots || [],
        mustChangePassword: user.mustChangePassword || false
      }
    }, 'Login successful');
  } catch (err) {
    console.error('Login error:', err);
    return errorResponse(res, 'An error occurred during login', 500);
  }
};

const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).populate('locationId').select('-passwordHash');
    return successResponse(res, user, 'User profile retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch user profile', 500);
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return errorResponse(res, 'Current password and new password are required', 400);
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return errorResponse(res, 'User not found', 404);
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return errorResponse(res, 'Current password is incorrect', 400);
    }

    if (newPassword === currentPassword) {
      return errorResponse(res, 'New password must be different from your current password', 400);
    }

    // Server-side strong password validation
    const validation = validatePassword(newPassword, user.username);
    if (!validation.isValid) {
      return errorResponse(res, validation.message, 400);
    }

    user.passwordHash = await User.hashPassword(newPassword);
    user.mustChangePassword = false;
    await user.save();

    await logAudit(
      req,
      'AUTH_CHANGE_PASSWORD',
      'User',
      user._id,
      { username: user.username }
    );

    return successResponse(res, null, 'Password updated successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to update password', 500);
  }
};

const logout = async (req, res) => {
  try {
    if (req.user) {
      await logAudit(
        req,
        'AUTH_LOGOUT',
        'User',
        req.user._id,
        { username: req.user.username, role: req.user.role }
      );
    }
    return successResponse(res, null, 'Logged out successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to record logout', 500);
  }
};

module.exports = {
  login,
  getMe,
  changePassword,
  logout
};
