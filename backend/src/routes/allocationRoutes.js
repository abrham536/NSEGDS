const express = require('express');
const router = express.Router();
const allocationController = require('../controllers/allocationController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  publishAllocationsSchema,
  listAllocationsSchema,
  allocationIdParamSchema,
  issueCollectionLetterSchema
} = require('../validators/allocationValidators');

router.use(authenticate);

// List incoming/outgoing monthly allocations + parent summary totals
router.get(
  '/',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate(listAllocationsSchema),
  allocationController.getAllocations
);

// Need summary table per child office (verified households by family size group + stock check)
router.get(
  '/need-summary',
  requireRoles('zone_officer', 'woreda_officer'),
  allocationController.getNeedSummary
);

// Publish monthly allocations (Zone Officer -> Woredas, or Woreda Officer -> Kebeles)
router.post(
  '/publish',
  requireRoles('zone_officer', 'woreda_officer'),
  validate(publishAllocationsSchema),
  allocationController.publishAllocations
);

// Issue one-time Collection Letter (Woreda Officer -> Woreda Distributer, or Kebele Officer -> Kebele Distributer)
router.post(
  '/:id/issue-letter',
  requireRoles('woreda_officer', 'kebele_officer'),
  validate(issueCollectionLetterSchema),
  allocationController.issueLetter
);

// Retrieve official Collection Letter document
router.get(
  '/:id/letter',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate(allocationIdParamSchema),
  allocationController.getLetter
);

module.exports = router;
