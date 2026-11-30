const express = require('express');
const router = express.Router();
const locationController = require('../controllers/locationController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  getLocationByIdSchema,
  createLocationSchema,
  updateLocationSchema,
  createWoredaWithOfficerSchema,
  createKebeleWithOfficerSchema,
  createDistributorWithStorekeeperSchema
} = require('../validators/locationValidators');

router.use(authenticate);

// Auto-suggest next unique code for Woreda, Kebele, or Distributor
router.get('/next-code', locationController.getNextLocationCode);

// Hierarchy and listings
router.get('/hierarchy', locationController.getLocationHierarchy);
router.get('/distributors', locationController.getDistributors);
router.get('/', locationController.getLocations);
router.get('/:id', validate(getLocationByIdSchema), locationController.getLocationById);

// Option A: Cascading Atomic Creation Endpoints
// 1. Zone adds Woreda and provisions Woreda Officer
router.post(
  '/woreda-with-officer',
  requireRoles('admin', 'SYSTEM_ADMIN', 'zone_officer', 'ZONE_EXPERT'),
  validate(createWoredaWithOfficerSchema),
  locationController.createWoredaWithOfficer
);

// 2. Woreda adds Kebele and provisions Kebele Officer
router.post(
  '/kebele-with-officer',
  requireRoles('admin', 'SYSTEM_ADMIN', 'woreda_officer', 'WOREDA_OFFICER'),
  validate(createKebeleWithOfficerSchema),
  locationController.createKebeleWithOfficer
);

// 3. Woreda registers Distributor and provisions Storekeeper
router.post(
  '/distributor-with-storekeeper',
  requireRoles('admin', 'SYSTEM_ADMIN', 'woreda_officer', 'WOREDA_OFFICER'),
  validate(createDistributorWithStorekeeperSchema),
  locationController.createDistributorWithStorekeeper
);

// Admin-only standard creation and update
router.post('/', requireRoles('admin', 'SYSTEM_ADMIN'), validate(createLocationSchema), locationController.createLocation);
router.put('/:id', requireRoles('admin', 'SYSTEM_ADMIN'), validate(updateLocationSchema), locationController.updateLocation);

module.exports = router;
