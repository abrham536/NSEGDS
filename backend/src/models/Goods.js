const mongoose = require('mongoose');

const goodsSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Goods name is required'],
      trim: true
    },
    nameAm: {
      type: String,
      trim: true,
      default: ''
    },
    category: {
      type: String,
      required: true,
      trim: true,
      default: 'Essential'
    },
    unit: {
      type: String,
      required: true,
      enum: ['kg', 'liter', 'piece', 'quintal']
    },
    priceCeiling: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Price ceiling cannot be negative']
    },
    defaultQuotaPerPerson: {
      type: Number,
      default: 2,
      min: 0
    },
    defaultMinPerHousehold: {
      type: Number,
      default: 0,
      min: 0
    },
    defaultMaxPerHousehold: {
      type: Number,
      default: 10,
      min: 0
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active'
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('Goods', goodsSchema);
