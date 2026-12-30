const mongoose = require('mongoose');

const dispatchedBatchSchema = new mongoose.Schema(
  {
    batchNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    expiryDate: {
      type: Date,
      required: true
    },
    quantitySent: {
      type: Number,
      required: true,
      min: [0.01, 'Quantity sent must be positive']
    }
  },
  { _id: false }
);

const supplyOrderItemSchema = new mongoose.Schema(
  {
    goodsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Goods',
      required: true
    },
    quantityRequested: {
      type: Number,
      required: true,
      min: [0.01, 'Requested quantity must be positive']
    },
    quantityApproved: {
      type: Number,
      default: 0,
      min: 0
    },
    quantitySent: {
      type: Number,
      default: 0,
      min: 0
    },
    quantityReceived: {
      type: Number,
      default: 0,
      min: 0
    },
    shortageQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    dispatchedBatches: {
      type: [dispatchedBatchSchema],
      default: []
    }
  },
  { _id: false }
);

const supplyOrderSchema = new mongoose.Schema(
  {
    orderNo: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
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
    items: {
      type: [supplyOrderItemSchema],
      required: true,
      validate: [val => val.length > 0, 'At least one item is required']
    },
    status: {
      type: String,
      enum: [
        'pending',
        'approved',
        'rejected',
        'cancelled',
        'dispatched',
        'received',
        'received_with_shortage'
      ],
      default: 'pending'
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    decisionNote: {
      type: String,
      trim: true,
      default: ''
    },
    decidedAt: {
      type: Date,
      default: null
    },
    dispatchedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    dispatchedAt: {
      type: Date,
      default: null
    },
    receivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    receivedAt: {
      type: Date,
      default: null
    },
    transfer_note_number: {
      type: String,
      uppercase: true,
      trim: true
    },
    receipt_remark: {
      type: String,
      trim: true,
      default: null
    },
    shortage_status: {
      type: String,
      enum: ['none', 'accepted', 'under_investigation'],
      default: 'none'
    },
    shortage_reason: {
      type: String,
      trim: true,
      default: null
    },
    shortageAcknowledgedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    shortageAcknowledgedAt: {
      type: Date,
      default: null
    },
    shortageNote: {
      type: String,
      trim: true,
      default: ''
    },
    allocationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MonthlyAllocation',
      default: null
    },
    collectionLetterNo: {
      type: String,
      uppercase: true,
      trim: true,
      default: ''
    },
    assignedDistributerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    letterIssuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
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

supplyOrderSchema.index({ fromLocationId: 1, status: 1, createdAt: -1 });
supplyOrderSchema.index({ toLocationId: 1, status: 1, createdAt: -1 });
supplyOrderSchema.index(
  { transfer_note_number: 1 },
  {
    unique: true,
    partialFilterExpression: { transfer_note_number: { $type: 'string' } }
  }
);

module.exports = mongoose.model('SupplyOrder', supplyOrderSchema);
