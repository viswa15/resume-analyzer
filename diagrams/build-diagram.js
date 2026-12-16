// Builds the Shortlist architecture diagram as an SVG, in a dark (neon) or light theme.
// Usage: node diagrams/build-diagram.js <out.svg> [dark|light]
const fs = require('fs');

const THEMES = {
  dark: {
    colors: { cyan: '#22D3EE', green: '#34D399', purple: '#A78BFA', pink: '#F472B6', orange: '#FB923C', amber: '#FBBF24' },
    bg: '#0A0E14', grid: '#FFFFFF', gridOpacity: 0.045, vignette: ['#111827', '#05070B', 0.85],
    nodeFill: '#0F1520', nodeTint: 0.07, groupTint: 0.035, pillFill: '#0B1018', glow: 0.28,
    title: '#F8FAFC', text: '#F1F5F9', muted: '#94A3B8', neutral: '#CBD5E1',
  },
  light: {
    colors: { cyan: '#0891B2', green: '#059669', purple: '#7C3AED', pink: '#DB2777', orange: '#EA580C', amber: '#D97706' },
    bg: '#F8FAFC', grid: '#0F172A', gridOpacity: 0.05, vignette: ['#FFFFFF', '#E2E8F0', 0.6],
    nodeFill: '#FFFFFF', nodeTint: 0.04, groupTint: 0.04, pillFill: '#FFFFFF', glow: 0.16,
    title: '#0F172A', text: '#0F172A', muted: '#475569', neutral: '#475569',
  },
};
const T = THEMES[process.argv[3] || 'dark'];
if (!T) throw new Error('Theme must be "dark" or "light".');
const C = T.colors;

const ICONS = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  shield: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10c-4.5-1.5-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/>',
  server: '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01"/>',
  route: '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M6 3v12"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  sparkles: '<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z"/><path d="M19 14l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9.5A4.3 4.3 0 0 0 7 18z"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  github: '<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.9a3.4 3.4 0 0 0-.9-2.6c3.1-.4 6.4-1.5 6.4-6.9a5.4 5.4 0 0 0-1.5-3.7 5 5 0 0 0-.1-3.8s-1.2-.4-3.9 1.5a13.4 13.4 0 0 0-7 0C6.3 1.6 5.1 2 5.1 2a5 5 0 0 0-.1 3.8A5.4 5.4 0 0 0 3.5 9.5c0 5.4 3.3 6.5 6.4 6.9a3.4 3.4 0 0 0-.9 2.6V22"/>',
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const icon = (name, x, y, size, color) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

const out = [];
const nodes = {};

function group({ x, y, w, h, title, color, ic }) {
  out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${color}" fill-opacity="${T.groupTint}" stroke="${color}" stroke-opacity="0.75" stroke-width="1.5" stroke-dasharray="6 5"/>`);
  out.push(icon(ic, x + 18, y + 13, 18, color));
  out.push(`<text x="${x + 44}" y="${y + 27}" class="gt" fill="${color}">${esc(title)}</text>`);
}

