// IndustryBridge for Jira · overview page, pure logic (no Forge imports, so it runs in node --test).
//
// How a challenge's stage is recorded (agreed with the other feature folders):
//   1. Jira labels, added by a feature when the user clicks its write button: ib-scoped, ib-matched, ib-hackathon,
//      ib-team, ib-comparing, ib-selected.
//   2. Fallback: the header of a comment the app wrote ("IndustryBridge expert shortlist ...", "IndustryBridge brief ...").
// An issue sits at the furthest stage it reached. Every number here is counted from the Jira issues passed in.

export const STAGES = [
  { id: 'posted', label: 'Posted', hint: 'Issue in the project, not yet run through IndustryBridge', color: 'gray' },
  { id: 'scoped', label: 'Scoped', hint: 'Scoper wrote a brief and picked a route', color: 'blue' },
  { id: 'matched', label: 'Matched', hint: 'Matchmaker shortlisted experts or companies', color: 'teal' },
  { id: 'hackathon', label: 'Hackathon', hint: 'Open route: a student hackathon was drafted', color: 'purple' },
  { id: 'team', label: 'Teams', hint: 'Students and teams suggested', color: 'magenta' },
  { id: 'comparing', label: 'Comparing', hint: 'Proposals compared, trust card checked', color: 'orange' },
  { id: 'selected', label: 'Selected', hint: 'A proposal or team was chosen', color: 'green' },
];
const RANK = Object.fromEntries(STAGES.map((s, i) => [s.id, i]));
export const STAGE_LABELS = STAGES.slice(1).map((s) => `ib-${s.id}`);

// Comment headers the features write. Checked on the first line of a comment that starts with "IndustryBridge".
const HEADER_RULES = [
  [/\b(selected|chosen|winner|award)/i, 'selected'],
  [/\b(proposal|trust card|compar)/i, 'comparing'],
  [/\bteam/i, 'team'],
  [/\b(hackathon|program)/i, 'hackathon'],
  [/\b(shortlist|experts?|compan(y|ies)|partners?|bridge plan)\b|^industrybridge plan/i, 'matched'],
  [/\b(brief|scop|route)/i, 'scoped'],
];

/** Plain text of the first paragraph of an ADF comment (or a string). */
export function firstLine(body) {
  if (body == null) return '';
  if (typeof body === 'string') return body.split('\n')[0];
  const walk = (n) => (n == null ? '' : typeof n === 'string' ? n : Array.isArray(n) ? n.map(walk).join('')
    : n.type === 'text' ? (n.text ?? '') : n.type === 'hardBreak' ? '\n' : walk(n.content ?? []));
  const first = (body.content ?? []).find((b) => walk(b).trim());
  return walk(first ?? '').split('\n')[0].trim();
}

/** Stage named by one IndustryBridge comment, or null when the comment is not one of ours. */
export function stageFromComment(body) {
  const line = firstLine(body);
  if (!/^industrybridge\b/i.test(line)) return null;
  for (const [re, stage] of HEADER_RULES) if (re.test(line)) return stage;
  return null;
}

/**
 * Number of experts listed in a shortlist or plan comment (list items), 0 if none. A Bridge plan also lists companies
 * and papers under their own headings, so when there is a "University experts" heading only that section counts.
 */
export function listedCount(body) {
  if (!body || typeof body !== 'object') return 0;
  let blocks = body.content ?? [];
  const headings = blocks.map((b, i) => (b?.type === 'heading' ? i : -1)).filter((i) => i >= 0);
  if (headings.length) {
    const start = headings.find((i) => /expert/i.test((blocks[i].content ?? []).map((c) => c.text ?? '').join('')));
    if (start === undefined) return 0;
    blocks = blocks.slice(start + 1, headings.find((i) => i > start) ?? blocks.length);
  }
  let n = 0;
  const walk = (x) => { if (!x || typeof x !== 'object') return; if (x.type === 'listItem') n += 1; (x.content ?? []).forEach(walk); };
  blocks.forEach(walk);
  return n;
}

/** One Jira issue (from /search/jql) → what the page needs. */
export function toChallenge(issue) {
  const f = issue.fields ?? {};
  const labels = Array.isArray(f.labels) ? f.labels.map((l) => String(l).toLowerCase()) : [];
  const reached = new Set();
  for (const l of labels) if (l.startsWith('ib-') && RANK[l.slice(3)] > 0) reached.add(l.slice(3));
  const comments = Array.isArray(f.comment?.comments) ? f.comment.comments : [];
  let firstResultAt = null;
  let suggested = 0;
  for (const c of comments) {
    const s = stageFromComment(c.body);
    if (!s) continue;
    reached.add(s);
    if (!firstResultAt || c.created < firstResultAt) firstResultAt = c.created;
    if (s === 'matched') suggested += listedCount(c.body);
  }
  const stage = [...reached].reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'posted');
  return {
    key: issue.key,
    summary: f.summary ?? '',
    status: f.status?.name ?? '',
    statusCategory: f.status?.statusCategory?.key ?? '',
    assignee: f.assignee?.displayName ?? null,
    created: f.created ?? null,
    updated: f.updated ?? null,
    stage,
    reached: [...reached].sort((a, b) => RANK[a] - RANK[b]),
    fromLabels: labels.some((l) => STAGE_LABELS.includes(l)),
    firstResultAt,
    suggested,
  };
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Monday (UTC) of the week of a date, as YYYY-MM-DD. */
export function weekOf(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

/** Last n weeks ending at `now`, oldest first, with challenges created in each. */
export function weekly(challenges, now = new Date(), n = 8) {
  const weeks = [];
  const end = new Date(weekOf(now.toISOString()));
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(end); d.setUTCDate(d.getUTCDate() - 7 * i);
    weeks.push(d.toISOString().slice(0, 10));
  }
  const rows = weeks.map((w) => ({ week: w.slice(5).replace('-', '/'), posted: 0, bridged: 0, w }));
  const at = Object.fromEntries(rows.map((r) => [r.w, r]));
  for (const c of challenges) {
    const r = at[weekOf(c.created)];
    if (!r) continue;
    if (c.stage === 'posted') r.posted += 1; else r.bridged += 1;
  }
  // array-of-arrays for UI Kit BarChart with colorAccessor
  const data = [];
  for (const r of rows) { data.push([r.week, r.bridged, 'Through IndustryBridge']); data.push([r.week, r.posted, 'Not yet']); }
  return data;
}

