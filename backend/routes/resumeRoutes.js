// backend/routes/resumeRoutes.js
const express = require('express');
const multer = require('multer');
const resumeController = require('../controllers/resumeController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { jdMatchSchema, chatSchema, rewriteSchema, coverLetterSchema, atsSchema, tailorSchema, tailoredDocumentSchema } = require('../validators/resumeValidators');
const { uploadLimiter, aiLimiter, jobsLimiter, exportLimiter } = require('../middleware/rateLimiter');
const { detectFormat } = require('../services/documentParser');
const ApiError = require('../utils/ApiError');
const aiQuota = require('../middleware/aiQuota');

const router = express.Router();

// Configure multer for file uploads.
// We use memoryStorage to temporarily hold the file in memory as a Buffer.
// This is efficient for passing it directly to the PDF/DOCX parser without writing to disk.
const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB file size limit
  },
  fileFilter: (req, file, cb) => {
    if (detectFormat(file.mimetype, file.originalname)) {
      cb(null, true);
    } else {
      cb(new ApiError(415, 'Invalid file type. Please upload a PDF or DOCX file.'), false);
    }
  },
});

// Every resume route requires a signed-in user; resumes are always scoped to their owner.
router.use(requireAuth);

router.post('/upload', uploadLimiter, aiQuota('analysis'), upload.single('resume'), resumeController.uploadResume);
router.get('/', resumeController.getAllResumes);
// Before '/:id' so 'search' isn't read as a resume id.
router.get('/search', aiLimiter, resumeController.searchResumesByContent);
router.post('/rewrite', aiLimiter, validate(rewriteSchema), aiQuota('rewrite'), resumeController.rewriteBullet);
router.get('/:id', resumeController.getResumeById);
router.delete('/:id', resumeController.deleteResume);
router.post('/:id/match', aiLimiter, validate(jdMatchSchema), aiQuota('jdMatch'), resumeController.matchJobDescription);
router.post('/:id/tailor', aiLimiter, validate(tailorSchema), aiQuota('tailor'), resumeController.tailorResumeForJob);
router.post('/:id/tailor/pdf', exportLimiter, validate(tailoredDocumentSchema), resumeController.downloadTailoredPdf);
router.post('/:id/ats', validate(atsSchema), resumeController.checkAts);
router.get('/:id/chat', resumeController.getChatHistory);
router.post('/:id/chat/stream', aiLimiter, validate(chatSchema), aiQuota('chat'), resumeController.streamChatMessage);
router.post('/:id/chat', aiLimiter, validate(chatSchema), aiQuota('chat'), resumeController.postChatMessage);
router.get('/:id/jobs', jobsLimiter, resumeController.searchJobsForResume);
router.post('/:id/cover-letter', aiLimiter, validate(coverLetterSchema), aiQuota('coverLetter'), resumeController.generateResumeCoverLetter);

module.exports = router;
