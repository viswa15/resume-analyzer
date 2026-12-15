// backend/routes/internalRoutes.js
// Endpoints for scheduled jobs, protected by CRON_SECRET rather than a user sign-in.
const express = require('express');
const { runAlerts } = require('../controllers/savedSearchController');
const { runReminders } = require('../controllers/feedbackController');

const router = express.Router();

router.post('/job-alerts/run', runAlerts);
router.post('/feedback-reminders/run', runReminders);

module.exports = router;
