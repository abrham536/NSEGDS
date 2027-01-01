const mongoose = require('mongoose');

const tierSchema = new mongoose.Schema(
  {
    minMembers: { type: Number, required: true, min: 1 },
    maxMembers: { type: Number, default: null },
    quantity: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const woredaOverrideSchema = new mongoose.Schema(
  {
    woredaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    reason: { type: String, required: true, trim: true },
    familyTiers: { type: [tierSchema], default: [] },
    shortageTiers: { type: [tierSchema], default: [] },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const quotaRuleSchema = new mongoose.Schema(
  {
    goodsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Goods',
      required: true,
      unique: true
    },
    quantityPerPerson: {
      type: Number,
      required: [true, 'Quantity per person is required'],
      min: [0.1, 'Quantity must be positive']
    },
    minPerHousehold: {
      type: Number,
      default: 0,
      min: [0, 'Minimum quantity per household cannot be negative']
    },
    maxPerHousehold: {
      type: Number,
      required: [true, 'Maximum quantity per household is required'],
      min: [0.1, 'Max quantity must be positive']
    },
    useFamilyTiers: {
      type: Boolean,
      default: false
    },
    shortageMode: {
      type: Boolean,
      default: false
    },
    familyTiers: {
      type: [tierSchema],
      default: []
    },
    shortageTiers: {
      type: [tierSchema],
      default: []
    },
    woredaOverrides: {
      type: [woredaOverrideSchema],
      default: []
    },
    periodType: {
      type: String,
      enum: ['monthly'],
      default: 'monthly'
    },
    active: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('QuotaRule', quotaRuleSchema);
