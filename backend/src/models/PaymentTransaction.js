const mongoose = require('mongoose');

const paymentItemSnapshotSchema = new mongoose.Schema(
  {
    goodsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Goods',
      required: true
    },
    quantity: {
      type: Number,
      required: true,
      min: 0.01
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0
    }
  },
  { _id: false }
);

const paymentTransactionSchema = new mongoose.Schema(
  {
    reference: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    provider: {
      type: String,
      required: true,
      enum: ['TELEBIRR_SAMPLE', 'CBE_BIRR_SAMPLE', 'CHAPA_SAMPLE']
    },
    mode: {
      type: String,
      enum: ['SANDBOX_SAMPLE'],
      default: 'SANDBOX_SAMPLE'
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
      trim: true
    },
    items: {
      type: [paymentItemSnapshotSchema],
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: [0.01, 'Electronic payment amount must be greater than zero']
    },
    currency: {
      type: String,
      default: 'ETB'
    },
    payerAccountMasked: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: ['PENDING', 'AUTHORIZED', 'COMPLETED', 'FAILED', 'REFUNDED'],
      default: 'PENDING'
    },
    sampleOtpHint: {
      type: String,
      default: '123456'
    },
    gatewayTransactionId: {
      type: String,
      uppercase: true,
      trim: true,
      default: ''
    },
    failureReason: {
      type: String,
      trim: true,
      default: ''
    },
    distributionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Distribution',
      default: null
    },
    receiptNo: {
      type: String,
      uppercase: true,
      trim: true,
      default: ''
    },
    refundReference: {
      type: String,
      uppercase: true,
      trim: true,
      default: ''
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    authorizedAt: {
      type: Date,
      default: null
    },
    completedAt: {
      type: Date,
      default: null
    },
    refundedAt: {
      type: Date,
      default: null
    },
    expiresAt: {
      type: Date,
      required: true
    }
  },
  {
    timestamps: true
  }
);

paymentTransactionSchema.index({ kebeleId: 1, beneficiaryId: 1, createdAt: -1 });
paymentTransactionSchema.index({ status: 1, expiresAt: 1 });

module.exports = mongoose.model('PaymentTransaction', paymentTransactionSchema);
