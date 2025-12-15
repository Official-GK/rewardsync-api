require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const connectDB = require('./config/db');
const User = require('./models/User');
const Squad = require('./models/Squad');
const Transaction = require('./models/Transaction');
const verifyToken = require('./middleware/auth');
const authRoutes = require('./routes/auth');

const app = express();

// Middleware
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? process.env.FRONTEND_URL || '*' 
    : ['http://localhost:3000', 'http://localhost:3001'],
  credentials: true,
}));
app.use(express.json());

// Connect to MongoDB
connectDB();

// Auth Routes (Public)
app.use('/api/auth', authRoutes);

// HTTP Routes
app.get('/api/health', (req, res) => {
  res.json({ message: 'Server is running' });
});

// Authentication: Login or Signup with Phone Number
app.post('/api/auth/login', async (req, res) => {
  try {
    const { phone, name } = req.body;

    if (!phone) {
      return res.status(400).json({ success: false, error: 'Phone number is required' });
    }

    // Try to find existing user by phone
    let user = await User.findOne({ phone });

    // If user doesn't exist, create new user
    if (!user) {
      if (!name) {
        return res.status(400).json({ 
          success: false, 
          error: 'Name is required for new user registration' 
        });
      }

      user = new User({
        phone,
        name,
        wallet: new Map(),
        globalXP: 0,
      });
      await user.save();
      console.log(`✅ New user created: ${name} (${phone})`);
    }

    res.json({
      success: true,
      user: {
        userId: user._id,
        name: user.name,
        phone: user.phone,
        globalXP: user.globalXP,
        wallet: Object.fromEntries(user.wallet),
        squadId: user.squadId || null,
      },
    });
  } catch (error) {
    console.error('Auth error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get User by Phone Number (Protected)
app.get('/api/users/phone/:phone', verifyToken, async (req, res) => {
  try {
    const { phone } = req.params;
    
    const user = await User.findOne({ phone }).select('name phone globalXP wallet squadId');
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    res.json({
      success: true,
      user: {
        userId: user._id,
        name: user.name,
        phone: user.phone,
        globalXP: user.globalXP,
        wallet: Object.fromEntries(user.wallet),
        squadId: user.squadId,
      },
    });
  } catch (error) {
    console.error('Get user by phone error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Leaderboard: Get Top 5 Users by Global XP (Protected)
app.get('/api/leaderboard', verifyToken, async (req, res) => {
  try {
    const { brand } = req.query;

    if (brand && brand !== 'all') {
      // Brand-specific leaderboard
      const brandLower = brand.toLowerCase();
      const allUsers = await User.find().select('name globalXP wallet squadId');
      
      // Filter and sort by brand-specific points
      const usersWithBrandPoints = allUsers
        .map(user => ({
          userId: user._id,
          name: user.name,
          globalXP: user.globalXP,
          brandPoints: user.wallet.get(brandLower) || 0,
          wallet: Object.fromEntries(user.wallet),
          squadId: user.squadId,
        }))
        .filter(user => user.brandPoints > 0)
        .sort((a, b) => b.brandPoints - a.brandPoints)
        .slice(0, 10);

      const leaderboard = usersWithBrandPoints.map((user, index) => ({
        rank: index + 1,
        userId: user.userId,
        name: user.name,
        globalXP: user.globalXP,
        brandPoints: user.brandPoints,
        wallet: user.wallet,
        squadId: user.squadId,
      }));

      res.json({ success: true, leaderboard, brand });
    } else {
      // Global leaderboard (all brands combined)
      const topUsers = await User.find()
        .sort({ globalXP: -1 })
        .limit(10)
        .select('name globalXP wallet squadId');

      const leaderboard = topUsers.map((user, index) => ({
        rank: index + 1,
        userId: user._id,
        name: user.name,
        globalXP: user.globalXP,
        wallet: Object.fromEntries(user.wallet),
        squadId: user.squadId,
      }));

      res.json({ success: true, leaderboard });
    }
  } catch (error) {
    console.error('Leaderboard error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ===== SQUAD ROUTES =====

// Helper function to generate unique 6-character invite code
const generateInviteCode = () => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = 'SQ-';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
};

// Create Squad (Protected)
app.post('/api/squads/create', verifyToken, async (req, res) => {
  try {
    const { userId, squadName } = req.body;

    if (!userId || !squadName) {
      return res.status(400).json({ success: false, error: 'userId and squadName are required' });
    }

    // Check if user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    // Check if user is already in a squad
    if (user.squadId) {
      return res.status(400).json({ success: false, error: 'User is already in a squad' });
    }

    // Check if squad name already exists
    const existingSquad = await Squad.findOne({ name: squadName });
    if (existingSquad) {
      return res.status(400).json({ success: false, error: 'Squad name already exists. Please choose a different name.' });
    }

    // Generate unique invite code
    let inviteCode;
    let codeExists = true;
    while (codeExists) {
      inviteCode = generateInviteCode();
      const existing = await Squad.findOne({ inviteCode });
      codeExists = !!existing;
    }

    // Create new squad
    const squad = new Squad({
      name: squadName,
      inviteCode,
      leaderId: userId,
      members: [userId],
      createdBy: userId,
      totalXP: user.globalXP,
    });

    await squad.save();

    // Update user's squadId
    user.squadId = squad._id;
    await user.save();

    console.log(`✅ Squad created: ${squadName} (${inviteCode}) by ${user.name}`);

    res.json({
      success: true,
      squad: {
        squadId: squad._id,
        name: squad.name,
        inviteCode: squad.inviteCode,
        members: squad.members,
        createdBy: squad.createdBy,
      },
    });
  } catch (error) {
    console.error('Create squad error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Join Squad (Protected)
app.post('/api/squads/join', verifyToken, async (req, res) => {
  try {
    const { userId, inviteCode } = req.body;

    if (!userId || !inviteCode) {
      return res.status(400).json({ success: false, error: 'userId and inviteCode are required' });
    }

    // Check if user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    // Check if user is already in a squad
    if (user.squadId) {
      return res.status(400).json({ success: false, error: 'User is already in a squad' });
    }

    // Find squad by invite code
    const squad = await Squad.findOne({ inviteCode: inviteCode.toUpperCase() });
    if (!squad) {
      return res.status(404).json({ success: false, error: 'Invalid invite code' });
    }

    // Add user to squad members
    squad.members.push(userId);
    squad.totalXP += user.globalXP;
    await squad.save();

    // Update user's squadId
    user.squadId = squad._id;
    await user.save();

    console.log(`✅ ${user.name} joined squad: ${squad.name}`);

    res.json({
      success: true,
      squad: {
        squadId: squad._id,
        name: squad.name,
        inviteCode: squad.inviteCode,
        members: squad.members,
      },
    });
  } catch (error) {
    console.error('Join squad error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get All Squads for Leaderboard
app.get('/api/squads', verifyToken, async (req, res) => {
  try {
    const squads = await Squad.find()
      .select('name totalXP members inviteCode')
      .sort({ totalXP: -1 })
      .limit(10);

    res.json({ success: true, squads });
  } catch (error) {
    console.error('Get squads error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get Squad Dashboard with Leaderboard
app.get('/api/squads/:squadId/dashboard', verifyToken, async (req, res) => {
  try {
    const { squadId } = req.params;

    const squad = await Squad.findById(squadId).populate({
      path: 'members',
      select: 'name globalXP wallet',
    });

    if (!squad) {
      return res.status(404).json({ success: false, error: 'Squad not found' });
    }

    // Format members data
    const members = squad.members.map((member) => ({
      userId: member._id,
      name: member.name,
      globalXP: member.globalXP,
      wallet: Object.fromEntries(member.wallet),
    }));

    res.json({
      success: true,
      squad: {
        squadId: squad._id,
        name: squad.name,
        inviteCode: squad.inviteCode,
        leaderId: squad.leaderId,
        totalXP: squad.totalXP,
        currentGoal: squad.currentGoal,
        goalProgress: squad.goalProgress,
        activeMission: squad.activeMission || null,
        createdBy: squad.createdBy,
        members,
      },
    });
  } catch (error) {
    console.error('Get squad dashboard error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Update Squad Name (Only by squad leader/creator) (Protected)
app.put('/api/squads/:squadId/name', verifyToken, async (req, res) => {
  try {
    const { squadId } = req.params;
    const { userId, newName } = req.body;

    if (!userId || !newName) {
      return res.status(400).json({ success: false, error: 'userId and newName are required' });
    }

    const squad = await Squad.findById(squadId);
    if (!squad) {
      return res.status(404).json({ success: false, error: 'Squad not found' });
    }

    // Check if user is the squad leader
    if (squad.createdBy.toString() !== userId) {
      return res.status(403).json({ success: false, error: 'Only squad leader can update the name' });
    }

    // Check if new name already exists
    const existingSquad = await Squad.findOne({ name: newName, _id: { $ne: squadId } });
    if (existingSquad) {
      return res.status(400).json({ success: false, error: 'Squad name already exists. Please choose a different name.' });
    }

    squad.name = newName;
    await squad.save();

    console.log(`✅ Squad name updated to: ${newName}`);

    res.json({
      success: true,
      squad: {
        squadId: squad._id,
        name: squad.name,
        inviteCode: squad.inviteCode,
      },
    });
  } catch (error) {
    console.error('Update squad name error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ===== SQUAD MISSIONS =====

// Predefined Mission Configurations
const AVAILABLE_MISSIONS = [
  {
    id: 'starbucks_coffee_run',
    brand: 'starbucks',
    brandName: 'Starbucks',
    title: 'Squad Coffee Run',
    description: 'Collect 600 Stars together for a group coffee reward',
    targetPoints: 600,
    rewardUrl: 'https://www.starbucks.in/rewards',
  },
  {
    id: 'mcdonalds_family_meal',
    brand: 'mcdonalds',
    brandName: 'McDonald\'s',
    title: 'Family Meal Deal',
    description: 'Earn 1000 McPoints for a family meal combo',
    targetPoints: 1000,
    rewardUrl: 'https://www.mcdonalds.co.in/rewards',
  },
  {
    id: 'flipkart_shopping_spree',
    brand: 'flipkart',
    brandName: 'Flipkart',
    title: 'Shopping Squad',
    description: 'Collect 2000 SuperCoins for exclusive deals',
    targetPoints: 2000,
    rewardUrl: 'https://www.flipkart.com/supercoins',
  },
  {
    id: 'burgerking_feast',
    brand: 'burgerking',
    brandName: 'Burger King',
    title: 'King Size Feast',
    description: 'Gather 800 Crowns for a squad meal',
    targetPoints: 800,
    rewardUrl: 'https://www.burgerking.in/rewards',
  },
  {
    id: 'nykaa_beauty_bundle',
    brand: 'nykaa',
    brandName: 'Nykaa',
    title: 'Beauty Squad Bundle',
    description: 'Collect 1500 Reward Points for beauty products',
    targetPoints: 1500,
    rewardUrl: 'https://www.nykaa.com/rewards',
  },
];

// Get Available Missions
app.get('/api/missions/available', async (req, res) => {
  try {
    res.json({
      success: true,
      missions: AVAILABLE_MISSIONS,
    });
  } catch (error) {
    console.error('Get missions error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Set Squad Mission (Leader Only)
app.post('/api/squads/:squadId/set-mission', async (req, res) => {
  try {
    const { squadId } = req.params;
    const { userId, missionId } = req.body;

    if (!userId || !missionId) {
      return res.status(400).json({ success: false, error: 'userId and missionId are required' });
    }

    const squad = await Squad.findById(squadId);
    if (!squad) {
      return res.status(404).json({ success: false, error: 'Squad not found' });
    }

    // Check if user is the squad leader (use leaderId or fallback to createdBy for older squads)
    const squadLeaderId = (squad.leaderId || squad.createdBy).toString();
    if (squadLeaderId !== userId) {
      return res.status(403).json({ success: false, error: 'Only squad leader can set missions' });
    }

    // Find the mission configuration
    const missionConfig = AVAILABLE_MISSIONS.find(m => m.id === missionId);
    if (!missionConfig) {
      return res.status(404).json({ success: false, error: 'Mission not found' });
    }

    // Calculate initial progress from all squad members' existing wallets
    const allMembers = await User.find({ _id: { $in: squad.members } });
    const missionBrand = missionConfig.brand.toLowerCase();
    
    console.log(`\n🎯 ========== MISSION INITIALIZATION ==========`);
    console.log(`🎯 Mission Brand: ${missionBrand}`);
    console.log(`🎯 Squad Members: ${allMembers.length}`);
    
    let initialTotalPoints = 0;
    allMembers.forEach((member, index) => {
      console.log(`\n👤 Member ${index + 1}: ${member.name}`);
      console.log(`   Full Wallet:`, member.wallet);
      console.log(`   Wallet as Object:`, Object.fromEntries(member.wallet));
      
      const memberPoints = member.wallet.get(missionBrand) || 0;
      console.log(`   ${missionBrand} points:`, memberPoints);
      initialTotalPoints += memberPoints;
    });

    console.log(`\n🎯 TOTAL ${missionBrand} points: ${initialTotalPoints}`);
    console.log(`🎯 ============================================\n`);

    // Set the active mission
    squad.activeMission = {
      brand: missionConfig.brand,
      title: missionConfig.title,
      description: missionConfig.description,
      targetPoints: missionConfig.targetPoints,
      currentPoints: initialTotalPoints,
      rewardUrl: missionConfig.rewardUrl,
      status: 'active',
    };

    await squad.save();

    console.log(`🎯 Mission "${missionConfig.title}" set for squad: ${squad.name}`);
    console.log(`🎯 Initial currentPoints: ${squad.activeMission.currentPoints}`);
    console.log(`🎯 Full mission object:`, JSON.stringify(squad.activeMission, null, 2));

    // Emit squad mission update to all members
    io.emit('squad_mission_update', {
      squadId: squad._id,
      activeMission: squad.activeMission,
    });

    res.json({
      success: true,
      message: 'Mission activated successfully',
      squad: {
        squadId: squad._id,
        name: squad.name,
        activeMission: squad.activeMission,
      },
    });
  } catch (error) {
    console.error('Set mission error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get User Count (must be before :userId route)
app.get('/api/users/count', verifyToken, async (req, res) => {
  try {
    const count = await User.countDocuments();
    res.json({ success: true, count });
  } catch (error) {
    console.error('Get user count error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get User Transactions
app.get('/api/transactions/:userId', verifyToken, async (req, res) => {
  try {
    const { userId } = req.params;
    
    const transactions = await Transaction.find({ userId })
      .sort({ timestamp: -1 })
      .limit(20)
      .select('brand amount pointsAwarded timestamp gamificationEvents');
    
    res.json({
      success: true,
      transactions,
    });
  } catch (error) {
    console.error('Get transactions error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get User by ID: Fetch user wallet and XP data
app.get('/api/users/:userId', verifyToken, async (req, res) => {
  try {
    const { userId } = req.params;
    
    const user = await User.findById(userId).select('name globalXP wallet squadId coupons');
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    res.json({
      success: true,
      user: {
        userId: user._id,
        name: user.name,
        globalXP: user.globalXP,
        wallet: Object.fromEntries(user.wallet),
        squadId: user.squadId,
        coupons: user.coupons || [],
      },
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get coupons for a specific brand
app.get('/api/users/:userId/coupons/:brand', verifyToken, async (req, res) => {
  try {
    const { userId, brand } = req.params;
    
    const user = await User.findById(userId).select('coupons');
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const brandCoupons = user.coupons.filter(c => c.brand.toLowerCase() === brand.toLowerCase());
    
    res.json({
      success: true,
      coupons: brandCoupons,
    });
  } catch (error) {
    console.error('Get coupons error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Webhook: Process Transaction with Gamification Logic
app.post('/api/webhook/transaction', async (req, res) => {
  try {
    const { userId, phone, amount, brand, items, rewardType, couponDetails } = req.body;

    // Validate input
    if ((!userId && !phone) || !brand) {
      return res.status(400).json({ success: false, error: 'Missing required fields (userId or phone, brand)' });
    }

    // Find user by ID or phone
    let user;
    if (phone) {
      user = await User.findOne({ phone });
    } else {
      user = await User.findById(userId);
    }
    
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const actualUserId = user._id.toString();
    const brandLower = brand.toLowerCase();

    // ===== CHECK REWARD TYPE =====
    let pointsAwarded = 0;
    let couponAwarded = null;

    if (rewardType === 'coupon' && couponDetails) {
      // ===== COUPON MODE: Add coupon to user =====
      if (!couponDetails.title || !couponDetails.code) {
        return res.status(400).json({ success: false, error: 'Coupon title and code are required' });
      }

      // Generate expiry date (30 days from now by default)
      const expiryDate = couponDetails.expiry || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      const newCoupon = {
        brand: brandLower,
        brandName: couponDetails.brandName || brand,
        title: couponDetails.title,
        code: couponDetails.code,
        dateEarned: new Date(),
        expiry: expiryDate,
        isRedeemed: false,
      };

      user.coupons.push(newCoupon);
      couponAwarded = newCoupon;
      
      console.log(`🎟️ Coupon awarded to ${user.name}: ${couponDetails.title} (${couponDetails.code}) from ${couponDetails.brandName}`);
      
      // Still award some XP for getting a coupon (optional)
      const couponXP = 50;
      user.globalXP += couponXP;
      
    } else {
      // ===== POINTS MODE: Calculate points based on amount =====
      if (!amount) {
        return res.status(400).json({ success: false, error: 'Amount is required for points mode' });
      }

      // Brand-specific loyalty calculation formulas with MAX LIMITS
    
    switch(brandLower) {
      case 'starbucks':
        // Spend ₹100 = 2 Stars (₹50 per star) - Max 20 Stars per transaction
        pointsAwarded = Math.min(Math.floor(amount / 50), 20);
        break;
      
      case 'flipkart':
        // Spend ₹100 = 4 SuperCoins - Max 50 SuperCoins per order
        pointsAwarded = Math.min(Math.floor((amount / 100) * 4), 50);
        break;
      
      case 'mcdonalds':
        // Spend ₹100 = 100 Points (1 Point per Rupee) - Max 100 McPoints per order
        pointsAwarded = Math.min(Math.floor(amount * 1), 100);
        break;
      
      case 'burgerking':
        // Spend ₹100 = 10 Crowns - Max 50 Crowns per order
        pointsAwarded = Math.min(Math.floor(amount / 10), 50);
        break;
      
      case 'nykaa':
        // Spend ₹100 = 1 Point (High value points) - Max 10 Points per order
        pointsAwarded = Math.min(Math.floor(amount / 100), 10);
        break;
      
      case 'amazonpay':
        // 5% Cashback (Scratch Card simulation) - Max ₹100 cashback
        pointsAwarded = Math.min(Math.floor(amount * 0.05), 100);
        break;
      
      default:
        // Fallback for unknown brands - Max 100 points per transaction
        pointsAwarded = Math.min(Math.floor(amount / 10), 100);
        console.warn(`⚠️ Unknown brand: ${brand}, using default calculation`);
    }
    
      // Update wallet for specific brand
      user.wallet.set(brandLower, (user.wallet.get(brandLower) || 0) + pointsAwarded);
      
      // Add to global XP
      user.globalXP += pointsAwarded;
    }

    await user.save();

    // Create transaction record
    const transaction = new Transaction({
      userId: actualUserId,
      brand,
      amount: amount || 0,
      items: items || [],
      pointsAwarded,
      gamificationEvents: [],
    });

    // ===== STEP B: Loot Drop Logic (RNG) =====
    let lootDrop = null;
    
    // Brand-specific loot tables
    const brandLootTables = {
      starbucks: ['Free Drink', 'Bonus Stars', 'Free Pastry', '50% Off Next Visit'],
      flipkart: ['₹50 Voucher', 'Free Delivery', '10% Cashback', 'Mystery Gift'],
      mcdonalds: ['Free Fries', 'Free Burger', 'Free McFlurry', '₹100 Off'],
      burgerking: ['Free Whopper', 'Free Fries', 'Extra Crowns', '50% Discount'],
      nykaa: ['Free Sample', '₹200 Voucher', 'Free Shipping', 'Gift Set'],
      amazonpay: ['₹50 Cashback', '₹100 Cashback', 'Bonus Rewards', 'Double Cashback']
    };
    
    const lootTable = brandLootTables[brandLower] || ['Mystery Gift', 'Bonus Points', '50% Discount'];
    
    // ALWAYS trigger loot drop for every transaction
    lootDrop = lootTable[Math.floor(Math.random() * lootTable.length)];
    transaction.gamificationEvents.push('loot_drop');
    console.log(`🎁 Loot Drop TRIGGERED for ${user.name} at ${brand}: ${lootDrop}`);

    // ===== STEP C: Squad Logic =====
    let squadUpdate = null;
    let missionCompleted = false;
    if (user.squadId) {
      const squad = await Squad.findById(user.squadId);
      if (squad) {
        squad.totalXP += pointsAwarded;
        squad.goalProgress += pointsAwarded;
        
        // Update Active Mission Progress - Calculate total from ALL members
        if (squad.activeMission && squad.activeMission.status === 'active') {
          console.log(`\n🎯 ========== MISSION UPDATE ==========`);
          console.log(`🎯 Active Mission: ${squad.activeMission.brand}`);
          console.log(`🎯 Transaction Brand: ${brandLower}`);
          console.log(`🎯 Transaction Points: ${pointsAwarded}`);
          
          // Fetch all squad members and calculate total brand points
          const allMembers = await User.find({ _id: { $in: squad.members } });
          const missionBrand = squad.activeMission.brand.toLowerCase();
          
          let totalBrandPoints = 0;
          allMembers.forEach((member, index) => {
            console.log(`\n👤 Member ${index + 1}: ${member.name}`);
            console.log(`   Wallet Object:`, Object.fromEntries(member.wallet));
            const memberPoints = member.wallet.get(missionBrand) || 0;
            console.log(`   ${missionBrand} points: ${memberPoints}`);
            totalBrandPoints += memberPoints;
          });
          
          squad.activeMission.currentPoints = totalBrandPoints;
          console.log(`\n🎯 TOTAL ${missionBrand} points: ${totalBrandPoints}/${squad.activeMission.targetPoints}`);
          console.log(`🎯 ====================================\n`);
          
          // Check if mission is completed
          if (squad.activeMission.currentPoints >= squad.activeMission.targetPoints) {
            squad.activeMission.status = 'completed';
            missionCompleted = true;
            console.log(`🎯 Mission "${squad.activeMission.title}" COMPLETED for squad: ${squad.name}`);
          }
        }
        
        // Check if squad goal is achieved (legacy)
        let goalAchieved = false;
        if (squad.goalProgress >= squad.currentGoal) {
          goalAchieved = true;
          squad.status = 'completed';
          squad.goalProgress = 0; // Reset for next goal
        }
        
        await squad.save();
        transaction.gamificationEvents.push('squad_update');
        
        squadUpdate = {
          squadId: squad._id,
          squadName: squad.name,
          totalXP: squad.totalXP,
          goalProgress: squad.goalProgress,
          currentGoal: squad.currentGoal,
          goalAchieved,
          activeMission: squad.activeMission || null,
          missionCompleted,
        };
        
        console.log(`👥 Squad "${squad.name}" updated | XP: ${squad.totalXP}`);
      }
    }

    // Save transaction
    await transaction.save();

    // ===== STEP D: Real-Time Push via Socket.IO =====
    const updatePayload = {
      userId: actualUserId,
      userName: user.name,
      phone: user.phone,
      brand,
      pointsAwarded,
      wallet: Object.fromEntries(user.wallet),
      globalXP: user.globalXP,
      timestamp: new Date(),
    };

    // Emit wallet update
    const walletUpdateData = {
      userId: actualUserId.toString(),
      phone: user.phone,
      brand,
      pointsAwarded,
      newBalance: user.wallet.get(brand),
      wallet: Object.fromEntries(user.wallet),
      globalXP: user.globalXP,
    };
    console.log('📡 Emitting wallet_update:', walletUpdateData);
    io.emit('wallet_update', walletUpdateData);

    // Emit loot drop if triggered
    if (lootDrop) {
      const brandNames = {
        starbucks: 'Starbucks',
        flipkart: 'Flipkart',
        mcdonalds: 'McDonald\'s',
        burgerking: 'Burger King',
        nykaa: 'Nykaa',
        amazonpay: 'Amazon Pay'
      };
      
      const currencyNames = {
        starbucks: 'Stars',
        flipkart: 'SuperCoins',
        mcdonalds: 'McPoints',
        burgerking: 'Crowns',
        nykaa: 'Reward Points',
        amazonpay: 'Cashback'
      };
      
      const lootDropData = {
        userId: actualUserId.toString(),
        phone: user.phone,
        userName: user.name,
        brand: brandLower,
        brandName: brandNames[brandLower] || brand,
        reward: lootDrop,
        rewardType: rewardType || 'points',
        pointsAwarded: pointsAwarded,
        currencyName: currencyNames[brandLower] || 'Points',
        couponDetails: couponAwarded ? {
          brandName: couponAwarded.brandName,
          title: couponAwarded.title
        } : null,
        timestamp: new Date(),
      };
      console.log('🎁 Emitting loot_drop:', lootDropData);
      io.emit('loot_drop', lootDropData);
    }

    // Emit squad update if user is in squad
    if (squadUpdate) {
      io.emit('squad_update', squadUpdate);
    }

    // ===== STEP E: Emit Leaderboard Update =====
    const topUsers = await User.find()
      .sort({ globalXP: -1 })
      .limit(5)
      .select('name globalXP wallet squadId');

    const leaderboard = topUsers.map((u, idx) => ({
      rank: idx + 1,
      userId: u._id,
      name: u.name,
      globalXP: u.globalXP,
      wallet: Object.fromEntries(u.wallet),
      squadId: u.squadId,
      isCurrentUser: u._id.toString() === userId,
    }));

    io.emit('leaderboard_update', {
      leaderboard,
      lastUpdatedBy: user.name,
      timestamp: new Date(),
    });

    res.json({
      success: true,
      message: 'Transaction processed successfully',
      data: {
        user: updatePayload,
        lootDrop,
        couponAwarded,
        rewardType: rewardType || 'points',
        squadUpdate,
        transaction: transaction._id,
        leaderboard,
      },
    });
  } catch (error) {
    console.error('Transaction webhook error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Socket.IO Setup
const server = require('http').createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.NODE_ENV === 'production' 
      ? process.env.FRONTEND_URL || '*' 
      : ['http://localhost:3000', 'http://localhost:3001'],
    credentials: true,
  },
});

module.exports = io;

// Socket.IO Connection Handlers
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });

  // Listen for client events
  socket.on('user-join-squad', (data) => {
    console.log('User joined squad:', data);
    io.emit('squad-update', data);
  });

  socket.on('pvp-event', (data) => {
    console.log('PvP event:', data);
    io.emit('gamification-update', data);
  });
});

// Start Server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`RewardSync Server running on port ${PORT}`);
});
