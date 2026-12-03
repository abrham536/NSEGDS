const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    category: {
      type: String,
      enum: ['workflow', 'alert'],
      default: 'workflow'
    },
    type: {
      type: String,
      required: true
    },
    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      default: null
    },
    goodsId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Goods',
      default: null
    },
    message: {
      type: String,
      required: true
    },
    refType: {
      type: String,
      default: ''
    },
    refId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },
    alertDateKey: {
      type: String,
      default: ''
    },
    isRead: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, type: 1, refId: 1, alertDateKey: 1 });
notificationSchema.index({ category: 1, locationId: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
