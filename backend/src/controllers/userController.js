const User = require('../models/User');
const Location = require('../models/Location');
const { successResponse, errorResponse } = require('../utils/response');
const { logAudit } = require('../middleware/audit');
const { validatePassword } = require('../utils/passwordValidator');
const { getAccessibleLocationIds, canAccessLocation } = require('../utils/locationScope');
const { normalizeRole } = require('../middleware/auth');
const { resolveNotificationsForRef } = require('../utils/notify');
const { sendPasswordResetEmail, sendWelcomeCredentialsEmail } = require('../utils/mailer');

const OFFICER_ROLES = ['zone_officer', 'woreda_officer', 'kebele_officer'];

const ROLE_RAW_VALUES = {
  admin: ['admin', 'SYSTEM_ADMIN'],
  zone_officer: ['zone_officer', 'ZONE_EXPERT'],
  woreda_officer: ['woreda_officer', 'WOREDA_OFFICER'],
  kebele_officer: ['kebele_officer', 'KEBELE_OFFICER'],
  distributer: ['distributer', 'DISTRIBUTER', 'STOREKEEPER', 'store_manager']
};

const normalizeAssignedGots = (raw) => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const val = String(item || '').trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(val);
    }
  }
  return out;
};

const getCallerLocationId = (user) => {
  if (!user || !user.locationId) return null;
  return (user.locationId._id || user.locationId).toString();
};

/**
 * Validates Who-Creates-Whom rules (Section 3):
 * - admin -> zone_officer (assigned to Zone office)
 * - zone_officer -> woreda_officer (Woreda under Zone) OR distributer (Zone office)
 * - woreda_officer -> kebele_officer (Kebele under Woreda) OR distributer (Woreda office)
 * - kebele_officer -> distributer (Kebele office)
 */
