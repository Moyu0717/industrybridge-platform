// IndustryBridge for Jira · Proposal Analyst service: the backend steps with their Jira and network calls passed in,
// so tests run without Forge. backend.js wires the real ones.
import { MatchError } from '../../lib/match.js';
import { collectProposals, compare, comparisonComment, problemFrom, PROPOSAL_TEMPLATE } from './analyst.js';
import { looksLikeAgentUrl, trustComment } from './trust.js';

export const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
export const LABEL_COMPARING = 'ib-comparing';
export const LABEL_SELECTED = 'ib-selected';
const MAX_AGENT_CHECKS = 6;

export function checkKey(issueKey) {
  if (!ISSUE_KEY.test(issueKey ?? '')) throw new MatchError(`"${issueKey ?? ''}" is not a Jira issue key.`);
  return issueKey;
}

/** Trust cards for the agent addresses named in the proposals (each address once, at most six). */
export async function trustForProposals(proposals, verify) {
  const urls = [...new Set(proposals.map((p) => p.agentUrl).filter(Boolean))].slice(0, MAX_AGENT_CHECKS);
  const entries = await Promise.all(urls.map(async (u) => {
    if (!looksLikeAgentUrl(u)) return [u, { verdict: 'red', label: 'Do not connect', reasons: ['Not a public HTTPS address, so it is not contacted.'], checks: [] }];
    try { return [u, await verify(u)]; } catch (e) { return [u, { error: e instanceof MatchError ? e.message : 'check failed' }]; }
  }));
  return Object.fromEntries(entries);
}

/**
 * deps: readIssue(key) → { summary, description }, readComments(key) → Jira comments, readSubtasks(key) → issues,
 * verify(url) → trust card.
 */
export async function analyse(issueKey, deps) {
  checkKey(issueKey);
  const [issue, comments, subtasks] = await Promise.all([deps.readIssue(issueKey), deps.readComments(issueKey), deps.readSubtasks(issueKey)]);
  const problem = problemFrom(issue.summary, issue.description);
  const proposals = collectProposals({ comments, subtasks });
  const trust = await trustForProposals(proposals, deps.verify);
  const result = compare(problem, proposals, trust);
  return {
    issueKey,
    problem: { summary: problem.summary, requirements: problem.requirements.map((r) => r.text), keyTerms: problem.keyTerms.slice(0, 10).map((t) => t.term) },
    result,
    sources: { comments: proposals.filter((p) => p.source === 'comment').length, subtasks: proposals.filter((p) => p.source === 'subtask').length },
    template: PROPOSAL_TEMPLATE,
  };
}

/** On the user's click: post the comparison as a comment and label the issue ib-comparing. */
export async function postComparison(issueKey, deps) {
  const a = await analyse(issueKey, deps);
  if (!a.result.ranked.length) throw new MatchError('There are no proposals on this issue to compare yet.');
  await deps.addComment(issueKey, comparisonComment(a.result, issueKey));
  await deps.addLabel(issueKey, LABEL_COMPARING).catch((e) => console.error('addLabel', e));
  return a;
}

/** On the user's click: post a trust card and label the issue ib-comparing. */
export async function postTrust(issueKey, url, deps) {
  checkKey(issueKey);
  const card = await deps.verify(url);
  await deps.addComment(issueKey, trustComment(card, issueKey));
  await deps.addLabel(issueKey, LABEL_COMPARING).catch((e) => console.error('addLabel', e));
  return card;
}

/**
 * On the user's click: record in Jira that the team chose a proposal (comment + label ib-selected). This does not
 * accept any offer in IndustryBridge: the team does that in its Bid Room.
 */
export async function chooseProposal(issueKey, proposalId, deps) {
  const a = await analyse(issueKey, deps);
  const p = a.result.ranked.find((r) => r.id === proposalId);
  if (!p) throw new MatchError('That proposal is no longer on the issue. Compare again.');
  const t = (s, marks) => ({ type: 'text', text: String(s), ...(marks ? { marks } : {}) });
  const rec = a.result.recommendation;
  const money = p.price ? `${p.price.currency} ${Math.round(p.price.amount).toLocaleString('en-MY')}` : 'no price given';
  await deps.addComment(issueKey, { type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [t('Proposal chosen: ', [{ type: 'strong' }]), t(`${p.name} (${money}${p.weeks != null ? `, ${p.weeks} weeks` : ''}), ranked #${p.rank} with ${p.scores.total}/100.`)] },
    ...(rec && rec.id !== p.id ? [{ type: 'paragraph', content: [t(`IndustryBridge had recommended ${rec.name} (${rec.total}/100); the team chose differently.`)] }] : []),
    { type: 'paragraph', content: [t('Recorded in Jira only. No offer was accepted: confirm the deal with the partner in IndustryBridge.', [{ type: 'em' }])] },
  ] });
  await deps.addLabel(issueKey, LABEL_SELECTED).catch((e) => console.error('addLabel', e));
  return { chosen: p.id, name: p.name };
}
