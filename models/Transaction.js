const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    brand: {
      type: String,
      required: true,
      // e.g., "starbucks", "flipkart", "amazon"
    },
    amount: {
      type: Number,
      required: true,
      // Transaction amount in currency
    },
    items: [
      {
        name: String,
        quantity: Number,
        price: Number,
      },
    ],
    pointsAwarded: {
      type: Number,
      default: 0,
    },
    gamificationEvents: [
      {
        type: String,
        // e.g., "loot_drop", "pvp_bonus", "squad_goal_progress"
      },
    ],
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Transaction', transactionSchema);