function node(id, { x, y, w, title, lines = [], color, ic, tag }) {
  const h = 50 + lines.length * 19 + 8;
  nodes[id] = { x, y, w, h, cx: x + w / 2, cy: y + h / 2, r: x + w, b: y + h };
  out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${T.nodeFill}" stroke="${color}" stroke-width="1.6" filter="url(#glow-${color.slice(1)})"/>`);
  out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${color}" fill-opacity="${T.nodeTint}"/>`);
  out.push(`<rect x="${x + 14}" y="${y + 13}" width="28" height="28" rx="8" fill="${color}" fill-opacity="0.14"/>`);
  out.push(icon(ic, x + 19, y + 18, 18, color));
  out.push(`<text x="${x + 54}" y="${y + 33}" class="nt">${esc(title)}</text>`);
  if (tag) {
    const tw = tag.length * 6.6 + 16;
    const tx = x + w - tw - 14;
    out.push(`<rect x="${tx}" y="${y + 17}" width="${tw}" height="20" rx="10" fill="${color}" fill-opacity="0.15" stroke="${color}" stroke-opacity="0.5"/>`);
    out.push(`<text x="${tx + tw / 2}" y="${y + 31}" class="tag" fill="${color}" text-anchor="middle">${esc(tag)}</text>`);
  }
  lines.forEach((line, i) => out.push(`<text x="${x + 16}" y="${y + 66 + i * 19}" class="nd">${esc(line)}</text>`));
}

const edges = [];
function edge(d, color, { dashed = false, label, lx, ly } = {}) {
  edges.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${dashed ? 1.6 : 2}" stroke-opacity="0.9" ${dashed ? 'stroke-dasharray="6 5"' : ''} marker-end="url(#arrow-${color.slice(1)})"/>`);
  if (label) {
    const tw = label.length * 6.4 + 18;
    edges.push(`<rect x="${lx - tw / 2}" y="${ly - 11}" width="${tw}" height="22" rx="11" fill="${T.pillFill}" stroke="${color}" stroke-opacity="0.45"/>`);
    edges.push(`<text x="${lx}" y="${ly + 4}" class="el" fill="${color}" text-anchor="middle">${esc(label)}</text>`);
  }
}

// ---------- layout ----------
const W = 1660, H = 890;

// Column 1: client, frontend, scheduled jobs
group({ x: 40, y: 110, w: 270, h: 136, title: 'Client', color: C.cyan, ic: 'globe' });
node('user', { x: 70, y: 150, w: 210, title: 'User', lines: ['any modern web browser'], color: C.cyan, ic: 'user' });

group({ x: 40, y: 276, w: 270, h: 154, title: 'Vercel', color: C.cyan, ic: 'cloud' });
node('web', { x: 70, y: 316, w: 210, title: 'Web App', lines: ['TanStack Start · React 19', 'Tailwind · /admin dashboard'], color: C.cyan, ic: 'monitor' });

group({ x: 40, y: 460, w: 270, h: 175, title: 'cron-job.org', color: C.amber, ic: 'clock' });
node('cron', { x: 70, y: 500, w: 210, title: 'Scheduled jobs', lines: ['keep-awake ping · 10 min', 'feedback reminders · hourly', 'job alerts · daily 09:00 IST'], color: C.amber, ic: 'clock' });

// Column 2: Render API
group({ x: 470, y: 110, w: 650, h: 474, title: 'Render · Express 5 API', color: C.green, ic: 'server' });
node('mw', { x: 500, y: 150, w: 290, title: 'Middleware', lines: ['helmet · CORS allowlist · JWT auth', 'zod validation · daily AI/voice limits'], color: C.green, ic: 'shield' });
node('routes', { x: 800, y: 150, w: 290, title: 'REST Routes', lines: ['auth · resumes · jobs · applications', 'voice · feedback · admin · internal'], color: C.green, ic: 'route' });
node('ai', { x: 500, y: 300, w: 290, title: 'AI Services', lines: ['analysis · chat · bullet rewrite', 'JD match · tailor · cover letter'], color: C.purple, ic: 'sparkles' });
node('local', { x: 800, y: 300, w: 290, title: 'Local Services', lines: ['PDF parse · ATS score · job ranking', 'PDF export · voice proxy · email'], color: C.green, ic: 'file' });
node('usage', { x: 500, y: 450, w: 260, title: 'Usage & Admin', lines: ['every request and model call', 'failure reasons · kept 30 days'], color: C.amber, ic: 'activity' });
node('chain', { x: 800, y: 450, w: 290, title: 'Model Chain', lines: ['per-model RPM limits', 'spillover · daily-quota cooldown'], color: C.purple, ic: 'link' });

// Column 3: data, external, LLMs
group({ x: 1200, y: 110, w: 420, h: 145, title: 'Database', color: C.pink, ic: 'db' });
node('db', { x: 1230, y: 159, w: 360, title: 'Neon Postgres', lines: ['us-west-2 · pooled connections'], color: C.pink, ic: 'db', tag: 'serverless' });

group({ x: 1200, y: 269, w: 420, h: 311, title: 'External APIs', color: C.orange, ic: 'globe' });
node('adzuna', { x: 1230, y: 309, w: 360, title: 'Adzuna', lines: ['job search · 1 call returns 20 jobs'], color: C.orange, ic: 'briefcase' });
node('eleven', { x: 1230, y: 396, w: 360, title: 'ElevenLabs', lines: ['speech to text · read aloud · voice agent'], color: C.orange, ic: 'mic' });
node('resend', { x: 1230, y: 483, w: 360, title: 'Resend', lines: ['sign-in codes · job alerts · reminders'], color: C.orange, ic: 'mail' });

group({ x: 1200, y: 610, w: 420, h: 158, title: 'LLM Providers', color: C.purple, ic: 'cpu' });
node('gemini', { x: 1230, y: 650, w: 172, title: 'Gemini', lines: ['3 Flash models', 'tried in order'], color: C.purple, ic: 'sparkles' });
node('groq', { x: 1414, y: 650, w: 176, title: 'Groq', lines: ['gpt-oss-120b', 'qwen3.8-27b'], color: C.purple, ic: 'zap', tag: 'opt' });

// ---------- edges ----------
const n = nodes;
edge(`M${n.user.cx},${n.user.b} V${n.web.y - 4}`, C.cyan, { label: 'HTTPS', lx: n.user.cx, ly: 261 });
edge(`M${n.web.r},${n.web.cy} H380 V${n.mw.cy} H${n.mw.x - 4}`, C.cyan, { label: 'REST + SSE · JWT', lx: 380, ly: 280 });
edge(`M${n.cron.r},${n.cron.cy} H448 V${n.mw.b - 14} H${n.mw.x - 4}`, C.amber, { dashed: true, label: 'scheduled calls', lx: 368, ly: n.cron.cy });
edge(`M${n.mw.r},${n.mw.cy} H${n.routes.x - 4}`, C.green);
edge(`M${n.routes.x + 60},${n.routes.b} V${n.routes.b + 20} H${n.ai.cx} V${n.ai.y - 4}`, C.purple);
edge(`M${n.local.cx},${n.routes.b} V${n.local.y - 4}`, C.green);
edge(`M${n.ai.cx},${n.ai.b} V425 H${n.chain.cx} V${n.chain.y - 4}`, C.purple);
edge(`M${n.chain.x},${n.chain.cy} H${n.usage.r + 4}`, C.amber, { dashed: true });
edge(`M${n.routes.r},${n.routes.cy} H${n.db.x - 4}`, C.pink, { label: 'SQL', lx: 1160, ly: n.routes.cy });
edge(`M${n.local.r},${n.local.cy} H${n.adzuna.x - 4}`, C.orange, { label: 'HTTPS', lx: 1120, ly: n.local.cy });
edge(`M1150,${n.local.cy} V${n.eleven.cy} H${n.eleven.x - 4}`, C.orange);
edge(`M1150,${n.local.cy} V${n.resend.cy} H${n.resend.x - 4}`, C.orange);
edge(`M${n.chain.r},${n.chain.cy} H1175 V${n.gemini.cy} H${n.gemini.x - 4}`, C.purple, { label: '1st choice', lx: 1175, ly: 595 });
edge(`M${n.chain.cx},${n.chain.b} V800 H${n.groq.cx} V${n.groq.b + 4}`, C.purple, { dashed: true, label: 'overflow or quota out', lx: 1060, ly: 800 });

// ---------- legend ----------
const legend = [];
let lx = 40;
const ly = 850;
legend.push(`<path d="M${lx} ${ly} h34" stroke="${T.neutral}" stroke-width="2" marker-end="url(#arrow-${T.neutral.slice(1)})"/>`);
legend.push(`<text x="${lx + 44}" y="${ly + 4}" class="lg">request path</text>`);
lx += 150;
legend.push(`<path d="M${lx} ${ly} h34" stroke="${T.neutral}" stroke-width="1.6" stroke-dasharray="6 5" marker-end="url(#arrow-${T.neutral.slice(1)})"/>`);
legend.push(`<text x="${lx + 44}" y="${ly + 4}" class="lg">optional / background</text>`);
lx += 210;
for (const [label, color] of [['Frontend', C.cyan], ['API', C.green], ['AI', C.purple], ['Database', C.pink], ['External', C.orange], ['Ops', C.amber]]) {
  legend.push(`<circle cx="${lx + 6}" cy="${ly}" r="6" fill="${color}"/>`);
  legend.push(`<text x="${lx + 18}" y="${ly + 4}" class="lg">${label}</text>`);
  lx += label.length * 7.5 + 44;
}

// ---------- defs ----------
const colors = [...new Set([...Object.values(C), T.neutral])];
const defs = colors.map((c) => {
  const k = c.slice(1);
  return `<marker id="arrow-${k}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${c}"/></marker>` +
    `<filter id="glow-${k}" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="0" stdDeviation="7" flood-color="${c}" flood-opacity="${T.glow}"/></filter>`;
}).join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" fill="none" stroke="${T.grid}" stroke-opacity="${T.gridOpacity}"/></pattern>
<radialGradient id="vignette" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="${T.vignette[0]}" stop-opacity="0"/><stop offset="1" stop-color="${T.vignette[1]}" stop-opacity="${T.vignette[2]}"/></radialGradient>
${defs}
<style>
text { font-family: 'Segoe UI', Inter, Helvetica, Arial, sans-serif; }
.h1 { font-size: 24px; font-weight: 700; fill: ${T.title}; }
.h2 { font-size: 13.5px; fill: ${T.muted}; }
.gt { font-size: 14px; font-weight: 600; letter-spacing: 0.2px; }
.nt { font-size: 15.5px; font-weight: 600; fill: ${T.text}; }
.nd { font-size: 12.5px; fill: ${T.muted}; }
.el { font-size: 11.5px; font-weight: 600; }
.tag { font-size: 10.5px; font-weight: 600; }
.lg { font-size: 12.5px; fill: ${T.muted}; }
</style>
</defs>
<rect width="${W}" height="${H}" fill="${T.bg}"/>
<rect width="${W}" height="${H}" fill="url(#grid)"/>
<rect width="${W}" height="${H}" fill="url(#vignette)"/>
<text x="40" y="52" class="h1">Shortlist · System Architecture</text>
<text x="40" y="78" class="h2">AI resume analysis, chat, tailoring, job search and voice · Vercel + Render + Neon · Gemini with Groq overflow</text>
${out.join('\n')}
${edges.join('\n')}
${legend.join('\n')}
</svg>`;

fs.writeFileSync(process.argv[2], svg);
console.log('wrote', process.argv[2], svg.length, 'bytes');
