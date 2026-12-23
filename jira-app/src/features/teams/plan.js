// IndustryBridge for Jira · team building from a Jira issue (pure logic, no network, no Forge imports).
// Roles and team balancing follow the IndustryBridge team_builder agent (supabase/functions/_shared/agents/team_builder.ts):
// same role names and role words, same team score, so a team suggested in Jira reads like one formed in Meetup Hall.
// Everything here runs in code: the issue text is never sent to a language model by this feature.

/** Role -> words in skills / looking_for (copied from team_builder.ts ROLES; first match wins for a skill). */
export const ROLES = {
  'ML / vision': ['ml', 'machine learning', 'pytorch', 'tensorflow', 'opencv', 'yolo', 'vision', 'deep learning', 'scikit', 'llm', 'nlp', 'ai'],
  'Data': ['sql', 'data', 'time series', 'anomaly', 'pandas', 'statistics', 'analytics', 'power bi', 'tableau'],
  'Hardware / IoT': ['arduino', 'esp32', 'iot', 'sensor', 'solidworks', 'camera', 'lighting', 'embedded', 'raspberry', 'pcb', 'hardware', 'plc'],
  'Web / app': ['react', 'typescript', 'javascript', 'supabase', 'web', 'flutter', 'node', 'frontend', 'backend', 'app', 'next.js'],
  'Design / UX': ['figma', 'ux', 'ui', 'design', 'user research', 'prototype'],
  'Business / pitch': ['pitch', 'business', 'cost', 'project management', 'canva', 'marketing', 'finance', 'presentation'],
};
export const ROLE_NAMES = Object.keys(ROLES);

/** Extra problem words that point to a role (issues describe problems, not skill lists). */
export const PROBLEM_WORDS = {
  'ML / vision': ['computer vision', 'image', 'images', 'defect', 'detection', 'classification', 'classify', 'model', 'neural',
    'inspection', 'ocr', 'recognition', 'predict', 'prediction', 'chatbot', 'false calls', 'segmentation', 'aoi'],
  'Data': ['dashboard', 'report', 'reports', 'database', 'logs', 'metrics', 'kpi', 'forecast', 'trend', 'etl', 'spreadsheet',
    'excel', 'records', 'historical', 'yield'],
  'Hardware / IoT': ['machine', 'machines', 'factory', 'line', 'smt', 'solder', 'conveyor', 'device', 'devices', 'microcontroller',
    'edge', 'on-premise', 'on premise', 'robot', 'robotics', 'motor', 'wiring', 'firmware'],
  'Web / app': ['api', 'integration', 'portal', 'mobile', 'website', 'login', 'cloud', 'deploy', 'software', 'tool', 'platform'],
  'Design / UX': ['operator', 'operators', 'user', 'users', 'usability', 'interface', 'screen', 'workflow', 'onboarding', 'customer experience'],
  'Business / pitch': ['budget', 'roi', 'cost', 'costs', 'savings', 'revenue', 'market', 'customers', 'stakeholders', 'pilot', 'rollout',
    'deadline', 'procurement', 'vendor'],
};

/**
 * The same problem words in Malay and Chinese, so an issue written in either language still gets a real plan.
 * Malaysian companies often write issues in Bahasa Melayu.
 */
export const LOCAL_WORDS = {
  'ML / vision': ['pengesanan', 'kecacatan', 'imej', 'gambar', 'pengecaman', 'ramalan', 'kecerdasan buatan', 'pembelajaran mesin',
    'penglihatan komputer', 'pemeriksaan', '视觉', '图像', '缺陷', '检测', '识别', '预测', '模型', '人工智能', '机器学习', '深度学习'],
  'Data': ['laporan', 'pangkalan data', 'papan pemuka', 'rekod', 'analisis', 'statistik', 'ramalan jualan',
    '数据', '报表', '报告', '数据库', '仪表板', '分析', '统计'],
  'Hardware / IoT': ['mesin', 'kilang', 'penderia', 'peranti', 'pendawaian', 'barisan pengeluaran', 'pateri', 'perkakasan',
    '机器', '工厂', '传感器', '设备', '生产线', '焊', '机器人', '嵌入式', '硬件'],
  'Web / app': ['aplikasi', 'laman web', 'perisian', 'mudah alih', 'integrasi', 'awan', 'sistem dalam talian',
    '网站', '应用', '软件', '平台', '集成', '云端', '手机'],
  'Design / UX': ['pengguna', 'antara muka', 'skrin', 'aliran kerja', 'pekerja', '用户', '界面', '操作员', '流程', '体验'],
  'Business / pitch': ['bajet', 'kos', 'penjimatan', 'pasaran', 'pelanggan', 'perintis', 'tarikh akhir', 'perolehan', 'pembekal',
    '预算', '成本', '客户', '市场', '试点', '截止', '供应商'],
};

