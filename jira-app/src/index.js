// IndustryBridge for Jira · backend functions (Forge resolver for the issue panel + Rovo action).
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { searchExperts, issueQuery, shortlistComment, expertsForAgent, MatchError } from './lib/match.js';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

async function readIssue(issueKey) {
  if (!ISSUE_KEY.test(issueKey ?? '')) throw new MatchError(`"${issueKey}" is not a Jira issue key.`);
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404) throw new MatchError(`Issue ${issueKey} was not found, or you cannot see it.`);
  if (!res.ok) throw new MatchError(`Jira answered HTTP ${res.status} when reading ${issueKey}.`);
  const issue = await res.json();
  return { summary: issue.fields?.summary ?? '', description: issue.fields?.description ?? null };
}

async function expertsForIssue(issueKey, limit = 3) {
  const { summary, description } = await readIssue(issueKey);
  return searchExperts(issueQuery(summary, description), { limit, fetchImpl: api.fetch });
}

const fail = (e) => ({ ok: false, error: e instanceof MatchError ? e.message : 'Something went wrong. Please try again.' });

const resolver = new Resolver();

resolver.define('findExperts', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  try {
    return { ok: true, issueKey, experts: await expertsForIssue(issueKey) };
  } catch (e) {
    console.error('findExperts', e);
    return fail(e);
  }
});

resolver.define('addShortlist', async ({ payload, context }) => {
  const issueKey = context?.extension?.issue?.key;
  const experts = Array.isArray(payload?.experts) ? payload.experts.slice(0, 5) : [];
  if (!experts.length) return { ok: false, error: 'Find experts first.' };
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: shortlistComment(experts, issueKey) }),
    });
    if (!res.ok) throw new MatchError(`Jira answered HTTP ${res.status} when adding the comment.`);
    return { ok: true };
  } catch (e) {
    console.error('addShortlist', e);
    return fail(e);
  }
});

export const handler = resolver.getDefinitions();

/** Rovo action "find-experts": by issue key (given, or the issue in view) or by free text. */
export async function findExpertsAction(payload) {
  const issueKey = String(payload?.issueKey ?? payload?.context?.jira?.issueKey ?? '').trim().toUpperCase();
  const query = String(payload?.query ?? '').trim();
  try {
    if (issueKey) return expertsForAgent(await expertsForIssue(issueKey), `issue ${issueKey}`);
    if (query) return expertsForAgent(await searchExperts(query, { limit: 3, fetchImpl: api.fetch }), 'the description');
    return 'Error: open a Jira issue or describe the problem, then ask again.';
  } catch (e) {
    console.error('findExpertsAction', e);
    return `Error: ${fail(e).error}`;
  }
}
