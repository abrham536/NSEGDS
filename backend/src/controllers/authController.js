const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { successResponse, errorResponse } = require('../utils/response');
const { logAudit } = require('../middleware/audit');
const { validatePassword } = require('../utils/passwordValidator');
const { getJwtSecret } = require('../utils/jwtSecret');
const { notifyUsers, expandRoles } = require('../utils/notify');
const { normalizeRole } = require('../middleware/auth');

const login = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return errorResponse(res, 'Username and password are required', 400);
    }

    const cleanIdentifier = String(username).trim().toLowerCase();
    const user = await User.findOne({
      $or: [{ username: cleanIdentifier }, { email: cleanIdentifier }]
    }).populate('locationId');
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

const forgotPassword = async (req, res) => {
  try {
    const clean = String(req.body.identifier || '').trim().toLowerCase();
    const note = String(req.body.note || '').trim();

    const user = await User.findOne({
      $or: [{ username: clean }, { email: clean }]
    }).populate('locationId', 'name type parentId');

    if (!user) {
      return errorResponse(res, 'No account found with that username or email.', 404);
    }

    if (user.status !== 'active') {
      return errorResponse(res, 'Your account is inactive. Please contact your supervising authority.', 403);
    }

    const canonicalRole = normalizeRole(user.role);
    if (canonicalRole === 'admin') {
      return errorResponse(
        res,
        'Root Admin password cannot be reset via in-app request. Use server recovery or SEED_ADMIN_PASSWORD.',
        400
      );
    }

    const targetIds = [];
    if (user.createdBy) {
      const creator = await User.findOne({ _id: user.createdBy, status: 'active' }).select('_id').lean();
      if (creator) targetIds.push(creator._id);
    }

    // Fallback to supervising authority in hierarchy if creator is unavailable
    if (targetIds.length === 0) {
      if (canonicalRole === 'zone_officer') {
        const admins = await User.find({ role: { $in: expandRoles(['admin']) }, status: 'active' }).select('_id').lean();
        admins.forEach(a => targetIds.push(a._id));
      } else if (canonicalRole === 'woreda_officer' && user.locationId?.parentId) {
        const zoneOfficers = await User.find({
          locationId: user.locationId.parentId,
          role: { $in: expandRoles(['zone_officer']) },
          status: 'active'
        }).select('_id').lean();
        zoneOfficers.forEach(z => targetIds.push(z._id));
      } else if (canonicalRole === 'kebele_officer' && user.locationId?.parentId) {
        const woredaOfficers = await User.find({
          locationId: user.locationId.parentId,
          role: { $in: expandRoles(['woreda_officer']) },
          status: 'active'
        }).select('_id').lean();
        woredaOfficers.forEach(w => targetIds.push(w._id));
      } else if (canonicalRole === 'distributer' && user.locationId?._id) {
        const officeType = user.locationId.type;
        const officerRole =
          officeType === 'zone' ? 'zone_officer' : officeType === 'woreda' ? 'woreda_officer' : 'kebele_officer';
        const officers = await User.find({
          locationId: user.locationId._id,
          role: { $in: expandRoles([officerRole]) },
          status: 'active'
        }).select('_id').lean();
        officers.forEach(o => targetIds.push(o._id));
      }
    }

    const ROLE_DISPLAY = {
      zone_officer: 'Zone Officer',
      woreda_officer: 'Woreda Officer',
      kebele_officer: 'Kebele Officer',
      distributer: 'Distributer'
    };
    const roleLabel = ROLE_DISPLAY[canonicalRole] || canonicalRole;
    const emailPart = user.email ? ` • Email: ${user.email}` : '';
    const notePart = note ? ` — "${note}"` : '';
    const officeName = user.locationId?.name ? ` (${user.locationId.name})` : '';

    await notifyUsers({
      userIds: targetIds,
      category: 'workflow',
      type: 'password_reset_request',
      locationId: user.locationId?._id || null,
      refType: 'User',
      refId: user._id,
      message: `${user.fullName} (@${user.username}) • ${roleLabel}${officeName}${emailPart} requested a password reset.${notePart}`
    });

    await logAudit(
      { user, ip: req.ip },
      'USER_FORGOT_PASSWORD_REQUEST',
      'User',
      user._id,
      { username: user.username, email: user.email || '', notifiedCount: targetIds.length }
    );

    return successResponse(
      res,
      { notified: targetIds.length > 0 },
      'Password reset request sent to the supervising authority who registered your account.'
    );
  } catch (err) {
    console.error('Forgot password error:', err);
    return errorResponse(res, 'Failed to submit password reset request', 500);
  }
};

module.exports = {
  login,
  getMe,
  changePassword,
  logout,
  forgotPassword
};
