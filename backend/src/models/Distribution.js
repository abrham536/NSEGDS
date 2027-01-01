const mongoose = require('mongoose');

const distributionItemSchema = new mongoose.Schema(
  {
    goodsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Goods',
      required: true
    },
    batchNumber: {
      type: String,
      required: true,
      trim: true
    },
    quantity: {
      type: Number,
      required: true,
      min: [0.01, 'Quantity distributed must be greater than zero']
    },
    unitPrice: {
      type: Number,
      default: 0,
      min: 0
    },
    subtotal: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  { _id: false }
);

const distributionSchema = new mongoose.Schema(
  {
    receiptNo: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    beneficiaryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Beneficiary',
      required: true
    },
    kebeleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true
    },
    periodKey: {
      type: String,
      required: true,
      trim: true // Ethiopian Calendar YYYY-MM
    },
    items: {
      type: [distributionItemSchema],
      required: true,
      validate: [val => val.length > 0, 'At least one distribution item is required']
    },
    totalCash: {
      type: Number,
      default: 0,
      min: 0
    },
    paymentMethod: {
      type: String,
      enum: ['CASH', 'TELEBIRR_SAMPLE', 'CBE_BIRR_SAMPLE', 'CHAPA_SAMPLE'],
      default: 'CASH'
    },
    paymentStatus: {
      type: String,
      enum: ['PAID', 'REFUNDED', 'NOT_REQUIRED'],
      default: 'PAID'
    },
    paymentReference: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    paymentGatewayRef: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    paymentAccountMasked: {
      type: String,
      trim: true,
      default: ''
    },
    paymentRefundRef: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    // BR-20: Authorized Proxy Collector
    collectorType: {
      type: String,
      enum: ['HEAD', 'PROXY'],
      default: 'HEAD'
    },
    collectorName: {
      type: String,
      trim: true,
      default: ''
    },
    collectorId: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    normalizedCollectorId: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    // BR-21 / W8: Distribution Reversal Lifecycle
    status: {
      type: String,
      enum: ['Completed', 'Reversal requested', 'Reversed'],
      default: 'Completed'
    },
    isReversalRecord: {
      type: Boolean,
      default: false
    },
    reversalOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Distribution',
      default: null
    },
    reversalReason: {
      type: String,
      trim: true,
      default: ''
    },
    reversalRequestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reversalRequestedAt: {
      type: Date,
      default: null
    },
    reversalDecidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reversalDecidedAt: {
      type: Date,
      default: null
    },
    reversalDecisionNote: {
      type: String,
      trim: true,
      default: ''
    },
    distributedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    distributedAt: {
      type: Date,
      default: Date.now
    },
    verificationMethod: {
      type: String,
      enum: ['none', 'fingerprint', 'officer_override'],
      default: 'none'
    },
    verificationOverrideBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    verificationOverrideByName: {
      type: String,
      trim: true,
      default: ''
    },
    verificationOverrideReason: {
      type: String,
      trim: true,
      default: ''
    },
    fingerprintVerificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FingerprintVerification',
      default: null
    }
  },
  {
    timestamps: true
  }
);

distributionSchema.index({ beneficiaryId: 1, distributedAt: -1 });
distributionSchema.index({ kebeleId: 1, periodKey: 1 });
distributionSchema.index({ periodKey: 1, collectorType: 1, normalizedCollectorId: 1 });
distributionSchema.index({ distributedAt: -1 });

module.exports = mongoose.model('Distribution', distributionSchema);
