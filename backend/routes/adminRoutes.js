// backend/routes/adminRoutes.js
const express = require('express');
const adminController = require('../controllers/adminController');
const requireAuth = require('../middleware/auth');
const requireAdmin = require('../middleware/requireAdmin');

const router = express.Router();
router.use(requireAuth, requireAdmin);

router.get('/stats', adminController.stats);
router.get('/users/:id', adminController.userDetail);

module.exports = router;
