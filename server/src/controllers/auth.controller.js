const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const SALT_ROUNDS = 10;

function signToken(userId) {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

function sendError(res, status, message) {
  return res.status(status).json({
    error: {
      message,
      details: null,
    },
  });
}

// Relies on the unique index on email rather than a check-then-create, which
// would race if two requests register the same address at the same time.
async function register(req, res, next) {
  try {
    const { email, password } = req.body;
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const user = await User.create({ email, passwordHash });

    return res.status(201).json({
      token: signToken(user._id),
      email: user.email,
    });
  } catch (err) {
    if (err.code === 11000) {
      return sendError(res, 409, 'Email already registered');
    }
    return next(err);
  }
}

// Unknown email and wrong password intentionally get the same response, so
// the endpoint can't be used to probe which addresses are registered.
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+passwordHash');
    const passwordMatches = user
      ? await bcrypt.compare(password, user.passwordHash)
      : false;

    if (!user || !passwordMatches) {
      return sendError(res, 401, 'Invalid credentials');
    }

    return res.json({
      token: signToken(user._id),
      email: user.email,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { register, login };
