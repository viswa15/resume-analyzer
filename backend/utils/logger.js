// backend/utils/logger.js
const path = require('path');
const fs = require('fs');
const winston = require('winston');

const logsDir = path.join(__dirname, '..', 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'resume-analyzer-backend' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          delete meta.service;
          const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
          return `${timestamp} [${level}] ${message}${metaStr}`;
        })
      ),
    }),
    // Persisted to disk (not just the terminal) so failures - especially
    // ones during load/stress testing - can be inspected after the fact.
    new winston.transports.File({
      filename: path.join(logsDir, 'error.log'),
      level: 'error',
      maxsize: 5 * 1024 * 1024,
      maxFiles: 3,
    }),
    new winston.transports.File({
      filename: path.join(logsDir, 'combined.log'),
      maxsize: 5 * 1024 * 1024,
      maxFiles: 3,
    }),
  ],
});

// Better Stack: ship every log line to a searchable dashboard when a source
// token is configured. Without one (local runs, tests) nothing is sent.
// Logs are batched and sent in the background, so this never slows a request.
if (process.env.BETTERSTACK_SOURCE_TOKEN) {
  const { Logtail } = require('@logtail/node');
  const { LogtailTransport } = require('@logtail/winston');
  const host = process.env.BETTERSTACK_INGESTING_HOST;
  const logtail = new Logtail(process.env.BETTERSTACK_SOURCE_TOKEN, host ? { endpoint: `https://${host}` } : {});
  logger.add(new LogtailTransport(logtail));
  logger.logtail = logtail; // so shutdown code can flush pending lines
}

module.exports = logger;
