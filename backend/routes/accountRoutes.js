// backend/routes/accountRoutes.js
const express = require('express');
const accountController = require('../controllers/accountController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authLimiter, exportLimiter } = require('../middleware/rateLimiter');
const { changePasswordSchema, updateProfileSchema, deleteAccountSchema } = require('../validators/authValidators');

const router = express.Router();
router.use(requireAuth);

router.get('/', accountController.getAccount);
router.patch('/', validate(updateProfileSchema), accountController.updateProfile);
router.post('/password', authLimiter, validate(changePasswordSchema), accountController.changePassword);
router.get('/export', exportLimiter, accountController.exportData);
router.delete('/', authLimiter, validate(deleteAccountSchema), accountController.deleteAccount);

module.exports = router;
