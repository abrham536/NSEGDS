const express = require('express');
const router = express.Router();
const locationController = require('../controllers/locationController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  getLocationByIdSchema,
  createLocationSchema,
  updateLocationSchema,
  updateKebeleGotsSchema,
  createZoneWithOfficerSchema,
  createWoredaWithOfficerSchema,
  createKebeleWithOfficerSchema
} = require('../validators/locationValidators');

router.use(authenticate);

// Auto-suggest next unique code for Zone, Woreda, or Kebele
router.get('/next-code', locationController.getNextLocationCode);

// Hierarchy and listings
router.get('/hierarchy', locationController.getLocationHierarchy);
router.get('/', locationController.getLocations);
router.get('/:id', validate(getLocationByIdSchema), locationController.getLocationById);

// Hierarchical Office + Officer Creation (Section 3: Who Creates Whom)
// 1. Admin bootstraps Zone and first Zone Officer
router.post(
  '/zone-with-officer',
  requireRoles('admin'),
  validate(createZoneWithOfficerSchema),
  locationController.createZoneWithOfficer
);

// 2. Zone Officer adds Woreda and provisions Woreda Officer
router.post(
  '/woreda-with-officer',
  requireRoles('zone_officer'),
  validate(createWoredaWithOfficerSchema),
  locationController.createWoredaWithOfficer
);

// 3. Woreda Officer adds Kebele and provisions Kebele Officer
router.post(
  '/kebele-with-officer',
  requireRoles('woreda_officer'),
  validate(createKebeleWithOfficerSchema),
  locationController.createKebeleWithOfficer
);

// Direct office creation/update (strictly scoped by role level in controller)
router.post('/', requireRoles('admin', 'zone_officer', 'woreda_officer'), validate(createLocationSchema), locationController.createLocation);
router.put('/:id', requireRoles('admin', 'zone_officer', 'woreda_officer'), validate(updateLocationSchema), locationController.updateLocation);
router.patch('/:id/gots', requireRoles('kebele_officer', 'woreda_officer'), validate(updateKebeleGotsSchema), locationController.updateKebeleGots);

module.exports = router;
