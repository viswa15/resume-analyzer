// backend/routes/voiceRoutes.js
const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const voiceController = require('../controllers/voiceController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const aiQuota = require('../middleware/aiQuota');
const { voiceLimiter } = require('../middleware/rateLimiter');
const ApiError = require('../utils/ApiError');
const { MAX_SPEECH_CHARS } = require('../services/voiceService');

const router = express.Router();

// Recordings are short spoken questions; 10 MB is several minutes of webm/opus.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^(audio|video)\/(webm|ogg|mp4|mpeg|wav|x-wav|aac|x-m4a|m4a)\b/.test(file.mimetype)) cb(null, true);
    else cb(new ApiError(415, 'Unsupported audio format.'), false);
  },
});

const speakSchema = z.object({
  text: z.string().trim().min(1, 'Nothing to read aloud.').max(MAX_SPEECH_CHARS * 4, 'That text is too long to read aloud.'),
});

router.use(requireAuth);

router.get('/status', voiceController.getStatus);
router.post('/transcribe', voiceLimiter, aiQuota('voiceTranscribe', 'voice'), upload.single('audio'), voiceController.transcribe);
router.post('/speak', voiceLimiter, validate(speakSchema), aiQuota('voiceSpeak', 'voice'), voiceController.speak);
// Each navigator conversation counts as one voice action; the agent caps its length.
router.post('/agent/session', voiceLimiter, aiQuota('voiceAgent', 'voice'), voiceController.startAgentSession);

module.exports = router;