/** The whole page model. */
export function summarize(issues, { now = new Date(), truncated = false } = {}) {
  const challenges = issues.map(toChallenge);
  const byStage = Object.fromEntries(STAGES.map((s) => [s.id, []]));
  for (const c of challenges) byStage[c.stage].push(c);
  for (const s of STAGES) byStage[s.id].sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  const bridged = challenges.filter((c) => c.stage !== 'posted');
  const hours = bridged
    .filter((c) => c.created && c.firstResultAt)
    .map((c) => (new Date(c.firstResultAt) - new Date(c.created)) / 36e5)
    .filter((h) => h >= 0);
  const reachedCount = (id) => challenges.filter((c) => c.reached.includes(id)).length;
  return {
    total: challenges.length,
    truncated,
    bridged: bridged.length,
    bridgedPct: challenges.length ? Math.round((bridged.length / challenges.length) * 100) : 0,
    shortlisted: challenges.filter((c) => RANK[c.stage] >= RANK.matched).length,
    suggested: challenges.reduce((a, c) => a + c.suggested, 0),
    done: challenges.filter((c) => c.statusCategory === 'done').length,
    medianHoursToResult: hours.length ? Math.round(median(hours) * 10) / 10 : null,
    stages: STAGES.map((s) => ({ ...s, count: byStage[s.id].length, reached: s.id === 'posted' ? challenges.length : reachedCount(s.id),
      issues: byStage[s.id].slice(0, 6), more: Math.max(0, byStage[s.id].length - 6) })),
    weekly: weekly(challenges, now),
    agents: agentGraph(reachedCount),
    labelled: challenges.filter((c) => c.fromLabels).length,
    generatedAt: now.toISOString(),
  };
}

/**
 * The IndustryBridge agent design (supabase/functions/_shared/agents/registry.ts and agents/industrybridge.network.json).
 * This is the design, not a live run log: the run log (agent_runs) is admin-only and the app uses the public key only.
 * `inJira` is how many issues in this project carry that agent's output, counted from Jira.
 */
export function agentGraph(reachedCount = () => 0) {
  const n = (stage) => (stage ? reachedCount(stage) : null);
  const lanes = [
    {
      id: 'bridge', title: 'Bridge route · research expert or solution company',
      nodes: [
        { id: 'jira', name: 'Jira issue', job: 'The company writes its problem', handoff: 'issue text (confidential)', kind: 'source', inJira: null },
        { id: 'scoper', name: 'Scoper + Router', job: 'Brief, keywords, route scores', handoff: 'brief + route', stage: 'scoped', model: 'ib:confidential' },
        { id: 'matchmaker', name: 'Matchmaker', job: 'Expert and company search, fit reasons, evidence', handoff: 'shortlist + evidence', stage: 'matched', model: 'ib:confidential' },
        { id: 'messenger', name: 'Guardian + Messenger', job: 'Code rules, then drafts invites', handoff: 'invitations', model: 'ib:confidential', web: true },
        { id: 'analyst', name: 'Proposal Analyst', job: 'Scores bids, gaps, questions', handoff: 'comparison', stage: 'comparing', model: 'ib:confidential' },
        { id: 'procurement', name: 'Procurement agent', job: 'Counters personal agents, 3 rounds', handoff: 'offers', model: 'ib:confidential', web: true },
        { id: 'planner', name: 'Project Planner', job: 'Milestones for the chosen bid', handoff: 'engagement', stage: 'selected', model: 'ib:confidential' },
      ],
    },
    {
      id: 'open', title: 'Open route · student hackathon (from the Scoper)',
      nodes: [
        { id: 'designer', name: 'Program Designer', job: 'One line to a full hackathon', handoff: 'plan, rubric, outreach EN+BM', stage: 'hackathon', model: 'ib:design' },
        { id: 'poster', name: 'Poster team', job: 'Art director, backgrounds, QA', handoff: 'poster', model: 'ib:vision', web: true },
        { id: 'teams', name: 'Team Builder', job: 'Balanced teams from the Meetup Hall', handoff: 'team cards', stage: 'team', model: 'ib:fast' },
        { id: 'jury', name: 'AI Jury (5 judges + chair)', job: 'Scores, debates, keeps the minority view', handoff: 'advisory verdict', model: 'ib:design', web: true },
      ],
    },
    {
      id: 'guard', title: 'Guard rail · runs against our own agents',
      nodes: [
        { id: 'auditor', name: 'Red-team Auditor', job: 'Attacks MCP tools and agents with fake data', handoff: 'trust card', stage: 'comparing', model: 'ib:redteam' },
      ],
    },
  ];
  for (const lane of lanes) for (const node of lane.nodes) if (node.inJira === undefined) node.inJira = n(node.stage);
  return lanes;
}

export const fmtHours = (h) => (h == null ? '–' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${h} h` : `${Math.round(h / 24)} days`);
