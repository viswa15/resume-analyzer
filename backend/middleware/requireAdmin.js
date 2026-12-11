// backend/middleware/requireAdmin.js
// Allows only accounts listed in ADMIN_EMAILS. Runs after requireAuth.
const ApiError = require('../utils/ApiError');
const { isAdminEmail } = require('../services/usageService');

const requireAdmin = (req, res, next) =>
  isAdminEmail(req.user?.email) ? next() : next(new ApiError(403, 'This page is only for the site owner.'));

module.exports = requireAdmin;
