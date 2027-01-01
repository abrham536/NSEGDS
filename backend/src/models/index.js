// Central Mongoose Model Registry
const Location = require('./Location');
const User = require('./User');
const Goods = require('./Goods');
const Inventory = require('./Inventory');
const StockLevel = require('./StockLevel');
const StockMovement = require('./StockMovement');
const StockCount = require('./StockCount');
const StockAdjustmentRequest = require('./StockAdjustmentRequest');
const SupplyOrder = require('./SupplyOrder');
const Beneficiary = require('./Beneficiary');
const QuotaRule = require('./QuotaRule');
const QuotaBalance = require('./QuotaBalance');
const Distribution = require('./Distribution');
const Notification = require('./Notification');
const AuditLog = require('./AuditLog');
const Counter = require('./Counter');
const Setting = require('./Setting');
const MonthlyAllocation = require('./MonthlyAllocation');
const PaymentTransaction = require('./PaymentTransaction');
const FingerprintVerification = require('./FingerprintVerification');

module.exports = {
  Location,
  User,
  Goods,
  Inventory,
  StockLevel,
  StockMovement,
  StockCount,
  StockAdjustmentRequest,
  SupplyOrder,
  Beneficiary,
  QuotaRule,
  QuotaBalance,
  Distribution,
  Notification,
  AuditLog,
  Counter,
  Setting,
  MonthlyAllocation,
  PaymentTransaction,
  FingerprintVerification
};
