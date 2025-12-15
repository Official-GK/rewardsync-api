const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// @route   POST /api/auth/register
// @desc    Register new user with phone number
// @access  Public
router.post('/register', async (req, res) => {
  try {
    const { name, phone, password } = req.body;

    // Validation
    if (!name || !phone || !password) {
      return res.status(400).json({ 
        success: false, 
        error: 'Please provide name, phone number, and password' 
      });
    }

    // Check if user already exists
    let user = await User.findOne({ phone });
    if (user) {
      return res.status(400).json({ 
        success: false, 
        error: 'User already exists with this phone number' 
      });
    }

    // Create new user (password will be hashed by pre-save hook)
    user = new User({
      name,
      phone,
      password,
    });

    await user.save();

    // Create JWT payload
    const payload = {
      userId: user._id,
      phone: user.phone,
      name: user.name,
    };

    // Sign token
    const token = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: '30d', // Token expires in 30 days
    });

    res.json({
      success: true,
      token,
      user: {
        userId: user._id,
        name: user.name,
        phone: user.phone,
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ success: false, error: 'Server error during registration' });
  }
});

// @route   POST /api/auth/login
// @desc    Login user with phone number
// @access  Public
router.post('/login', async (req, res) => {
  try {
    const { phone, password } = req.body;

    // Validation
    if (!phone || !password) {
      return res.status(400).json({ 
        success: false, 
        error: 'Please provide phone number and password' 
      });
    }

    // Check if user exists
    const user = await User.findOne({ phone });
    if (!user) {
      return res.status(400).json({ 
        success: false, 
        error: 'Invalid credentials' 
      });
    }

    // Check if user has a password (backwards compatibility)
    if (!user.password) {
      return res.status(400).json({ 
        success: false, 
        error: 'Please register with a password first' 
      });
    }

    // Verify password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ 
        success: false, 
        error: 'Invalid credentials' 
      });
    }

    // Create JWT payload
    const payload = {
      userId: user._id,
      phone: user.phone,
      name: user.name,
    };

    // Sign token
    const token = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: '30d',
    });

    res.json({
      success: true,
      token,
      user: {
        userId: user._id,
        name: user.name,
        phone: user.phone,
        globalXP: user.globalXP,
        squadId: user.squadId,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, error: 'Server error during login' });
  }
});

// @route   GET /api/auth/me
// @desc    Get current user info
// @access  Private
router.get('/me', async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-password');
    res.json({ success: true, user });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ success: false, error: 'Server error' });
  }
});

module.exports = router;
