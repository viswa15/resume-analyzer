// backend/server.js
// Must stay the first require: Sentry has to load before express does.
const Sentry = require('./instrument');
const app = require('./app');
const { assertEnv, port } = require('./config/env');
const logger = require('./utils/logger');
const { isConfigured: isVoiceConfigured, isAgentConfigured } = require('./services/voiceService');

try {
  assertEnv();
} catch (err) {
  logger.error(err.message);
  process.exit(1);
}

app.listen(port, () => {
  logger.info(`🚀 Server is running on http://localhost:${port}`);
  logger.info(`Voice chat: ${isVoiceConfigured() ? 'on' : 'off (ELEVENLABS_API_KEY not set)'}`);
  logger.info(`Voice navigator: ${isAgentConfigured() ? 'on' : 'off (needs ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID)'}`);
  logger.info(`Monitoring: Sentry ${process.env.SENTRY_DSN ? 'on' : 'off'}, Better Stack logs ${process.env.BETTERSTACK_SOURCE_TOKEN ? 'on' : 'off'}`);
});

// Render sends SIGTERM before replacing an instance on deploy. Send any
// buffered logs and error reports first so the last lines aren't lost.
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, flushing logs and shutting down');
  await Promise.allSettled([logger.logtail?.flush(), Sentry.close(2000)]);
  process.exit(0);
});
