// IndustryBridge for Jira · program designer: resolver functions ({ payload, context }) and the Rovo action.
// Flow in the panel: programsDesign (core plan + similar past hackathons), then programsDetail three times in
// parallel (timeline, rubric, prizes) so each part lands on screen as soon as it is ready and every call stays far
// under Forge's 25 s resolver limit. Jira is written only by programsSaveComment / programsCreateIssue, on a click.
import api, { route } from '@forge/api';
import { addComment, addLabel , ibFetch } from '../../lib/jira.js';   // shared helper from the integrator
import {
  ProgramError, issueBrief, designCore, similarPrograms, designTimeline, designRubric, designPrizes,
  planWarnings, planAdf, planForAgent, tidyPlan,
} from './lib.js';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const PARTS = { timeline: designTimeline, rubric: designRubric, prizes: designPrizes };
export const STAGE_LABEL = 'ib-hackathon';   // the overview page tracks this stage by label
const ADF_LIMIT = 32000;   // Jira's limit for a comment or description is 32,767 characters

const fail = (where, e) => {
  console.error(where, e);
  return { ok: false, error: e instanceof ProgramError ? e.message : 'Something went wrong. Please try again.' };
};

async function jira(path, init = {}) {
  return api.asUser().requestJira(path, {
    ...init, headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) },
  });
}

async function readIssue(issueKey) {
  if (!ISSUE_KEY.test(issueKey ?? '')) throw new ProgramError(`"${issueKey}" is not a Jira issue key.`);
  const res = await jira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,duedate,labels,project`);
  if (res.status === 404) throw new ProgramError(`Issue ${issueKey} was not found, or you cannot see it.`);
  if (!res.ok) throw new ProgramError(`Jira answered HTTP ${res.status} when reading ${issueKey}.`);
  const f = (await res.json()).fields ?? {};
  return { key: issueKey, summary: f.summary ?? '', description: f.description ?? null, duedate: f.duedate ?? null,
    labels: f.labels ?? [], projectKey: f.project?.key ?? null, projectId: f.project?.id ?? null };
}

const issueKeyOf = (context) => context?.extension?.issue?.key;

/** Core plan + similar past programs from the IndustryBridge library. */
async function designFromIssue(issue, { budgetMs = 11_000 } = {}) {
  const brief = issueBrief(issue);
  if (!issue.summary && !issue.description) throw new ProgramError('The issue has no summary or description to design from.');
  const { plan, model } = await designCore(brief, { fetchImpl: ibFetch, budgetMs });
  let refs = [], libraryError = null;
  try {
    refs = await similarPrograms([...plan.keywords, plan.theme, ...plan.tracks.map((t) => t.name)], { fetchImpl: ibFetch });
  } catch (e) {
    libraryError = e instanceof ProgramError ? e.message : 'The library search failed.';
  }
  return { plan, refs, libraryError, model, warnings: planWarnings({ plan }, brief, refs) };
}

/** Plan from the browser, checked again before use (the panel sends back what programsDesign returned). */
function planFrom(payload) {
  const p = payload?.plan;
  if (!p || typeof p !== 'object' || !p.programName || !Array.isArray(p.tracks)) throw new ProgramError('Generate the plan first.');
  return tidyPlan({
    program_name: p.programName, tagline: p.tagline, theme: p.theme, objective: p.objective, description: p.description,
    problem_statement: p.problemStatement, tracks: p.tracks, skills: p.skills, format: p.format, duration_weeks: p.durationWeeks,
    min_team_size: p.minTeamSize, max_team_size: p.maxTeamSize, audience: p.audience, deliverables: p.deliverables, keywords: p.keywords,
  });
}
const refsFrom = (payload) => (Array.isArray(payload?.refs) ? payload.refs.slice(0, 3) : []);

/** The draft the panel holds, rebuilt from the payload, with warnings recomputed on the server. */
async function draftFrom(payload, issue) {
  const plan = planFrom(payload);
  const refs = refsFrom(payload);
  const d = payload?.draft ?? {};
  const timeline = Array.isArray(d.timeline?.milestones) ? d.timeline : null;
  const rubric = Array.isArray(d.rubric?.criteria) ? d.rubric : null;
  const prizes = Array.isArray(d.prizes?.tiers) ? d.prizes : null;
  return { plan, refs, timeline, rubric, prizes, warnings: planWarnings({ plan, timeline, rubric }, issueBrief(issue), refs) };
}

function adfFor(draft, issueKey) {
  let doc = planAdf(draft, issueKey);
  if (JSON.stringify(doc).length > ADF_LIMIT) doc = planAdf({ ...draft, rubric: draft.rubric && { ...draft.rubric,
    criteria: draft.rubric.criteria.map((k) => ({ ...k, levels: {} })) } }, issueKey);
  if (JSON.stringify(doc).length > ADF_LIMIT) throw new ProgramError('The plan is too long for one Jira comment. Generate again for a shorter plan.');
  return doc;
}

// ------------------------------------------------------------------ resolver functions

export async function programsDesign({ context }) {
  const issueKey = issueKeyOf(context);
  try {
    const issue = await readIssue(issueKey);
    const r = await designFromIssue(issue);
    return { ok: true, issueKey, duedate: issue.duedate, ...r };
  } catch (e) {
    return fail('programsDesign', e);
  }
}

export async function programsDetail({ payload, context }) {
  const part = payload?.part;
  try {
    if (!PARTS[part]) throw new ProgramError(`Unknown part "${part}".`);
    const plan = planFrom(payload);
    const refs = refsFrom(payload);
    let duedate = null;
    if (part === 'timeline') duedate = (await readIssue(issueKeyOf(context))).duedate;   // dates come from Jira, not the browser
    const result = await PARTS[part](plan, refs, { duedate, fetchImpl: ibFetch });
    return { ok: true, part, result };
  } catch (e) {
    return { ...fail(`programsDetail:${part}`, e), part };
  }
}

export async function programsSaveComment({ payload, context }) {
  const issueKey = issueKeyOf(context);
  try {
    const issue = await readIssue(issueKey);
    const draft = await draftFrom(payload, issue);
    try { await addComment(issueKey, adfFor(draft, issueKey)); } catch (e) {
      if (e instanceof ProgramError) throw e;
      throw new ProgramError(`Jira refused the comment (${e?.message ?? e}).`);
    }
    return { ok: true, issueKey, labelled: await label(issueKey) };
  } catch (e) {
    return fail('programsSaveComment', e);
  }
}

/** Stage label on the source issue, best effort: the plan is already saved when this runs. */
async function label(issueKey) {
  try { await addLabel(issueKey, STAGE_LABEL); return true; } catch (e) { console.warn('addLabel', e); return false; }
}

async function pickIssueType(projectKey) {
  const res = await jira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  if (!res.ok) throw new ProgramError(`Jira answered HTTP ${res.status} when reading the project's issue types.`);
  const body = await res.json();
  const types = (body.issueTypes ?? body.values ?? []).filter((x) => !x.subtask);
  const by = (re) => types.find((x) => re.test(x.name));
  const type = by(/^epic$/i) ?? by(/^task$/i) ?? by(/^story$/i) ?? types[0];
  if (!type) throw new ProgramError(`You cannot create issues in project ${projectKey}.`);
  return type;
}

