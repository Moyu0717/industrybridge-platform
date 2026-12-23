// IndustryBridge for Jira · Scoper + Router: resolver functions ({ payload, context }) and a Rovo action.
// Reads the issue as the user; writes (comment, labels, issue property) only when the user clicks.
import api, { route } from '@forge/api';
import { addComment, addLabel, readIssue , ibFetch } from '../../lib/jira.js';
import { MatchError } from '../../lib/match.js';
import {
  BriefError, BRIEF_PROPERTY, ROUTES, briefComment, briefForAgent, generateBriefFor, questionsComment, sanitizeBrief,
} from './brief.js';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const FIELDS = 'summary,description,issuetype,priority,duedate,labels';
/** The stage label the overview page tracks (shared across features). */
export const STAGE_LABEL = 'ib-scoped';

const keyOf = (context, payload) => {
  const k = String(context?.extension?.issue?.key ?? payload?.issueKey ?? '').trim().toUpperCase();
  if (!ISSUE_KEY.test(k)) throw new BriefError(`"${k}" is not a Jira issue key.`);
  return k;
};
const fail = (where, e) => {
  console.error(`brief.${where}`, e);
  return { ok: false, error: e instanceof BriefError || e instanceof MatchError ? e.message : 'Something went wrong. Please try again.' };
};

async function readIssueFields(issueKey) {
  return { fields: (await readIssue(issueKey, FIELDS)).fields };
}

/** The last saved brief on the issue (issue property), or null. */
async function readSaved(issueKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${BRIEF_PROPERTY}`, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) return null;
  const body = await res.json().catch(() => null);
  try { return body?.value ? sanitizeBrief(body.value) : null; } catch { return null; }
}

async function saveProperty(issueKey, brief) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${BRIEF_PROPERTY}`, {
    method: 'PUT', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(brief),
  });
  if (!res.ok) throw new BriefError(`Jira answered HTTP ${res.status} when saving the brief.`);
}

/** brief.load: the brief saved on this issue, if any (read only). */
export async function loadBrief({ payload, context }) {
  try {
    const issueKey = keyOf(context, payload);
    return { ok: true, issueKey, brief: await readSaved(issueKey) };
  } catch (e) { return fail('load', e); }
}

/** brief.generate: reads the issue and asks the AI router for a brief. Writes nothing. */
export async function generateBrief({ payload, context }) {
  try {
    const issueKey = keyOf(context, payload);
    const issue = await readIssueFields(issueKey);
    return { ok: true, issueKey, brief: await generateBriefFor(issue, { fetchImpl: ibFetch }) };
  } catch (e) { return fail('generate', e); }
}

/**
 * brief.post (on click): posts the brief as a comment, saves it on the issue and adds the ib-scoped label.
 * payload: { brief, kind: 'brief' | 'questions' }.
 */
export async function postBrief({ payload, context }) {
  try {
    const issueKey = keyOf(context, payload);
    const brief = sanitizeBrief(payload?.brief);
    const kind = payload?.kind === 'questions' ? 'questions' : 'brief';
    await addComment(issueKey, kind === 'questions' ? questionsComment(brief, issueKey) : briefComment(brief, issueKey));
    const warnings = [];
    if (kind === 'brief') {
      await saveProperty(issueKey, brief).catch((e) => warnings.push(e.message));
      if (!(await addLabel(issueKey, STAGE_LABEL))) warnings.push(`The label ${STAGE_LABEL} could not be added.`);
    }
    return { ok: true, issueKey, kind, warnings };
  } catch (e) { return fail('post', e); }
}

/** brief.route (on click): labels the issue with the chosen route, e.g. ib-route-research, plus ib-scoped. */
export async function applyRoute({ payload, context }) {
  try {
    const issueKey = keyOf(context, payload);
    const r = ROUTES[payload?.route];
    if (!r) throw new BriefError('Pick a route first.');
    if (!(await addLabel(issueKey, r.label_tag))) throw new BriefError(`Jira did not accept the label ${r.label_tag}.`);
    await addLabel(issueKey, STAGE_LABEL);
    return { ok: true, issueKey, label: r.label_tag };
  } catch (e) { return fail('route', e); }
}

/** Rovo action "scope-issue": brief + route advice for an issue (given key, or the one in view). Writes nothing. */
export async function scopeIssueAction(payload) {
  try {
    const issueKey = keyOf(null, { issueKey: payload?.issueKey || payload?.context?.jira?.issueKey });
    const brief = await generateBriefFor(await readIssueFields(issueKey), { fetchImpl: ibFetch });
    return briefForAgent(brief, issueKey);
  } catch (e) { return `Error: ${fail('action', e).error}`; }
}