const validateCreationPermission = async (caller, targetRoleRaw, targetLocationId) => {
  const callerRole = normalizeRole(caller.role);
  const targetRole = normalizeRole(targetRoleRaw);
  const callerLocId = getCallerLocationId(caller);

  if (callerRole === 'admin') {
    if (targetRole !== 'zone_officer') {
      return { error: 'Admin can only create the first Zone Officer. Woreda, Kebele, and Distributer accounts are created by their parent Officers.', status: 403 };
    }
    if (!targetLocationId) {
      return { error: 'Zone office location is required for Zone Officer', status: 400 };
    }
    const loc = await Location.findById(targetLocationId).lean();
    if (!loc || loc.type !== 'zone') {
      return { error: 'Zone Officer must be assigned to a Zone office', status: 400 };
    }
    return { canonicalRole: targetRole, locationId: loc._id };
  }

  if (callerRole === 'zone_officer') {
    if (!['woreda_officer', 'distributer'].includes(targetRole)) {
      return { error: 'Zone Officer can only create Woreda Officers or Distributers (Zone or Woreda)', status: 403 };
    }
    if (targetRole === 'distributer') {
      const assignedLocId = targetLocationId || callerLocId;
      if (!assignedLocId) {
        return { error: 'Office location is required for Distributer', status: 400 };
      }
      if (callerLocId && assignedLocId.toString() === callerLocId) {
        return { canonicalRole: targetRole, locationId: assignedLocId };
      }
      const loc = await Location.findById(assignedLocId).lean();
      if (!loc || loc.type !== 'woreda') {
        return { error: 'Zone Officer can only create Distributers for their Zone office or a valid Woreda under their Zone', status: 403 };
      }
      if (callerLocId && (!loc.parentId || loc.parentId.toString() !== callerLocId)) {
        return { error: 'Target Woreda is outside your Zone', status: 403 };
      }
      return { canonicalRole: targetRole, locationId: loc._id };
    }
    // woreda_officer
    if (!targetLocationId) {
      return { error: 'Woreda office is required for Woreda Officer', status: 400 };
    }
    const loc = await Location.findById(targetLocationId).lean();
    if (!loc || loc.type !== 'woreda') {
      return { error: 'Woreda Officer must be assigned to a Woreda office', status: 400 };
    }
    if (callerLocId && loc.parentId && loc.parentId.toString() !== callerLocId) {
      return { error: 'Target Woreda is outside your Zone', status: 403 };
    }
    return { canonicalRole: targetRole, locationId: loc._id };
  }

  if (callerRole === 'woreda_officer') {
    if (!['kebele_officer', 'distributer'].includes(targetRole)) {
      return { error: 'Woreda Officer can only create Kebele Officers or Distributers', status: 403 };
    }
    if (targetRole === 'distributer') {
      const assignedLocId = targetLocationId || callerLocId;
      if (!assignedLocId) {
        return { error: 'Office location is required for Distributer', status: 400 };
      }
      if (callerLocId && assignedLocId.toString() === callerLocId) {
        return { canonicalRole: targetRole, locationId: assignedLocId };
      }
      const loc = await Location.findById(assignedLocId).lean();
      if (!loc || loc.type !== 'kebele' || !callerLocId || !loc.parentId || loc.parentId.toString() !== callerLocId) {
        return { error: 'Woreda Officer can only create Distributers for their own Woreda or Kebeles under their Woreda', status: 403 };
      }
      return { canonicalRole: targetRole, locationId: loc._id };
    }
    // kebele_officer
    if (!targetLocationId) {
      return { error: 'Kebele office is required for Kebele Officer', status: 400 };
    }
    const loc = await Location.findById(targetLocationId).lean();
    if (!loc || loc.type !== 'kebele') {
      return { error: 'Kebele Officer must be assigned to a Kebele office', status: 400 };
    }
    if (!callerLocId || !loc.parentId || loc.parentId.toString() !== callerLocId) {
      return { error: 'Target Kebele is outside your Woreda jurisdiction', status: 403 };
    }
    return { canonicalRole: targetRole, locationId: loc._id };
  }

  if (callerRole === 'kebele_officer') {
    if (targetRole !== 'distributer') {
      return { error: 'Kebele Officer can only create Distributers for their own Kebele', status: 403 };
    }
    const assignedLocId = targetLocationId || callerLocId;
    if (!assignedLocId || (callerLocId && assignedLocId.toString() !== callerLocId)) {
      return { error: 'Kebele Officer can only create Distributers inside their own Kebele', status: 403 };
    }
    return { canonicalRole: targetRole, locationId: assignedLocId };
  }

  return { error: 'Unauthorized to provision user accounts', status: 403 };
};

/**
 * Validates whether caller can manage (reset password / deactivate / update) targetUser.
 * Rule (Section 3): Only the creator or someone above them in the hierarchy can manage the account.
 */
const assertCallerCanManageUser = async (caller, targetUser) => {
  if (!caller) return 'Authentication required';
  const callerRole = normalizeRole(caller.role);
  const targetRole = normalizeRole(targetUser.role);

  if (callerRole === 'admin') {
    if (targetRole !== 'zone_officer') {
      return 'Admin can only manage or recover Zone Officer accounts';
    }
    return null;
  }

  if (callerRole === 'zone_officer') {
    if (!['woreda_officer', 'kebele_officer', 'distributer'].includes(targetRole)) {
      return 'Zone Officer can only manage Woreda Officers, Kebele Officers, and Distributers';
    }
  } else if (callerRole === 'woreda_officer') {
    if (!['kebele_officer', 'distributer'].includes(targetRole)) {
      return 'Woreda Officer can only manage Kebele Officers and Distributers in their Woreda';
    }
  } else if (callerRole === 'kebele_officer') {
    if (targetRole !== 'distributer') {
      return 'Kebele Officer can only manage Distributers in their Kebele';
    }
  } else {
    return 'Unauthorized to manage user accounts';
  }

  if (targetUser.locationId) {
    const allowed = await canAccessLocation(caller, targetUser.locationId);
    if (!allowed) {
      return 'Access denied: target account is outside your office jurisdiction';
    }
  }

  return null;
};

