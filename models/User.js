const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const couponSchema = new mongoose.Schema({
  brand: {
    type: String,
    required: true,
  },
  brandName: {
    type: String,
    required: true,
  },
  title: {
    type: String,
    required: true,
  },
  code: {
    type: String,
    required: true,
  },
  dateEarned: {
    type: Date,
    default: Date.now,
  },
  expiry: {
    type: Date,
    required: true,
  },
  isRedeemed: {
    type: Boolean,
    default: false,
  },
  redeemedAt: {
    type: Date,
  },
});

const userSchema = new mongoose.Schema({
  phone: {
    type: String,
    required: true,
    unique: true,
  },
  name: {
    type: String,
    required: true,
  },
  email: {
    type: String,
    unique: true,
    sparse: true, // Allows null/undefined for backwards compatibility
  },
  password: {
    type: String,
  },
  wallet: {
    type: Map,
    of: Number,
    default: new Map(),
  },
  coupons: [couponSchema],
  globalXP: {
    type: Number,
    default: 0,
  },
  squadId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Squad',
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Hash password before saving
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) {
    return next();
  }
  
  if (this.password) {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
  }
  next();
});

module.exports = mongoose.model('User', userSchema);
