#!/usr/bin/env node
// backend/scripts/setup-voice-agent.js
// Creates or updates the Shortlist voice navigator on ElevenLabs from
// config/voiceAgent.js. Safe to run again after changing the prompt or tools:
// tools are matched by name and updated in place, and the agent is updated
// when ELEVENLABS_AGENT_ID is set.
//
// Usage (from backend/):
//   ELEVENLABS_API_KEY=sk_... npm run setup-voice-agent
//   ELEVENLABS_API_KEY=sk_... ELEVENLABS_AGENT_ID=agent_... npm run setup-voice-agent
// The key needs ElevenAgents write access (see README).
require('dotenv').config();
const { TOOLS, buildAgentConfig } = require('../config/voiceAgent');

const API = 'https://api.elevenlabs.io/v1/convai';
const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
const agentId = process.env.ELEVENLABS_AGENT_ID?.trim();
const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim() || 'JBFqnCBsd6RMkjVDRZzb';
const llm = process.env.ELEVENLABS_AGENT_LLM?.trim() || 'gemini-2.5-flash';

const call = async (method, path, body) => {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${method} ${path} failed with ${response.status}: ${text.slice(0, 800)}`);
  }
  return text ? JSON.parse(text) : {};
};

const listClientTools = async () => {
  const tools = [];
  let cursor;
  do {
    const query = new URLSearchParams({ types: 'client', page_size: '100', ...(cursor ? { cursor } : {}) });
    const page = await call('GET', `/tools?${query}`);
    tools.push(...(page.tools || []));
    cursor = page.has_more ? page.next_cursor : undefined;
  } while (cursor);
  return tools;
};

const main = async () => {
  if (!apiKey) {
    console.error('Set ELEVENLABS_API_KEY first.');
    process.exit(1);
  }

  const existing = await listClientTools();
  const toolIds = [];
  for (const tool of TOOLS) {
    const match = existing.find((item) => item.tool_config?.name === tool.name);
    const saved = match
      ? await call('PATCH', `/tools/${match.id}`, { tool_config: tool })
      : await call('POST', '/tools', { tool_config: tool });
    toolIds.push(saved.id);
    console.log(`${match ? 'Updated' : 'Created'} tool ${tool.name} (${saved.id})`);
  }

  const config = buildAgentConfig({ toolIds, voiceId, llm });
  if (agentId) {
    await call('PATCH', `/agents/${agentId}`, config);
    console.log(`\nUpdated agent ${agentId}.`);
  } else {
    const created = await call('POST', '/agents/create', config);
    console.log(`\nCreated agent ${created.agent_id}.`);
    console.log(`Set ELEVENLABS_AGENT_ID=${created.agent_id} on the backend (Render) to turn the voice navigator on.`);
  }
};

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