/**
 * Strict direct-reports-only rule for password resets:
 * - admin -> zone_officer
 * - zone_officer -> woreda_officer (under Zone), distributer (Zone office only)
 * - woreda_officer -> kebele_officer (under Woreda), distributer (Woreda office only)
 * - kebele_officer -> distributer (Kebele office only)
 */
const assertCallerCanResetPassword = async (caller, targetUser) => {
  if (!caller) return 'Authentication required';
  const callerRole = normalizeRole(caller.role);
  const targetRole = normalizeRole(targetUser.role);
  const callerLocId = getCallerLocationId(caller);
  const targetLocId = targetUser.locationId
    ? (targetUser.locationId._id || targetUser.locationId).toString()
    : null;

  if (callerRole === 'admin') {
    if (targetRole !== 'zone_officer') {
      return 'Admin can only reset passwords for Zone Officers';
    }
    return null;
  }

  if (callerRole === 'zone_officer') {
    if (targetRole === 'woreda_officer') {
      if (!targetLocId) return 'Target Woreda Officer has no assigned location';
      const allowed = await canAccessLocation(caller, targetLocId);
      return allowed ? null : 'Access denied: target Woreda Officer is outside your Zone';
    }
    if (targetRole === 'distributer') {
      if (!callerLocId || targetLocId !== callerLocId) {
        return 'Zone Officer can only reset passwords for Zone Distributers (Woreda/Kebele Officers manage their own distributers)';
      }
      return null;
    }
    return 'Zone Officer can only reset passwords for Woreda Officers and Zone Distributers';
  }

  if (callerRole === 'woreda_officer') {
    if (targetRole === 'kebele_officer') {
      if (!targetLocId) return 'Target Kebele Officer has no assigned location';
      const allowed = await canAccessLocation(caller, targetLocId);
      return allowed ? null : 'Access denied: target Kebele Officer is outside your Woreda';
    }
    if (targetRole === 'distributer') {
      if (!callerLocId || targetLocId !== callerLocId) {
        return 'Woreda Officer can only reset passwords for Woreda Distributers (Kebele Officers manage Kebele Distributers)';
      }
      return null;
    }
    return 'Woreda Officer can only reset passwords for Kebele Officers and Woreda Distributers';
  }

  if (callerRole === 'kebele_officer') {
    if (targetRole === 'distributer') {
      if (!callerLocId || targetLocId !== callerLocId) {
        return 'Kebele Officer can only reset passwords for Kebele Distributers in their own Kebele';
      }
      return null;
    }
    return 'Kebele Officer can only reset passwords for Kebele Distributers';
  }

  return 'Unauthorized to reset passwords';
};

const getUsers = async (req, res) => {
  try {
    const { role, status, locationId } = req.query;
    const filter = {};

    if (role) {
      const canonical = normalizeRole(role);
      filter.role = { $in: ROLE_RAW_VALUES[canonical] || [role] };
    }
    if (status) filter.status = status;
    if (locationId) filter.locationId = locationId;

    const callerRole = normalizeRole(req.user?.role);

    if (callerRole === 'admin') {
      // Admin only oversees Zone Officer (and Admin) accounts
      if (!role) {
        filter.role = { $in: [...ROLE_RAW_VALUES.zone_officer, ...ROLE_RAW_VALUES.admin] };
      }
    } else if (req.user) {
      const accessible = await getAccessibleLocationIds(req.user);
      if (accessible) {
        filter.locationId = filter.locationId
          ? { $in: accessible.filter(id => id.toString() === filter.locationId.toString()) }
          : { $in: accessible };
      }
    }

    const users = await User.find(filter)
      .populate('locationId')
      .select('-passwordHash')
      .sort({ createdAt: -1 });

    return successResponse(res, users, 'Users retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch users', 500);
  }
};

const getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .populate('locationId')
      .select('-passwordHash');

    if (!user) {
      return errorResponse(res, 'User not found', 404);
    }

    const callerRole = normalizeRole(req.user?.role);
    if (callerRole === 'admin') {
      const targetRole = normalizeRole(user.role);
      if (!['admin', 'zone_officer'].includes(targetRole)) {
        return errorResponse(res, 'Access denied: Admin only oversees Zone Officer accounts', 403);
      }
    } else if (req.user && req.user._id.toString() !== user._id.toString()) {
      const allowed = await canAccessLocation(req.user, user.locationId?._id || user.locationId);
      if (!allowed) {
        return errorResponse(res, 'Access denied for this staff account', 403);
      }
    }

    return successResponse(res, user, 'User retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch user', 500);
  }
};

const createUser = async (req, res) => {
  try {
    const { fullName, username, email, password, phone, role, locationId, language } = req.body;

    if (!fullName || !username || !password || !role) {
      return errorResponse(res, 'Full name, username, password, and role are required', 400);
    }

    const cleanUsername = username.trim().toLowerCase();
    let finalRole = normalizeRole(role);
    let finalLocationId = locationId || null;

    if (req.user) {
      const perm = await validateCreationPermission(req.user, role, locationId);
      if (perm.error) {
        return errorResponse(res, perm.error, perm.status || 403);
      }
      finalRole = perm.canonicalRole;
      finalLocationId = perm.locationId;
    }

    // Server-side strong password validation
    const validation = validatePassword(password, cleanUsername);
    if (!validation.isValid) {
      return errorResponse(res, validation.message, 400);
    }

    const existingUser = await User.findOne({ username: cleanUsername });
    if (existingUser) {
      return errorResponse(res, 'Username already exists', 409);
    }

    const cleanEmail = email ? String(email).trim().toLowerCase() : '';
    if (cleanEmail) {
      const existingEmailUser = await User.findOne({ email: cleanEmail }).select('_id').lean();
      if (existingEmailUser) {
        return errorResponse(res, `Email '${cleanEmail}' is already registered to another user.`, 409);
      }
    }

    const passwordHash = await User.hashPassword(password);
    const mustChangePassword = req.body.mustChangePassword === true;
    const assignedGots =
      finalRole === 'distributer' ? normalizeAssignedGots(req.body.assignedGots) : [];

    const newUser = await User.create({
      fullName: fullName.trim(),
      username: cleanUsername,
      email: cleanEmail,
      passwordHash,
      phone: phone || '',
      role: finalRole,
      locationId: finalLocationId,
      assignedGots,
      language: language || 'en',
      mustChangePassword,
      createdBy: req.user ? req.user._id : null
    });

    await logAudit(req, 'USER_CREATE', 'User', newUser._id, {
      username: newUser.username,
      role: newUser.role,
      locationId: newUser.locationId,
      assignedGots: newUser.assignedGots
    });

    const officeDoc = finalLocationId ? await Location.findById(finalLocationId).select('name').lean() : null;
    const emailResult = await sendWelcomeCredentialsEmail({
      to: newUser.email,
      fullName: newUser.fullName,
      username: newUser.username,
      password,
      role: newUser.role,
      officeName: officeDoc?.name || '',
      createdBy: req.user?.fullName || req.user?.username
    });

    const userObj = newUser.toObject();
    delete userObj.passwordHash;
    userObj.emailSent = emailResult.sent;

    const emailNote = emailResult.sent
      ? ` Credentials emailed to ${newUser.email}.`
      : newUser.email && emailResult.reason
        ? ` (Email not sent: ${emailResult.reason})`
        : '';

    return successResponse(res, userObj, `User created successfully.${emailNote}`, 201);
  } catch (err) {
    console.error('Error creating user:', err);
    return errorResponse(res, err.message || 'Failed to create user', 500);
  }
};

