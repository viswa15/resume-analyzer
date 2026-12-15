// backend/controllers/voiceController.js
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const voice = require('../services/voiceService');

/** Tells the app whether to show the voice controls. */
const getStatus = (req, res) => {
  res.status(200).json({ enabled: voice.isConfigured(), agentEnabled: voice.isAgentConfigured() });
};

/** Transcribes an uploaded recording (multipart field "audio"). */
const transcribe = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No recording received. Please try again.');
  const text = await voice.transcribeAudio(req.file);
  if (!text) throw new ApiError(422, "We didn't catch anything. Try speaking a little closer to the mic.");
  res.status(200).json({ text });
});

/** Reads text aloud; responds with MP3 audio. */
const speak = asyncHandler(async (req, res) => {
  const audio = await voice.synthesizeSpeech(req.body.text);
  res.status(200).set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' }).send(audio);
});

/** Starts a voice navigator session: returns a one-time conversation token. */
const startAgentSession = asyncHandler(async (req, res) => {
  const conversationToken = await voice.getAgentConversationToken();
  res.status(200).set('Cache-Control', 'no-store').json({ conversationToken });
});

module.exports = { getStatus, transcribe, speak, startAgentSession };
