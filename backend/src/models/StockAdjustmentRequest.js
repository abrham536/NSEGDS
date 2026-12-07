const mongoose = require('mongoose');

const stockAdjustmentRequestSchema = new mongoose.Schema(
  {
    officeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true
    },
    goodsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Goods',
      required: true
    },
    inventoryBatchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Inventory',
      required: true
    },
    quantityChange: {
      type: Number,
      required: true // negative for a reduction
    },
    type: {
      type: String,
      enum: ['adjustment', 'write_off'],
      required: true
    },
    reason: {
      type: String,
      required: [true, 'Reason is required'],
      trim: true,
      minlength: [10, 'Reason must be at least 10 characters']
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending'
    },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    decisionReason: {
      type: String,
      trim: true,
      default: ''
    },
    decidedAt: {
      type: Date,
      default: null
    },
    stockMovementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockMovement',
      default: null
    },
    stockCountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockCount',
      default: null
    }
  },
  {
    timestamps: true
  }
);

stockAdjustmentRequestSchema.index({ officeId: 1, status: 1, createdAt: -1 });
stockAdjustmentRequestSchema.index({ inventoryBatchId: 1, status: 1 });

module.exports = mongoose.model('StockAdjustmentRequest', stockAdjustmentRequestSchema);