export async function programsCreateIssue({ payload, context }) {
  const issueKey = issueKeyOf(context);
  try {
    const issue = await readIssue(issueKey);
    if (!issue.projectKey) throw new ProgramError('Could not tell which project this issue is in.');
    const draft = await draftFrom(payload, issue);
    const type = await pickIssueType(issue.projectKey);
    const fields = { project: { key: issue.projectKey }, issuetype: { id: type.id },
      summary: `Hackathon: ${draft.plan.programName}`.slice(0, 250), description: adfFor(draft, issueKey) };
    let res = await jira(route`/rest/api/3/issue`, { method: 'POST', body: JSON.stringify({ fields: { ...fields, labels: ['industrybridge', 'hackathon'] } }) });
    if (res.status === 400) res = await jira(route`/rest/api/3/issue`, { method: 'POST', body: JSON.stringify({ fields }) });   // labels not on the create screen
    if (!res.ok) throw new ProgramError(`Jira answered HTTP ${res.status} when creating the plan issue.`);
    const created = await res.json();
    const link = await jira(route`/rest/api/3/issueLink`, { method: 'POST', body: JSON.stringify({
      type: { name: 'Relates' }, inwardIssue: { key: created.key }, outwardIssue: { key: issueKey } }) });
    return { ok: true, key: created.key, type: type.name, linked: link.ok, labelled: await label(issueKey) };
  } catch (e) {
    return fail('programsCreateIssue', e);
  }
}

// ------------------------------------------------------------------ Rovo action "design-hackathon"

/** Whole plan in one go (core, then timeline, rubric and prizes in parallel). Reads only: never writes to Jira. */
export async function designHackathonAction(payload) {
  const issueKey = String(payload?.issueKey ?? payload?.context?.jira?.issueKey ?? '').trim().toUpperCase();
  const idea = String(payload?.idea ?? '').trim();
  try {
    let issue;
    if (issueKey) issue = await readIssue(issueKey);
    else if (idea.length >= 10) issue = { summary: idea.slice(0, 300), description: idea, duedate: null, labels: [] };
    else return 'Error: open a Jira issue or describe the hackathon idea in a sentence, then ask again.';
    // One Rovo action must finish inside Forge's 25 s: the core plan gets ~10 s, the three parts share what is left
    // (in parallel). A part that runs out of time is left out and named in the answer, never invented.
    const t0 = Date.now();
    const core = await designFromIssue(issue, { budgetMs: 10_000 });
    const budgetMs = Math.max(3_000, 21_000 - (Date.now() - t0));
    const [timeline, rubric, prizes] = await Promise.all(Object.values(PARTS).map((f) =>
      f(core.plan, core.refs, { duedate: issue.duedate, fetchImpl: ibFetch, budgetMs }).catch(() => null)));
    const warnings = planWarnings({ plan: core.plan, timeline, rubric }, issueBrief(issue), core.refs);
    return planForAgent({ ...core, timeline, rubric, prizes, warnings }, issueKey || null);
  } catch (e) {
    return `Error: ${fail('designHackathonAction', e).error}`;
  }
}