/** What each role does on an industry-challenge team. */
export const DUTIES = {
  'ML / vision': 'Builds and evaluates the model; owns accuracy and the false-call rate.',
  'Data': 'Collects, labels and cleans the data; sets up the metrics that prove the fix works.',
  'Hardware / IoT': 'Works on the machine side: sensors, cameras, edge devices and the on-site setup.',
  'Web / app': 'Turns the prototype into a tool people can use: integration, API and deployment.',
  'Design / UX': 'Talks to the operators and designs the screens so the tool fits their workflow.',
  'Business / pitch': 'Keeps scope, cost and the client in view; writes the pitch and the pilot plan.',
};
/** Skills a recruiter should look for in each role (shown as tags). */
export const LOOK_FOR = {
  'ML / vision': ['Python', 'PyTorch', 'OpenCV', 'YOLO'],
  'Data': ['SQL', 'pandas', 'statistics', 'Power BI'],
  'Hardware / IoT': ['Arduino / ESP32', 'sensors', 'PLC', 'embedded C'],
  'Web / app': ['React', 'TypeScript', 'Node', 'Supabase'],
  'Design / UX': ['Figma', 'user research', 'prototyping'],
  'Business / pitch': ['pitching', 'cost analysis', 'project management'],
};

/**
 * Technical phrases where a role word means something else, removed before matching. Example: "0.5 mm pitch" is the
 * spacing between a chip's pins, not a sales pitch; "board designs" are PCB layouts, not UX design.
 */
