const mongoose = require('mongoose');

const stockCountSchema = new mongoose.Schema(
  {
    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true
    },
    goodsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Goods',
      required: true
    },
    batchNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    bookQuantity: {
      type: Number,
      required: true,
      min: 0
    },
    countedQuantity: {
      type: Number,
      required: true,
      min: 0
    },
    difference: {
      type: Number,
      required: true // countedQuantity - bookQuantity
    },
    variancePercentage: {
      type: Number,
      required: true,
      default: 0
    },
    isAboveThreshold: {
      type: Boolean,
      default: false
    },
    notes: {
      type: String,
      trim: true,
      default: ''
    },
    countedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    countedAt: {
      type: Date,
      default: Date.now
    },
    closedByAdjustmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockMovement',
      default: null
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

stockCountSchema.index({ locationId: 1, goodsId: 1, countedAt: -1 });

module.exports = mongoose.model('StockCount', stockCountSchema);
