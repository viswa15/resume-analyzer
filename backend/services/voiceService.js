// backend/services/voiceService.js
// Speech-to-text and text-to-speech through the ElevenLabs API, for voice chat.
// The API key stays on the server: the browser uploads its recording here and
// gets audio back, so it never talks to ElevenLabs directly.
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

const API_BASE = 'https://api.elevenlabs.io/v1';
const TIMEOUT_MS = Number(process.env.ELEVENLABS_TIMEOUT_MS) || 30000;

// Longest text read aloud in one request. Keeps a single reply from using a
// large share of the account's monthly character allowance.
const MAX_SPEECH_CHARS = 2500;

// Trimmed: a space or line break pasted into the hosting dashboard would
// otherwise make ElevenLabs reject the key with a confusing 401.
const apiKey = () => process.env.ELEVENLABS_API_KEY?.trim();
const isConfigured = () => Boolean(apiKey());
const agentId = () => process.env.ELEVENLABS_AGENT_ID?.trim();
// The voice navigator needs both the key and an agent made by scripts/setup-voice-agent.js.
const isAgentConfigured = () => isConfigured() && Boolean(agentId());

const sttModel = () => process.env.ELEVENLABS_STT_MODEL || 'scribe_v2';
const ttsModel = () => process.env.ELEVENLABS_TTS_MODEL || 'eleven_flash_v2_5';
// A premade voice from the ElevenLabs docs; pick another in the voice library.
const voiceId = () => process.env.ELEVENLABS_VOICE_ID || 'JBFqnCBsd6RMkjVDRZzb';

const requireConfigured = () => {
  if (!isConfigured()) throw new ApiError(503, 'Voice chat is not set up on this server.');
};

// Turns an ElevenLabs failure into a message that is safe to show the user.
const toApiError = async (response, action) => {
  const body = await response.text().catch(() => '');
  logger.error(`ElevenLabs ${action} failed: ${response.status} ${body.slice(0, 300)}`);
  if (response.status === 429) {
    return new ApiError(429, 'The voice service is busy right now. Please try again in a moment.');
  }
  if (response.status === 401 || response.status === 403) {
    return new ApiError(503, 'Voice chat is temporarily unavailable.');
  }
  if (response.status === 400 || response.status === 422) {
    return new ApiError(400, action === 'transcribe' ? 'That recording could not be understood. Please try again.' : 'That text could not be read aloud.');
  }
  return new ApiError(502, 'The voice service did not respond properly. Please try again.');
};

const callElevenLabs = async (path, init, action) => {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { ...init.headers, 'xi-api-key': apiKey() },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    logger.error(`ElevenLabs ${action} request failed: ${err.message}`);
    throw new ApiError(504, 'The voice service took too long to respond. Please try again.');
  }
  if (!response.ok) throw await toApiError(response, action);
  return response;
};

/**
 * Transcribes a short recording.
 * @param {{buffer: Buffer, mimetype: string, originalname?: string}} file
 * @returns {Promise<string>} the transcript, trimmed (may be empty if nothing was said)
 */
const transcribeAudio = async (file) => {
  requireConfigured();
  const form = new FormData();
  form.append('model_id', sttModel());
  form.append('file', new Blob([file.buffer], { type: file.mimetype }), file.originalname || 'recording.webm');
  // Leave out sound-event tags like "(laughter)" so the text reads as a question.
  form.append('tag_audio_events', 'false');

  const response = await callElevenLabs('/speech-to-text', { method: 'POST', body: form }, 'transcribe');
  const data = await response.json();
  return String(data.text || '').trim();
};

/**
 * Converts text to MP3 audio.
 * @param {string} text
 * @returns {Promise<Buffer>}
 */
const synthesizeSpeech = async (text) => {
  requireConfigured();
  const response = await callElevenLabs(
    `/text-to-speech/${encodeURIComponent(voiceId())}?output_format=mp3_44100_64`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text: text.slice(0, MAX_SPEECH_CHARS), model_id: ttsModel() }),
    },
    'speak'
  );
  return Buffer.from(await response.arrayBuffer());
};

/**
 * Mints a short-lived token the browser uses to open one WebRTC conversation
 * with the voice navigator. The agent requires it (enable_auth), so nobody can
 * talk to the agent, and spend its minutes, without going through our backend.
 * @returns {Promise<string>}
 */
const getAgentConversationToken = async () => {
  if (!isAgentConfigured()) throw new ApiError(503, 'The voice navigator is not set up on this server.');
  const response = await callElevenLabs(
    `/convai/conversation/token?agent_id=${encodeURIComponent(agentId())}`,
    { method: 'GET' },
    'agent token'
  );
  const data = await response.json();
  if (!data.token) throw new ApiError(502, 'The voice service did not respond properly. Please try again.');
  return data.token;
};

module.exports = { isConfigured, isAgentConfigured, transcribeAudio, synthesizeSpeech, getAgentConversationToken, MAX_SPEECH_CHARS };