export const FALSE_FRIENDS = [
  // pitch = pin / lead / ball / thread spacing, or an angle (roll, pitch, yaw)
  /\d+(?:[.,]\d+)?\s*(?:mm|µm|um|mil|mils|in|inch|")?[\s-]*pitch\b/g,
  /\b(?:fine|ultra[- ]?fine|pin|lead|ball|bump|thread|screw|tooth|gear|blade|pixel|dot|row|grid|component|bga|qfp|qfn|tight|small)[\s-]+pitch(?:es)?\b/g,
  /\bpitch(?:es)?\s+(?:of|between|spacing|angle|diameter|line|circle|qfp|qfn|bga|parts?|components?|ics?|chips?|connectors?)\b/g,
  /\b(?:roll|yaw)\s*(?:[,/]|and)?\s*pitch\b|\bpitch\s*(?:[,/]|and)\s*(?:roll|yaw)\b/g,
  // design = hardware / PCB / mechanical design
  /\b(?:board|pcb|circuit|schematic|mechanical|electrical|layout|chip|ic|mould|mold|fixture|jig|stencil)\s+designs?\b/g,
  /\bdesign\s+(?:rules?|files?|for manufactur\w*)\b/g,
  // model = part / product code or a CAD shape
  /\bmodels?\s+(?:numbers?|no\.?|codes?|years?|variants?)\b|\b(?:cad|3d|car|vehicle|product)\s+models?\b/g,
  // tool = machining, screen = printing, edge = a physical edge, web = a material sheet, cloud = 3D points, node = chip process
  /\b(?:machine|cutting|hand|press)\s+tools?\b|\btool\s+(?:wear|life|change|holder)\b/g,
  /\bscreen[\s-]*print\w*\b|\b(?:solder\s+paste|stencil)\s+screens?\b/g,
  /\b(?:board|leading|trailing|cutting|sharp|knife)\s+edges?\b|\bedge\s+(?:defects?|chipping|of)\b/g,
  /\bweb\s+(?:tension|handling|guiding|break|speed)\b|\b(?:paper|film|material)\s+webs?\b/g,
  /\bpoint\s+clouds?\b/g,
  /\b\d+\s*nm\s+(?:process\s+)?nodes?\b|\bprocess\s+nodes?\b/g,
  // interface = a hardware bus; cost / market words inside a part name
  /\b(?:spi|i2c|uart|can|serial|usb|rs-?485|ethernet|communication|hardware)\s+interfaces?\b/g,
  // vision = company vision, not computer vision
  /\b(?:company|corporate)\s+vision\b|\bvision\s+(?:statement|and mission)\b/g,
];
/** The text with false friends blanked out (keeps length so nothing else shifts). */
export const maskFalseFriends = (t) => FALSE_FRIENDS.reduce((s, re) => s.replace(re, (m) => ' '.repeat(m.length)), t);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const has = (text, word) => new RegExp(`(^|[^a-z0-9])${esc(word)}([^a-z0-9]|$)`).test(text);

/** Which roles the issue text calls for, with the words that showed it. Strongest first. */
export function analyseIssue(text) {
  const t = maskFalseFriends(String(text ?? '').toLowerCase());
  const out = [];
  for (const role of ROLE_NAMES) {
    const words = [...new Set([...ROLES[role], ...(PROBLEM_WORDS[role] ?? []), ...(LOCAL_WORDS[role] ?? [])])].filter((w) => has(t, w));
    // a longer phrase already counted covers its parts ("computer vision" covers "vision")
    const evidence = words.filter((w) => !words.some((o) => o !== w && o.includes(w)));
    if (evidence.length) out.push({ role, evidence, weight: evidence.length });
  }
  return out.sort((a, b) => b.weight - a.weight || ROLE_NAMES.indexOf(a.role) - ROLE_NAMES.indexOf(b.role));
}

/**
 * A team blueprint: 3 to 5 role slots. Core = roles the issue asks for most; supporting roles round the team out so it
 * can ship (a builder) and hand over to the client (business). Each slot says why it is there.
 */
export function blueprint(text, { min = 3, max = 5 } = {}) {
  const needs = analyseIssue(text);
  const total = needs.reduce((s, n) => s + n.weight, 0) || 1;
  const slots = needs.slice(0, max).map((n, i) => ({
    role: n.role,
    priority: i === 0 || n.weight >= 2 ? 'core' : 'supporting',
    share: Math.round((n.weight / total) * 100),
    evidence: n.evidence.slice(0, 5),
    reason: `The issue mentions ${quoteList(n.evidence.slice(0, 3))}.`,
    duty: DUTIES[n.role],
    lookFor: LOOK_FOR[n.role],
  }));
  const fill = [
    ['Web / app', 'Someone has to turn the prototype into a tool the team can use.'],
    ['Business / pitch', 'Keeps scope and cost in check and presents the result to the client.'],
    ['Data', 'Measures whether the fix works, with before-and-after numbers.'],
    ['Design / UX', 'Makes sure the people on site can use what is built.'],
  ];
  for (const [role, why] of fill) {
    if (slots.length >= min) break;
    if (!slots.some((s) => s.role === role)) {
      slots.push({ role, priority: 'supporting', share: 0, evidence: [], reason: why, duty: DUTIES[role], lookFor: LOOK_FOR[role] });
    }
  }
  const skills = [...new Set(slots.flatMap((s) => s.evidence))];
  return {
    slots,
    teamSize: slots.length,
    skills,
    confidence: needs.length === 0 ? 'low' : total >= 6 ? 'high' : 'medium',
    summary: needs.length
      ? `${slots.filter((s) => s.priority === 'core').map((s) => s.role).join(' + ')} problem; a team of ${slots.length} covers it.`
      : 'The issue has few technical words, so this is a general team. Add detail for a sharper plan.',
  };
}

function quoteList(ws) {
  const q = ws.map((w) => `"${w}"`);
  return q.length <= 1 ? q.join('') : `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}`;
}

// ---------------------------------------------------------------- students (only those the backend returns)

const lc = (s) => String(s).toLowerCase();
/** Roles a student's skills point to, most hits first (same rule as team_builder.ts rolesOf). */
export function rolesOf(words) {
  const hits = {};
  for (const w of (words ?? []).map(lc)) for (const r of ROLE_NAMES) {
    if (ROLES[r].some((k) => (k.length <= 3 ? new RegExp(`\\b${esc(k)}\\b`).test(w) : w.includes(k)))) hits[r] = (hits[r] ?? 0) + 1;
  }
  return Object.entries(hits).sort((a, b) => b[1] - a[1]).map(([r]) => r);
}

/** Team quality (team_builder.ts teamScore): distinct main roles, few duplicates, "looking for" met, campus mix. */
export function teamScore(t) {
  const main = t.map((p) => p.role);
  const distinct = new Set(main).size;
  let s = distinct * 10 - (main.length - distinct) * 6;
  for (const p of t) if (p.wants.some((w) => t.some((o) => o !== p && o.roles.includes(w)))) s += 4;
  if (new Set(t.map((p) => p.university ?? '')).size > 1) s += 1;
  return s;
}

/** A student row from ib-data find_teammates, keeping only what the panel shows (no contact details exist there). */
export function toStudent(r) {
  const skills = Array.isArray(r.skills) ? r.skills.map(String) : [];
  const roles = rolesOf(skills);
  return {
    id: String(r.user_id ?? r.id ?? r.full_name),
    name: r.full_name ?? 'Student',
    university: r.university ?? null,
    title: r.title ?? null,
    skills,
    roles,
    role: roles[0] ?? 'Generalist',
    wants: rolesOf(Array.isArray(r.looking_for) ? r.looking_for : []),
    match: typeof r.match === 'number' ? r.match : 0,
  };
}

/**
 * Fill the blueprint's slots with real students: for each slot (core first) the free student whose skills cover that role
 * best. Each member gets a reason. Slots nobody fits stay open and say so.
 */
export function staffTeam(plan, students) {
  const free = [...students];
  const members = [];
  const open = [];
  const order = [...plan.slots].sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'core' ? -1 : 1));
  for (const slot of order) {
    const fit = (s) => (s.role === slot.role ? 3 : s.roles.includes(slot.role) ? 2 : 0) + Math.min(s.match, 5) * 0.2;
    const best = free.filter((s) => fit(s) >= 2).sort((a, b) => fit(b) - fit(a) || a.name.localeCompare(b.name))[0];
    if (!best) { open.push(slot.role); continue; }
    free.splice(free.indexOf(best), 1);
    const shown = best.skills.filter((k) => rolesOf([k]).includes(slot.role)).slice(0, 3);
    members.push({
      ...best, slot: slot.role,
      reason: `${shown.length ? `Skills ${shown.join(', ')}` : `Main strength ${best.role}`} cover the ${slot.role} slot` +
        (slot.evidence.length ? ` (issue: ${quoteList(slot.evidence.slice(0, 2))}).` : '.'),
    });
  }
  const score = members.length ? teamScore(members) : 0;
  const ideal = plan.slots.length * 10 + 1;
  return { members, open, score, balance: Math.max(0, Math.min(100, Math.round((score / ideal) * 100))) };
}

