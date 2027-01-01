const mongoose = require('mongoose');

const monthlyAllocationSchema = new mongoose.Schema(
  {
    allocationNo: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    periodKey: {
      type: String,
      required: true,
      trim: true
    },
    level: {
      type: String,
      required: true,
      enum: ['zone_to_woreda', 'woreda_to_kebele']
    },
    fromLocationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true
    },
    toLocationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true
    },
    goodsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Goods',
      required: true
    },
    allocatedQuantity: {
      type: Number,
      required: true,
      min: [0.01, 'Allocated quantity must be positive']
    },
    unitPrice: {
      type: Number,
      default: 0,
      min: [0, 'Unit price cannot be negative']
    },
    quotaPerPerson: {
      type: Number,
      default: 0,
      min: 0
    },
    minPerHousehold: {
      type: Number,
      default: 0,
      min: 0
    },
    maxPerHousehold: {
      type: Number,
      default: 0,
      min: 0
    },
    quotaMode: {
      type: String,
      enum: ['normal', 'shortage', 'formula'],
      default: 'formula'
    },
    quotaTiersSnapshot: {
      type: [
        {
          minMembers: { type: Number, required: true },
          maxMembers: { type: Number, default: null },
          quantity: { type: Number, required: true }
        }
      ],
      default: []
    },
    quotaOverrideReason: {
      type: String,
      trim: true,
      default: ''
    },
    allocatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    note: {
      type: String,
      trim: true,
      default: ''
    },
    status: {
      type: String,
      enum: ['allocated', 'letter_issued', 'dispatched', 'received', 'received_with_shortage'],
      default: 'allocated'
    },
    letterNo: {
      type: String,
      uppercase: true,
      trim: true
    },
    letterVerificationCode: {
      type: String,
      uppercase: true,
      trim: true,
      default: ''
    },
    letterIssuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    letterIssuedAt: {
      type: Date,
      default: null
    },
    assignedDistributerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    letterNote: {
      type: String,
      trim: true,
      default: ''
    },
    supplyOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SupplyOrder',
      default: null
    },
    collectionRejectionReason: {
      type: String,
      trim: true,
      default: ''
    },
    collectionRejectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    collectionRejectedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

monthlyAllocationSchema.index(
  { periodKey: 1, fromLocationId: 1, toLocationId: 1, goodsId: 1 },
  { unique: true }
);
monthlyAllocationSchema.index({ fromLocationId: 1, periodKey: 1, status: 1 });
monthlyAllocationSchema.index({ toLocationId: 1, periodKey: 1, status: 1 });
monthlyAllocationSchema.index(
  { letterNo: 1 },
  {
    unique: true,
    partialFilterExpression: { letterNo: { $type: 'string' } }
  }
);

module.exports = mongoose.model('MonthlyAllocation', monthlyAllocationSchema);
