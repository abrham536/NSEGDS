const mongoose = require('mongoose');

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
    familyTiers: {
      type: [
        {
          minMembers: { type: Number, required: true, min: 1 },
          maxMembers: { type: Number, default: null },
          quantity: { type: Number, required: true, min: 0 }
        }
      ],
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