// ---------------------------------------------------------------- Jira comment and Rovo text

/** The team plan as an Atlassian Document Format comment. */
export function teamComment(plan, team, issueKey, { chosen = false } = {}) {
  const text = (t, marks) => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });
  const para = (...c) => ({ type: 'paragraph', content: c });
  const slotItems = plan.slots.map((s) => {
    const m = team?.members.find((x) => x.slot === s.role);
    return { type: 'listItem', content: [para(
      text(s.role, [{ type: 'strong' }]), text(` (${s.priority})`),
      ...(m ? [text(` · ${m.name}${m.university ? `, ${m.university}` : ''}`)] : []),
      { type: 'hardBreak' }, text(m ? m.reason : s.reason),
      { type: 'hardBreak' }, text(`Look for: ${s.lookFor.join(', ')}`, [{ type: 'em' }]),
    )] };
  });
  return {
    type: 'doc', version: 1,
    content: [
      para(text(chosen ? 'IndustryBridge team chosen' : 'IndustryBridge team plan', [{ type: 'strong' }]), text(` for ${issueKey}: ${plan.summary}`)),
      { type: 'bulletList', content: slotItems },
      para(text(team?.members.length
        ? 'Students listed agreed to be matched on IndustryBridge. Contact them through IndustryBridge, not directly.'
        : 'Roles only: students are matched on IndustryBridge, with their consent.', [{ type: 'em' }])),
    ],
  };
}

/** Text answer for a Rovo agent. */
export function teamForAgent(plan, team, source) {
  return JSON.stringify({
    source, summary: plan.summary, teamSize: plan.teamSize,
    roles: plan.slots.map((s) => ({ role: s.role, priority: s.priority, why: s.reason, duty: s.duty, lookFor: s.lookFor })),
    students: team?.members.map(({ name, university, slot, reason }) => ({ name, university, role: slot, reason })) ?? [],
    note: team ? undefined : 'Named students need an IndustryBridge login; this is a roles-only plan.',
  });
}
