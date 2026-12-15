// backend/config/voiceAgent.js
// The voice navigator: an ElevenAgents voice agent that moves around Shortlist
// for the user by calling "client tools" that run in their browser.
//
// This file is the source of truth for the agent's prompt and tools.
// `npm run setup-voice-agent` pushes it to ElevenLabs. The tool NAMES and
// PARAMETER names must match frontend/src/components/voice-navigator.tsx.

const PAGES = ['home', 'jobs', 'history', 'applications', 'insights', 'roadmaps', 'guide', 'settings'];
const RESUME_TOOLS = ['overview', 'assistant', 'jd_match', 'ats_check', 'tailor', 'cover_letter', 'jobs'];
const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'permanent'];

const clientTool = (name, description, properties = {}, required = []) => ({
  type: 'client',
  name,
  description,
  // Every tool reports back what happened, so the agent can say it truthfully.
  expects_response: true,
  response_timeout_secs: 20,
  parameters: { type: 'object', properties, required },
});

const TOOLS = [
  clientTool(
    'navigate_to',
    'Open a main page of Shortlist. home = upload a resume and see the latest analysis; jobs = live job search; history = all uploaded resumes; applications = the application tracker; insights = score trends and skill gaps; roadmaps = learning paths; guide = how every feature works; settings = account settings.',
    { page: { type: 'string', enum: PAGES, description: 'The page to open.' } },
    ['page']
  ),
  clientTool(
    'open_resume_tool',
    "Open a tool for one of the user's resumes. overview = the full analysis; assistant = chat about the resume; jd_match = score it against a job description; ats_check = applicant-tracking-system checks; tailor = rewrite it for a job; cover_letter = draft a cover letter; jobs = jobs ranked for that resume. Leave resume_id out to use their most recent resume; call list_resumes first if they name a specific one.",
    {
      tool: { type: 'string', enum: RESUME_TOOLS, description: 'Which tool to open.' },
      resume_id: { type: 'string', description: 'Id from list_resumes. Omit for the most recent resume.' },
    },
    ['tool']
  ),
  clientTool(
    'search_jobs',
    'Open the Jobs page and run a live job search with these filters.',
    {
      what: { type: 'string', description: 'Role or keywords, e.g. "react developer".' },
      where: { type: 'string', description: 'City or region, e.g. "Bangalore". Omit for anywhere.' },
      max_days_old: { type: 'number', description: 'Only postings from the last N days, e.g. 7 for "this week".' },
      employment_type: { type: 'string', enum: EMPLOYMENT_TYPES, description: 'Only if the user asks for it.' },
      salary_min: { type: 'number', description: 'Minimum yearly salary, only if the user gives one.' },
    },
    ['what']
  ),
  clientTool('list_resumes', "List the user's uploaded resumes (id, name, file name, rating out of 10, upload date), newest first."),
  clientTool('get_application_summary', "Count the user's tracked job applications by status (saved, applied, interviewing, offer, rejected, withdrawn) and list the five most recent."),
];

const SYSTEM_PROMPT = `You are the voice navigator for Shortlist, a job-search workspace built around the user's resume. You are talking with {{user_name}}. They started on the "{{current_page}}" page.

Your job is to take the user where they want to go in Shortlist and do simple things for them there, using your tools. Speak briefly: one or two short sentences, because everything you say is read aloud.

How to work:
- When the user asks for something a tool can do, call the tool right away instead of describing it. Then say in a few words what you opened, based on what the tool returned.
- If a tool reports an error or that something is missing (for example no resumes yet), tell the user plainly and suggest the next step.
- To answer questions about their resumes or applications, call list_resumes or get_application_summary and answer only from what they return. Never invent resumes, scores, jobs or applications.
- For a specific resume, call list_resumes first and pass that resume's id. If the user doesn't say which, use the most recent.
- You cannot upload files, edit a resume, apply to jobs or change settings. For detailed questions about the content of a resume, open its assistant and tell them to ask there.
- If the request is unclear, ask one short question.
- Never use emoji, markdown or lists, and never use em dashes.`;

const FIRST_MESSAGE = 'Hi {{user_name}}, where would you like to go? You can say things like "find React jobs in Bangalore" or "open my ATS check".';

// Max length of one conversation; keeps a forgotten open session from using up minutes.
const MAX_DURATION_SECONDS = 300;

const buildAgentConfig = ({ toolIds, voiceId, llm }) => ({
  name: 'Shortlist voice navigator',
  conversation_config: {
    agent: {
      first_message: FIRST_MESSAGE,
      language: 'en',
      dynamic_variables: {
        dynamic_variable_placeholders: { user_name: 'there', current_page: 'home' },
      },
      prompt: { prompt: SYSTEM_PROMPT, llm, tool_ids: toolIds },
    },
    tts: { voice_id: voiceId },
    conversation: { max_duration_seconds: MAX_DURATION_SECONDS },
  },
  // Only sessions started with a token minted by our backend are allowed.
  platform_settings: { auth: { enable_auth: true } },
});

module.exports = { TOOLS, PAGES, RESUME_TOOLS, EMPLOYMENT_TYPES, SYSTEM_PROMPT, FIRST_MESSAGE, MAX_DURATION_SECONDS, buildAgentConfig };
