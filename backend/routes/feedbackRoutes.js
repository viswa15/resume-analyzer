// backend/routes/feedbackRoutes.js
const express = require('express');
const { z } = require('zod');
const controller = require('../controllers/feedbackController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { feedbackLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

const rating = z.coerce.number().int().min(1, 'Pick a rating from 1 to 5.').max(5, 'Pick a rating from 1 to 5.');
const comment = z.string().trim().max(2000, 'Please keep it under 2000 characters.').optional();

const submitSchema = z.object({
  rating,
  comment,
  page: z.string().trim().max(200).optional(),
  source: z.enum(['menu', 'prompt']).default('menu'),
});
const emailSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{48}$/, 'This feedback link is not valid.'),
  rating,
  comment,
  id: z.coerce.number().int().positive().optional(),
});

// Public: opened from the reminder email, so there is no sign-in. The random token is the credential.
router.post('/email', feedbackLimiter, validate(emailSchema), controller.submitFromEmail);
router.get('/unsubscribe', controller.unsubscribe);
router.post('/unsubscribe', controller.unsubscribe);

router.use(requireAuth);

router.get('/status', controller.getStatus);
router.post('/', feedbackLimiter, validate(submitSchema), controller.submit);
router.post('/prompt/dismiss', controller.dismissPrompt);

module.exports = router;