const updateUser = async (req, res) => {
  try {
    const { fullName, email, phone, role, locationId, language, password, assignedGots } = req.body;
    const user = await User.findById(req.params.id);

    if (!user) {
      return errorResponse(res, 'User not found', 404);
    }

    const guardError = await assertCallerCanManageUser(req.user, user);
    if (guardError) {
      return errorResponse(res, guardError, 403);
    }

    // Section 3: One user has one office and one role. To change role/office, deactivate old account and create a new one.
    if (role && normalizeRole(role) !== normalizeRole(user.role)) {
      return errorResponse(
        res,
        'One user has one role. To change a role, deactivate this account and create a new one.',
        400
      );
    }
    if (locationId !== undefined && user.locationId && locationId.toString() !== user.locationId.toString()) {
      return errorResponse(
        res,
        'One user belongs to one office. To move an employee, deactivate this account and create a new one.',
        400
      );
    }

    if (fullName) user.fullName = fullName.trim();
    if (email !== undefined) {
      const cleanEmail = email ? String(email).trim().toLowerCase() : '';
      if (cleanEmail) {
        const dupEmail = await User.findOne({ email: cleanEmail, _id: { $ne: user._id } }).select('_id').lean();
        if (dupEmail) {
          return errorResponse(res, `Email '${cleanEmail}' is already registered to another user.`, 409);
        }
      }
      user.email = cleanEmail;
    }
    if (phone !== undefined) user.phone = phone;
    if (language) user.language = language;
    if (assignedGots !== undefined && normalizeRole(user.role) === 'distributer') {
      user.assignedGots = normalizeAssignedGots(assignedGots);
    }

    if (password) {
      const validation = validatePassword(password, user.username);
      if (!validation.isValid) {
        return errorResponse(res, validation.message, 400);
      }
      user.passwordHash = await User.hashPassword(password);
    }

    await user.save();

    await logAudit(req, 'USER_UPDATE', 'User', user._id, {
      username: user.username,
      role: user.role
    });

    const userObj = user.toObject();
    delete userObj.passwordHash;

    return successResponse(res, userObj, 'User updated successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to update user', 500);
  }
};

const resetPassword = async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword) {
      return errorResponse(res, 'New password is required', 400);
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return errorResponse(res, 'User not found', 404);
    }

    const guardError = await assertCallerCanResetPassword(req.user, user);
    if (guardError) {
      return errorResponse(res, guardError, 403);
    }

    const validation = validatePassword(newPassword, user.username);
    if (!validation.isValid) {
      return errorResponse(res, validation.message, 400);
    }

    user.passwordHash = await User.hashPassword(newPassword);
    const forceReset = req.body.mustChangePassword === true;
    user.mustChangePassword = forceReset;
    await user.save();

    await resolveNotificationsForRef({ refType: 'User', refId: user._id });

    const emailResult = await sendPasswordResetEmail({
      to: user.email,
      fullName: user.fullName,
      username: user.username,
      newPassword,
      resetBy: req.user.fullName || req.user.username,
      mustChangePassword: forceReset
    });

    await logAudit(req, 'USER_PASSWORD_RESET', 'User', user._id, {
      username: user.username,
      resetBy: req.user.username,
      emailSent: emailResult.sent
    });

    const emailNote = emailResult.sent
      ? ` and sent to ${user.email}`
      : user.email && !emailResult.configured
        ? ` (email not sent: configure EMAIL_USER & EMAIL_APP_PASSWORD in backend/.env)`
        : user.email && emailResult.reason
          ? ` (email delivery failed: ${emailResult.reason})`
          : '';

    return successResponse(
      res,
      { emailSent: emailResult.sent, email: user.email || '' },
      `Password for user '${user.username}' was reset successfully${emailNote}`
    );
  } catch (err) {
    console.error('Error resetting password:', err);
    return errorResponse(res, 'Failed to reset password', 500);
  }
};

const updateUserStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const user = await User.findById(req.params.id);

    if (!user) {
      return errorResponse(res, 'User not found', 404);
    }

    const guardError = await assertCallerCanManageUser(req.user, user);
    if (guardError) {
      return errorResponse(res, guardError, 403);
    }

    if (status === 'inactive') {
      if (req.user && req.user._id && user._id.toString() === req.user._id.toString()) {
        return errorResponse(res, 'You cannot deactivate your own account', 400);
      }
    }

    if (status && ['active', 'inactive'].includes(status)) {
      user.status = status;
    }

    await user.save();

    await logAudit(req, 'USER_STATUS_CHANGE', 'User', user._id, {
      username: user.username,
      status: user.status
    });

    const userObj = user.toObject();
    delete userObj.passwordHash;

    return successResponse(res, userObj, 'User status updated successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to update user status', 500);
  }
};

const deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return errorResponse(res, 'User not found', 404);
    }

    if (req.user && req.user._id && user._id.toString() === req.user._id.toString()) {
      return errorResponse(res, 'You cannot delete your own account', 400);
    }

    const guardError = await assertCallerCanManageUser(req.user, user);
    if (guardError) {
      return errorResponse(res, guardError, 403);
    }

    // Strict creator-only deletion: an officer can only delete accounts they added
    const creatorId = user.createdBy ? (user.createdBy._id || user.createdBy).toString() : null;
    if (!creatorId || creatorId !== req.user._id.toString()) {
      return errorResponse(
        res,
        'Only the officer who added this account can delete it.',
        403
      );
    }

    await User.findByIdAndDelete(user._id);

    await logAudit(req, 'USER_DELETE', 'User', user._id, {
      username: user.username,
      role: user.role,
      deletedBy: req.user.username
    });

    return successResponse(res, { _id: user._id, username: user.username }, `Account '${user.username}' deleted successfully`);
  } catch (err) {
    return errorResponse(res, 'Failed to delete user', 500);
  }
};

const deleteAllMyAddedUsers = async (req, res) => {
  try {
    const { role } = req.query;
    const filter = {
      createdBy: req.user._id,
      _id: { $ne: req.user._id }
    };

    if (role) {
      const canonical = normalizeRole(role);
      filter.role = { $in: ROLE_RAW_VALUES[canonical] || [role] };
    }

    const candidates = await User.find(filter);
    if (candidates.length === 0) {
      return successResponse(res, { deletedCount: 0, skippedCount: 0 }, 'No accounts added by you were found to delete.');
    }

    const deletedIds = [];
    const deletedUsernames = [];
    const skippedReasons = [];

    for (const target of candidates) {
      const guardError = await assertCallerCanManageUser(req.user, target);
      if (guardError) {
        skippedReasons.push(`${target.username}: ${guardError}`);
        continue;
      }

      deletedIds.push(target._id);
      deletedUsernames.push(target.username);
    }

    if (deletedIds.length > 0) {
      await User.deleteMany({ _id: { $in: deletedIds } });
      await logAudit(req, 'USER_DELETE_ALL', 'User', req.user._id, {
        deletedCount: deletedIds.length,
        deletedUsernames,
        skippedCount: skippedReasons.length,
        deletedBy: req.user.username
      });
    }

    const msg =
      skippedReasons.length > 0
        ? `Deleted ${deletedIds.length} account(s). Skipped ${skippedReasons.length} protected account(s): ${skippedReasons.join('; ')}`
        : `Deleted ${deletedIds.length} account(s) added by you.`;

    return successResponse(
      res,
      { deletedCount: deletedIds.length, skippedCount: skippedReasons.length, deletedUsernames },
      msg
    );
  } catch (err) {
    return errorResponse(res, 'Failed to delete accounts', 500);
  }
};

