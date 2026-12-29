const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('./Location'); // Ensure Location schema is registered for populate('locationId')

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true
    },
    username: {
      type: String,
      required: [true, 'Username is required'],
      unique: true,
      lowercase: true,
      trim: true
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: ''
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required']
    },
    phone: {
      type: String,
      trim: true,
      default: ''
    },
    role: {
      type: String,
      required: true,
      enum: [
        'admin',
        'zone_officer',
        'woreda_officer',
        'kebele_officer',
        'distributer',
        'SYSTEM_ADMIN',
        'ZONE_EXPERT',
        'WOREDA_OFFICER',
        'KEBELE_OFFICER',
        'STOREKEEPER',
        'store_manager'
      ]
    },
    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      default: null
    },
    assignedGots: {
      type: [String],
      default: []
    },
    language: {
      type: String,
      enum: ['en', 'am'],
      default: 'en'
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active'
    },
    mustChangePassword: {
      type: Boolean,
      default: false
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

userSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: 'string', $gt: '' } }
  }
);

userSchema.methods.comparePassword = async function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.passwordHash);
};

userSchema.statics.hashPassword = async function (password) {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
};

module.exports = mongoose.model('User', userSchema);
