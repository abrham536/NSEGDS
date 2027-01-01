const allocationService = require('../services/allocationService');
const { successResponse, errorResponse } = require('../utils/response');
const { logAudit } = require('../middleware/audit');

const publishAllocations = async (req, res) => {
  try {
    const { goodsId, periodKey, unitPrice, quotaPerPerson, minPerHousehold, maxPerHousehold, allocations, note } = req.body;
    const result = await allocationService.publishMonthlyAllocations({
      caller: req.user,
      goodsId,
      periodKey,
      unitPrice,
      quotaPerPerson,
      minPerHousehold,
      maxPerHousehold,
      allocations,
      note
    });

    await logAudit(req, 'MONTHLY_ALLOCATION_PUBLISH', 'MonthlyAllocation', result.allocations[0]?._id || null, {
      periodKey: result.periodKey,
      level: result.level,
      goodsId,
      totalAllocatedQuantity: result.totalAllocatedQuantity,
      officesCount: result.allocations.length
    });

    return successResponse(res, result, 'Monthly allocations published and offices notified', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to publish monthly allocations', err.statusCode || 400);
  }
};

const getAllocations = async (req, res) => {
  try {
    const { periodKey, level, status, goodsId } = req.query;
    const data = await allocationService.listAllocations({
      caller: req.user,
      periodKey,
      level,
      status,
      goodsId
    });
    return successResponse(res, data, 'Monthly allocations retrieved successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve monthly allocations', err.statusCode || 400);
  }
};

const issueLetter = async (req, res) => {
  try {
    const { assignedDistributerId, letterNote } = req.body;
    const allocation = await allocationService.issueCollectionLetter({
      allocationId: req.params.id,
      assignedDistributerId,
      letterNote,
      caller: req.user
    });

    await logAudit(req, 'COLLECTION_LETTER_ISSUE', 'MonthlyAllocation', allocation._id, {
      allocationNo: allocation.allocationNo,
      letterNo: allocation.letterNo,
      assignedDistributerId,
      supplyOrderId: allocation.supplyOrderId?._id || allocation.supplyOrderId
    });

    return successResponse(res, allocation, `Official Collection Letter ${allocation.letterNo} issued successfully`);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to issue collection letter', err.statusCode || 400);
  }
};

const getLetter = async (req, res) => {
  try {
    const letter = await allocationService.getCollectionLetter({
      allocationId: req.params.id,
      caller: req.user
    });
    return successResponse(res, letter, 'Collection letter retrieved successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve collection letter', err.statusCode || 400);
  }
};

const getNeedSummary = async (req, res) => {
  try {
    const { goodsId, periodKey } = req.query;
    if (!goodsId) {
      return errorResponse(res, 'goodsId is required', 400);
    }
    const summary = await allocationService.getNeedSummary({
      caller: req.user,
      goodsId,
      periodKey
    });
    return successResponse(res, summary, 'Allocation need summary retrieved successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to compute allocation need summary', err.statusCode || 400);
  }
};

module.exports = {
  publishAllocations,
  getAllocations,
  issueLetter,
  getLetter,
  getNeedSummary
};
