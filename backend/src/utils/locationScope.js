const Location = require('../models/Location');

/**
 * Resolves an array of Location ObjectIds that the given user has access to.
 * - Admin: null (represents unrestricted access to all locations)
 * - Zone level user: Zone + all Woredas under it + all Kebeles under those Woredas
 * - Woreda level user: That Woreda + all Kebeles under it
 * - Kebele level user: Only that Kebele
 */
const getAccessibleLocationIds = async (user) => {
  const roleUpper = (user.role || '').toUpperCase();
  if (roleUpper === 'ADMIN' || roleUpper === 'SYSTEM_ADMIN' || user.role === 'admin') {
    return null; // Null means all locations
  }

  if (!user.locationId) {
    return [];
  }

  const userLocation = await Location.findById(user.locationId).lean();
  if (!userLocation) {
    return [user.locationId];
  }

  if (userLocation.type === 'kebele') {
    return [userLocation._id];
  }

  if (userLocation.type === 'woreda') {
    const kebeles = await Location.find({ parentId: userLocation._id }, '_id').lean();
    return [userLocation._id, ...kebeles.map(k => k._id)];
  }

  if (userLocation.type === 'zone') {
    // Zone level: get all woredas and all kebeles
    const woredas = await Location.find({ parentId: userLocation._id }, '_id').lean();
    const woredaIds = woredas.map(w => w._id);
    const kebeles = await Location.find({ parentId: { $in: woredaIds } }, '_id').lean();
    return [userLocation._id, ...woredaIds, ...kebeles.map(k => k._id)];
  }

  return [user.locationId];
};

/**
 * Checks whether a user can access at least one of the provided location IDs.
 * System Admins (accessible === null) have unrestricted access.
 */
const canAccessLocation = async (user, targetLocationIds) => {
  if (!user) return false;
  const accessible = await getAccessibleLocationIds(user);
  if (accessible === null) return true;

  const targets = (Array.isArray(targetLocationIds) ? targetLocationIds : [targetLocationIds])
    .filter(Boolean)
    .map(id => (id._id ? id._id.toString() : id.toString()));

  if (targets.length === 0) return false;

  const accessibleSet = new Set(accessible.map(id => id.toString()));
  return targets.some(id => accessibleSet.has(id));
};

/**
 * Resolves a scoped query filter for an optional requestedLocationId.
 * Returns { authorized: false } when the caller is outside that office's jurisdiction.
 */
const resolveScopedLocationFilter = async (user, requestedLocationId = null) => {
  const accessible = await getAccessibleLocationIds(user);
  if (requestedLocationId) {
    if (accessible && !accessible.some(id => id.toString() === requestedLocationId.toString())) {
      return { authorized: false, filterValue: null };
    }
    return { authorized: true, filterValue: requestedLocationId };
  }
  return {
    authorized: true,
    filterValue: accessible ? { $in: accessible } : null
  };
};

module.exports = {
  getAccessibleLocationIds,
  canAccessLocation,
  resolveScopedLocationFilter
};