/**
 * Returns verified receiving offices, their valid active Officers, and registered active Distributers.
 * - For Zone Officer / Zone Distributer: returns Woredas under the Zone with Woreda Officers & Woreda Distributers.
 * - For Woreda Officer / Woreda Distributer: returns Kebeles under the Woreda with Kebele Officers & Kebele Distributers.
 * - For Kebele Officer / Kebele Distributer: returns their own Kebele's Officers & Distributers.
 */
const getReceivingDirectory = async (req, res) => {
  try {
    const callerLocId = getCallerLocationId(req.user);
    if (!callerLocId) {
      return errorResponse(res, 'Caller must be assigned to an office location', 400);
    }

    const callerOffice = await Location.findById(callerLocId).lean();
    if (!callerOffice) {
      return errorResponse(res, 'Office location not found', 404);
    }

    let childType = null;
    let offices = [];

    if (callerOffice.type === 'zone') {
      childType = 'woreda';
      offices = await Location.find({ parentId: callerOffice._id, type: 'woreda', status: 'active' })
        .sort({ name: 1 })
        .lean();
    } else if (callerOffice.type === 'woreda') {
      childType = 'kebele';
      offices = await Location.find({ parentId: callerOffice._id, type: 'kebele', status: 'active' })
        .sort({ name: 1 })
        .lean();
    } else {
      childType = callerOffice.type;
      offices = [callerOffice];
    }

    const officeIds = offices.map(o => o._id);
    const staffRoles = [
      ...ROLE_RAW_VALUES.woreda_officer,
      ...ROLE_RAW_VALUES.kebele_officer,
      ...ROLE_RAW_VALUES.distributer
    ];

    const staff =
      officeIds.length > 0
        ? await User.find({
            locationId: { $in: officeIds },
            $or: [
              { role: { $in: ROLE_RAW_VALUES.distributer } },
              {
                status: 'active',
                role: { $in: [...ROLE_RAW_VALUES.woreda_officer, ...ROLE_RAW_VALUES.kebele_officer] }
              }
            ]
          })
            .select('_id fullName username phone role status locationId assignedGots createdAt')
            .sort({ fullName: 1 })
            .lean()
        : [];

    const byOffice = new Map();
    staff.forEach(u => {
      const locKey = (u.locationId?._id || u.locationId || '').toString();
      if (!byOffice.has(locKey)) {
        byOffice.set(locKey, { validOfficers: [], distributers: [] });
      }
      const bucket = byOffice.get(locKey);
      const cRole = normalizeRole(u.role);
      const entry = {
        _id: u._id,
        fullName: u.fullName,
        username: u.username,
        phone: u.phone || '',
        role: cRole,
        status: u.status,
        assignedGots: u.assignedGots || []
      };
      if (cRole === 'distributer') {
        bucket.distributers.push(entry);
      } else if (OFFICER_ROLES.includes(cRole)) {
        bucket.validOfficers.push(entry);
      }
    });

    const directory = offices.map(o => {
      const entry = byOffice.get(o._id.toString()) || { validOfficers: [], distributers: [] };
      return {
        _id: o._id,
        name: o.name,
        nameAm: o.nameAm || '',
        code: o.code,
        type: o.type,
        adminType: o.adminType,
        validOfficers: entry.validOfficers,
        distributers: entry.distributers
      };
    });

    return successResponse(
      res,
      {
        parentOffice: {
          _id: callerOffice._id,
          name: callerOffice.name,
          nameAm: callerOffice.nameAm || '',
          code: callerOffice.code,
          type: callerOffice.type
        },
        childType,
        offices: directory
      },
      'Receiving office directory retrieved successfully'
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to fetch receiving directory', 500);
  }
};

module.exports = {
  getUsers,
  getReceivingDirectory,
  getUserById,
  createUser,
  updateUser,
  resetPassword,
  updateUserStatus,
  deleteUser,
  deleteAllMyAddedUsers
};
