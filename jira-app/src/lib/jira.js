// IndustryBridge for Jira · shared Jira helpers for every feature (always as the user, so Jira permissions apply).
// Stage labels (added on the user's click, read by the overview page):
//   ib-scoped, ib-matched, ib-hackathon, ib-team, ib-comparing, ib-selected
import api, { route } from '@forge/api';
import { issueQuery, MatchError } from './match.js';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
export const STAGE_LABELS = ['ib-scoped', 'ib-matched', 'ib-hackathon', 'ib-team', 'ib-comparing', 'ib-selected'];

// The Jira site running this call. agent-llm gives the Jira app its own quota per site (headers x-ib-client and
// x-ib-site; the backend hashes the id and never stores it). One Forge invocation runs at a time per instance.
let currentSite = null;
export function setSite(cloudId) {
  currentSite = /^[A-Za-z0-9-]{8,64}$/.test(String(cloudId ?? '')) ? String(cloudId) : null;
}

/** Forge's fetch (declared egress only) that tags IndustryBridge AI-router calls with the Jira site. */
export function ibFetch(url, init = {}) {
  if (currentSite && String(url).includes('/functions/v1/agent-llm')) {
    init = { ...init, headers: { ...(init.headers ?? {}), 'x-ib-client': 'jira-forge', 'x-ib-site': currentSite } };
  }
  return api.fetch(url, init);
}

/** For the backend calls in lib/match.js. */
export const forgeFetch = { fetchImpl: ibFetch };

export function checkKey(issueKey) {
  if (!ISSUE_KEY.test(issueKey ?? '')) throw new MatchError(`"${issueKey}" is not a Jira issue key.`);
  return issueKey;
}

export async function readIssue(issueKey, fields = 'summary,description') {
  checkKey(issueKey);
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=${fields}`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404) throw new MatchError(`Issue ${issueKey} was not found, or you cannot see it.`);
  if (!res.ok) throw new MatchError(`Jira answered HTTP ${res.status} when reading ${issueKey}.`);
  const issue = await res.json();
  return { key: issue.key, summary: issue.fields?.summary ?? '', description: issue.fields?.description ?? null, fields: issue.fields ?? {} };
}

/** Summary + description as plain text, for matching. */
export async function issueText(issueKey) {
  const { summary, description } = await readIssue(issueKey);
  return issueQuery(summary, description);
}

export async function addComment(issueKey, adf) {
  checkKey(issueKey);
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adf }),
  });
  if (!res.ok) throw new MatchError(`Jira answered HTTP ${res.status} when adding the comment.`);
  return res.json();
}

/** Adds one stage label. A failure here never undoes the comment it goes with: it is only logged. */
export async function addLabel(issueKey, label) {
  checkKey(issueKey);
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}`, {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ update: { labels: [{ add: label }] } }),
    });
    if (!res.ok) console.warn('addLabel', issueKey, label, res.status);
    return res.ok;
  } catch (e) {
    console.warn('addLabel', issueKey, label, e);
    return false;
  }
}
