const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { errorResponse } = require('../utils/response');
const { getAccessibleLocationIds } = require('../utils/locationScope');
const { getJwtSecret } = require('../utils/jwtSecret');

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return errorResponse(res, 'Authentication token missing or invalid format', 401);
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, getJwtSecret());

    const user = await User.findById(decoded.id).populate('locationId');
    if (!user) {
      return errorResponse(res, 'User no longer exists', 401);
    }

    if (user.status !== 'active') {
      return errorResponse(res, 'Account is deactivated. Please contact an administrator.', 403);
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return errorResponse(res, 'Token has expired. Please log in again.', 401);
    }
    return errorResponse(res, 'Invalid authentication token', 401);
  }
};

const CANONICAL_ROLE_MAP = {
  admin: 'admin',
  system_admin: 'admin',
  zone_officer: 'zone_officer',
  zone_expert: 'zone_officer',
  woreda_officer: 'woreda_officer',
  kebele_officer: 'kebele_officer',
  distributer: 'distributer',
  storekeeper: 'distributer',
  store_manager: 'distributer'
};

const normalizeRole = (role) => {
  if (!role) return '';
  return CANONICAL_ROLE_MAP[String(role).trim().toLowerCase()] || String(role).trim().toLowerCase();
};

const ROLE_ALIASES = {
  SYSTEM_ADMIN: ['SYSTEM_ADMIN', 'admin'],
  admin: ['SYSTEM_ADMIN', 'admin'],
  ZONE_EXPERT: ['ZONE_EXPERT', 'zone_officer'],
  zone_officer: ['ZONE_EXPERT', 'zone_officer'],
  WOREDA_OFFICER: ['WOREDA_OFFICER', 'woreda_officer'],
  woreda_officer: ['WOREDA_OFFICER', 'woreda_officer'],
  KEBELE_OFFICER: ['KEBELE_OFFICER', 'kebele_officer'],
  kebele_officer: ['KEBELE_OFFICER', 'kebele_officer'],
  distributer: ['distributer', 'DISTRIBUTER', 'STOREKEEPER', 'store_manager'],
  DISTRIBUTER: ['distributer', 'DISTRIBUTER', 'STOREKEEPER', 'store_manager'],
  STOREKEEPER: ['distributer', 'DISTRIBUTER', 'STOREKEEPER', 'store_manager'],
  store_manager: ['distributer', 'DISTRIBUTER', 'STOREKEEPER', 'store_manager']
};

const requireRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required', 401);
    }

    const acceptedRoles = new Set();
    roles.forEach(r => {
      acceptedRoles.add(r);
      if (ROLE_ALIASES[r]) {
        ROLE_ALIASES[r].forEach(alias => acceptedRoles.add(alias));
      }
    });

    if (!acceptedRoles.has(req.user.role)) {
      return errorResponse(
        res,
        `Access denied. Required role(s): ${roles.join(', ')}. Current role: ${req.user.role}`,
        403
      );
    }

    next();
  };
};

const requireLocationAccess = (locationParamName = 'locationId') => {
  return async (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required', 401);
    }

    if (req.user.role === 'admin' || req.user.role === 'SYSTEM_ADMIN') {
      return next();
    }

    const targetLocationId = req.params[locationParamName] || req.body[locationParamName] || req.query[locationParamName];
    if (!targetLocationId) {
      return next();
    }

    const accessible = await getAccessibleLocationIds(req.user);
    if (!accessible) {
      return next();
    }

    const isAuthorized = accessible.some(id => id.toString() === targetLocationId.toString());
    if (!isAuthorized) {
      return errorResponse(res, 'Access denied for this office/location', 403);
    }

    next();
  };
};

module.exports = {
  authenticate,
  requireRoles,
  requireLocationAccess,
  normalizeRole
};
