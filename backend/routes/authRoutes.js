// backend/routes/authRoutes.js
const express = require('express');
const authController = require('../controllers/authController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  registerSchema,
  loginSchema,
  verifyCodeSchema,
  requestCodeSchema,
  googleSchema,
  resetPasswordSchema,
} = require('../validators/authValidators');
const { authLimiter, emailCodeLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/register', authLimiter, validate(registerSchema), emailCodeLimiter, authController.register);
router.post('/register/verify', authLimiter, validate(verifyCodeSchema), authController.verifyRegistration);
router.post('/login', authLimiter, validate(loginSchema), authController.login);
router.post('/login/code', validate(requestCodeSchema), emailCodeLimiter, authController.requestLoginCode);
router.post('/login/code/verify', authLimiter, validate(verifyCodeSchema), authController.verifyLoginCode);
router.post('/google', authLimiter, validate(googleSchema), authController.googleSignIn);
router.post('/password/forgot', validate(requestCodeSchema), emailCodeLimiter, authController.forgotPassword);
router.post('/password/reset', authLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/logout', requireAuth, authController.logout);
router.get('/me', requireAuth, authController.me);

module.exports = router;
