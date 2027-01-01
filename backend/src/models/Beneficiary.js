const mongoose = require('mongoose');

const familyMemberSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Dependent name is required'],
      trim: true
    },
    relationship: {
      type: String,
      required: true,
      enum: ['Spouse', 'Child', 'Parent', 'Sibling', 'Other'],
      default: 'Child'
    },
    faydaOrBirthId: {
      type: String,
      required: [
        function () {
          return !this.idExempt;
        },
        'Fayda ID or Birth Certificate ID is required unless exempt'
      ],
      trim: true,
      uppercase: true,
      default: undefined
    },
    idExempt: {
      type: Boolean,
      default: false
    },
    idExemptReason: {
      type: String,
      enum: [
        '',
        'UNDERAGE_NO_ID',
        'BIRTH_CERTIFICATE_PENDING',
        'ELDERLY_UNABLE',
        'DISABILITY_UNABLE',
        'OTHER_SPECIAL_CASE'
      ],
      default: ''
    },
    age: {
      type: Number,
      default: 0,
      min: 0
    },
    dateOfBirth: {
      type: Date,
      default: null
    },
    gender: {
      type: String,
      enum: ['male', 'female'],
      default: 'male'
    },
    status: {
      type: String,
      enum: ['active', 'removed'],
      default: 'active'
    },
    removedReason: {
      type: String,
      trim: true,
      default: ''
    },
    removedAt: {
      type: Date,
      default: null
    }
  },
  { _id: true }
);

const transferHistorySchema = new mongoose.Schema(
  {
    fromKebeleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true
    },
    toKebeleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true
    },
    requestDate: {
      type: Date,
      default: Date.now
    },
    approvedDate: {
      type: Date,
      default: null
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending'
    },
    reason: {
      type: String,
      default: ''
    }
  },
  { _id: true }
);

const beneficiarySchema = new mongoose.Schema(
  {
    rationCardId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      uppercase: true
    },
    faydaId: {
      type: String,
      trim: true,
      uppercase: true
    },
    normalizedId: {
      type: String,
      trim: true,
      uppercase: true
    },
    headName: {
      type: String,
      required: [true, 'Household head name is required'],
      trim: true
    },
    gender: {
      type: String,
      required: true,
      enum: ['male', 'female']
    },
    maritalStatus: {
      type: String,
      enum: ['Single', 'Married', 'Divorced', 'Widowed'],
      default: 'Married'
    },
    idType: {
      type: String,
      required: true,
      enum: ['fayda', 'kebele'],
      default: 'fayda'
    },
    idNumber: {
      type: String,
      required: [true, 'National or Kebele ID number is required'],
      trim: true,
      uppercase: true
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true
    },
    got: {
      type: String,
      trim: true,
      default: 'Got 01 (መሀል ሰፈር)'
    },
    houseNumber: {
      type: String,
      trim: true,
      default: ''
    },
    address: {
      type: String,
      trim: true,
      default: ''
    },
    kebeleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true
    },
    issuingKebeleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      default: null
    },
    woredaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true
    },
    familyMembers: {
      type: [familyMemberSchema],
      default: []
    },
    familySize: {
      type: Number,
      required: true,
      min: [1, 'Family size must be at least 1'],
      default: 1
    },
    status: {
      type: String,
      enum: ['registered', 'verified', 'returned', 'suspended', 'transferred'],
      default: 'registered'
    },
    returnReason: {
      type: String,
      trim: true,
      default: ''
    },
    returnedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    returnedAt: {
      type: Date,
      default: null
    },
    transferHistory: {
      type: [transferHistorySchema],
      default: []
    },
    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    verifiedAt: {
      type: Date,
      default: null
    },
    suspendReason: {
      type: String,
      default: ''
    },
    // Simulated Fingerprint Verification (hash only; no real biometrics)
    fingerprintSimulation: {
      headHash: { type: String, default: '', select: false },
      headEnrolledAt: { type: Date, default: null },
      headEnrolledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      headEnrolledByName: { type: String, trim: true, default: '' },
      proxyHash: { type: String, default: '', select: false },
      proxyName: { type: String, trim: true, default: '' },
      proxyIdNumber: { type: String, trim: true, uppercase: true, default: '' },
      proxyEnrolledAt: { type: Date, default: null },
      proxyEnrolledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      proxyEnrolledByName: { type: String, trim: true, default: '' },
      consecutiveFailures: { type: Number, default: 0 },
      lockoutUntil: { type: Date, default: null }
    }
  },
  {
    timestamps: true
  }
);

beneficiarySchema.pre('save', function (next) {
  const primary = this.faydaId || this.idNumber;
  if (primary) {
    this.normalizedId = String(primary).replace(/[^A-Z0-9]/gi, '').toUpperCase();
  }
  if (!this.issuingKebeleId && this.kebeleId) {
    this.issuingKebeleId = this.kebeleId;
  }
  next();
});

beneficiarySchema.index(
  { faydaId: 1 },
  {
    unique: true,
    partialFilterExpression: { idType: 'fayda', faydaId: { $type: 'string' } }
  }
);
beneficiarySchema.index(
  { normalizedId: 1 },
  {
    unique: true,
    partialFilterExpression: { idType: 'fayda', normalizedId: { $type: 'string' } }
  }
);
beneficiarySchema.index(
  { idType: 1, normalizedId: 1, issuingKebeleId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idType: 'kebele',
      normalizedId: { $type: 'string' },
      issuingKebeleId: { $type: 'objectId' }
    }
  }
);
beneficiarySchema.index({ 'familyMembers.faydaOrBirthId': 1 }, { sparse: true });
beneficiarySchema.index({ kebeleId: 1, headName: 1, phone: 1 });
beneficiarySchema.index({ headName: 1, phone: 1 });
beneficiarySchema.index({ phone: 1 }, { unique: true, sparse: true });
beneficiarySchema.index({ woredaId: 1, status: 1 });
beneficiarySchema.index({ got: 1, kebeleId: 1 });

module.exports = mongoose.model('Beneficiary', beneficiarySchema);
