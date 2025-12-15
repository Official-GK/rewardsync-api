const mongoose = require('mongoose');

const activeMissionSchema = new mongoose.Schema({
  brand: {
    type: String,
    required: true,
  },
  title: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    required: true,
  },
  targetPoints: {
    type: Number,
    required: true,
  },
  currentPoints: {
    type: Number,
    default: 0,
  },
  rewardUrl: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: ['active', 'completed'],
    default: 'active',
  },
}, { _id: false });

const squadSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    inviteCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    leaderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
    },
    members: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    totalXP: {
      type: Number,
      default: 0,
    },
    currentGoal: {
      type: Number,
      default: 1000,
      // Target XP to achieve for squad goal (legacy, kept for compatibility)
    },
    goalProgress: {
      type: Number,
      default: 0,
      // Current XP towards goal (legacy, kept for compatibility)
    },
    activeMission: activeMissionSchema,
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: ['active', 'completed', 'failed'],
      default: 'active',
    },
  },
  {
    timestamps: true,
  }
);

// Add index for faster inviteCode lookups
squadSchema.index({ inviteCode: 1 });

module.exports = mongoose.model('Squad', squadSchema);
