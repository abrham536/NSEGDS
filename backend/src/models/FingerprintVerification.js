const mongoose = require('mongoose');

const fingerprintVerificationSchema = new mongoose.Schema(
  {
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
    distributerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    distributerName: {
      type: String,
      trim: true,
      default: ''
    },
    collectorType: {
      type: String,
      enum: ['HEAD', 'PROXY'],
      required: true,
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
    status: {
      type: String,
      enum: ['matched', 'failed', 'overridden'],
      required: true
    },
    overrideBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    overrideByName: {
      type: String,
      trim: true,
      default: ''
    },
    overrideReason: {
      type: String,
      trim: true,
      default: ''
    },
    used: {
      type: Boolean,
      default: false
    },
    usedAt: {
      type: Date,
      default: null
    },
    distributionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Distribution',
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

fingerprintVerificationSchema.index({
  beneficiaryId: 1,
  distributerId: 1,
  collectorType: 1,
  status: 1,
  used: 1,
  expiresAt: 1
});
fingerprintVerificationSchema.index({ kebeleId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('FingerprintVerification', fingerprintVerificationSchema);
