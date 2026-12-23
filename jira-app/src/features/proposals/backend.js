// IndustryBridge for Jira · Proposal Analyst + trust card: resolver functions ({ payload, context }) and Rovo actions.
// Wiring (resolver keys, manifest snippet): WIRING.md. Reads are as the user; writes happen only on a user's click.
import api, { route } from '@forge/api';
import { MatchError } from '../../lib/match.js';
import { readIssue, addComment, addLabel, forgeFetch } from '../../lib/jira.js';
import { comparisonForAgent } from './analyst.js';
import { verifyAgent } from './trust.js';
import * as service from './service.js';

async function jiraJson(path, what) {
  const res = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new MatchError(`Jira answered HTTP ${res.status} when reading ${what}.`);
  return res.json();
}

/** The live dependencies: Jira as the user, ib-trust through Forge's fetch (declared egress only). */
export const liveDeps = {
  readIssue: (key) => readIssue(key),
  async readComments(key) {
    const out = [];
    for (let startAt = 0; startAt < 300; startAt += 100) {
      const page = await jiraJson(route`/rest/api/3/issue/${key}/comment?startAt=${startAt}&maxResults=100&orderBy=created`, `the comments of ${key}`);
      out.push(...(page.comments ?? []));
      if (out.length >= (page.total ?? 0) || !(page.comments ?? []).length) break;
    }
    return out;
  },
  async readSubtasks(key) {
    const jql = `parent = ${key} ORDER BY created ASC`;
    const page = await jiraJson(route`/rest/api/3/search/jql?jql=${jql}&fields=summary,description,created&maxResults=50`, `the subtasks of ${key}`)
      .catch((e) => { console.warn('readSubtasks', e); return { issues: [] }; });
    return page.issues ?? [];
  },
  verify: (url) => verifyAgent(url, forgeFetch),
  addComment,
  addLabel,
};

const fail = (where, e) => {
  console.error(where, e);
  return { ok: false, error: e instanceof MatchError ? e.message : 'Something went wrong. Please try again.' };
};
const keyOf = (context) => context?.extension?.issue?.key;

/** Resolver "proposals.compare": rank the proposals on the issue in view. Read only. */
export async function compareProposals({ context }) {
  try { return { ok: true, ...(await service.analyse(keyOf(context), liveDeps)) }; } catch (e) { return fail('compareProposals', e); }
}

/** Resolver "proposals.verifyAgent": a trust card for an agent address (payload.url). Nothing is written to Jira. */
export async function verifyPartnerAgent({ payload }) {
  try { return { ok: true, card: await liveDeps.verify(payload?.url) }; } catch (e) { return fail('verifyPartnerAgent', e); }
}

/** Resolver "proposals.postComparison": on click, comment the ranked table + label ib-comparing. */
export async function postComparison({ context }) {
  try { const a = await service.postComparison(keyOf(context), liveDeps); return { ok: true, ...a }; } catch (e) { return fail('postComparison', e); }
}

/** Resolver "proposals.postTrust": on click, comment the trust card for payload.url + label ib-comparing. */
export async function postTrustCard({ payload, context }) {
  try { return { ok: true, card: await service.postTrust(keyOf(context), payload?.url, liveDeps) }; } catch (e) { return fail('postTrustCard', e); }
}

/** Resolver "proposals.choose": on click, record the team's choice (payload.id) + label ib-selected. Accepts no offer. */
export async function chooseProposal({ payload, context }) {
  try { return { ok: true, ...(await service.chooseProposal(keyOf(context), String(payload?.id ?? ''), liveDeps)) }; } catch (e) { return fail('chooseProposal', e); }
}

// ---------------------------------------------------------------- Rovo actions (also Rovo MCP tools)

/** Action "compare-proposals": by issue key (given, or the issue in view). Read only. */
export async function compareProposalsAction(payload) {
  const issueKey = String(payload?.issueKey ?? payload?.context?.jira?.issueKey ?? '').trim().toUpperCase();
  try {
    if (!issueKey) return 'Error: open a Jira issue or give its key, then ask again.';
    const a = await service.analyse(issueKey, liveDeps);
    return comparisonForAgent(a.result, issueKey);
  } catch (e) {
    return `Error: ${fail('compareProposalsAction', e).error}`;
  }
}

/** Action "verify-agent": trust card for a partner's agent network address. */
export async function verifyAgentAction(payload) {
  try {
    const c = await liveDeps.verify(String(payload?.url ?? '').trim());
    return JSON.stringify({ verdict: c.verdict, label: c.label, summary: c.summary, network: c.networkUrl,
      checks: c.checks.map((x) => `${x.label}: ${x.status}`), reasons: c.reasons, note: c.note });
  } catch (e) {
    return `Error: ${fail('verifyAgentAction', e).error}`;
  }
}
