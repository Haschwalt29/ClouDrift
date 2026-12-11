const mongoose = require('mongoose');

const billingRecordSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  upload: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Upload',
  },
  date: {
    type: Date,
    required: true,
  },
  service: {
    type: String,
    required: true,
  },
  usageType: {
    type: String,
  },
  cost: {
    type: Number,
    required: true,
    min: 0,
  },
  usageQuantity: {
    type: Number,
    default: 0,
  },
  team: {
    type: String,
  },
  environment: {
    type: String,
  },
});

billingRecordSchema.index({ user: 1, date: 1, service: 1 });

module.exports = mongoose.model('BillingRecord', billingRecordSchema);
