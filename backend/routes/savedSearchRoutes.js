// backend/routes/savedSearchRoutes.js
const express = require('express');
const controller = require('../controllers/savedSearchController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { jobsLimiter } = require('../middleware/rateLimiter');
const { createSavedSearchSchema, updateSavedSearchSchema } = require('../validators/savedSearchValidators');

const router = express.Router();

// Public: opened from an alert email, so there is no sign-in. The random token is the credential.
router.get('/unsubscribe', controller.unsubscribe);
router.post('/unsubscribe', controller.unsubscribe);

router.use(requireAuth);

// Ids are integers; anything else can't match a saved search, so it's a 404, not a database error.
router.param('id', (req, res, next, id) => (/^\d{1,9}$/.test(id) ? next() : res.status(404).json({ error: 'Saved search not found.' })));

router.get('/', controller.listSavedSearches);
// Creating one runs an Adzuna search to mark today's results as seen, so it shares the jobs limit.
router.post('/', jobsLimiter, validate(createSavedSearchSchema), controller.createSavedSearch);
router.patch('/:id', validate(updateSavedSearchSchema), controller.updateSavedSearch);
router.post('/:id/seen', controller.markSavedSearchSeen);
router.delete('/:id', controller.deleteSavedSearch);

module.exports = router;
