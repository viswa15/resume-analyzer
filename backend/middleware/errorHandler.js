// backend/middleware/errorHandler.js
const Sentry = require('@sentry/node');
const logger = require('../utils/logger');

// Centralized error handler. Any error passed to next(err) anywhere in the
// app (including from asyncHandler-wrapped controllers) ends up here.
const errorHandler = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  // multer upload errors (file too large, wrong field name) are client mistakes, not 500s.
  if (err.name === 'MulterError') {
    err.statusCode = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    if (err.code === 'LIMIT_FILE_SIZE') err.message = 'This file is over 5MB. Please upload a smaller file.';
  }
  const statusCode = err.statusCode || 500;
  // The real reason, for the usage log on the admin page (aiQuota reads it).
  if (res.locals) res.locals.errorMessage = err.message;

  if (statusCode >= 500) {
    // Full detail (name/status/stack) goes to the log so the real cause of a
    // 500 is always recoverable from backend/logs/error.log, even though the
    // client only ever sees the generic message below.
    logger.error(err.message, {
      stack: err.stack,
      name: err.name,
      status: err.status,
      method: req.method,
      path: req.originalUrl,
    });
    // Server faults only; 4xx are the user's input, not bugs. The user is
    // identified by id only, never by email, to keep personal data out.
    Sentry.captureException(err, {
      user: req.user ? { id: String(req.user.id) } : undefined,
      tags: { method: req.method, route: req.route?.path || req.originalUrl.split('?')[0] },
    });
  } else {
    logger.warn(err.message, { method: req.method, path: req.originalUrl });
  }

  res.status(statusCode).json({
    error: statusCode >= 500 ? 'Something went wrong!' : err.message,
    ...(err.details ? { details: err.details } : {}),
  });
};

module.exports = errorHandler;
