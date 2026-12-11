const express = require('express');
const { z } = require('zod');
const validate = require('../middleware/validate');
const { register, login } = require('../controllers/auth.controller');

const router = express.Router();

// Normalizes (trim + lowercase) before the format check, matching how the
// User schema stores emails, so register and login look up the same value.
const email = z.string().trim().toLowerCase().email();

const registerSchema = z.object({
  email,
  password: z.string().min(8),
});

const loginSchema = z.object({
  email,
  password: z.string().nonempty(),
});

router.post('/register', validate(registerSchema), register);
router.post('/login', validate(loginSchema), login);

module.exports = router;
