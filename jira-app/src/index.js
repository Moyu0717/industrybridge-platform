// IndustryBridge for Jira · backend functions: the issue panel's resolver, Rovo actions (also served as Rovo MCP tools).
import Resolver from '@forge/resolver';
import {
  searchExperts, searchPartners, searchPapers, bridgePlan, planComment,
  expertsForAgent, planForAgent, forAgent, MatchError,
} from './lib/match.js';
import { forgeFetch, issueText, addComment, addLabel, setSite } from './lib/jira.js';
import { loadBrief, generateBrief, postBrief, applyRoute, scopeIssueAction } from './features/brief/backend.js';
import { teamsSuggest, teamsAddPlan, suggestTeamAction } from './features/teams/backend.js';
import {
  programsDesign, programsDetail, programsSaveComment, programsCreateIssue, designHackathonAction,
} from './features/programs/backend.js';
import { dashboardOverview } from './features/dashboard/backend.js';
import * as proposals from './features/proposals/backend.js';

const opts = forgeFetch;

const fail = (e) => ({ ok: false, error: e instanceof MatchError ? e.message : 'Something went wrong. Please try again.' });
const keyOf = (context) => context?.extension?.issue?.key;

const resolver = new Resolver();
// Every resolver call first records which Jira site it is for (see lib/jira.js setSite).
const define = resolver.define.bind(resolver);
resolver.define = (key, fn) => define(key, (req) => { setSite(req?.context?.cloudId); return fn(req); });
const withSite = (fn) => (payload, ctx) => { setSite(payload?.context?.cloudId ?? ctx?.installContext?.split('/')[1]); return fn(payload, ctx); };

resolver.define('bridgePlan', async ({ context }) => {
  const issueKey = keyOf(context);
  try {
    const t0 = Date.now();
    const plan = await bridgePlan(await issueText(issueKey), opts);
    return { ok: true, issueKey, ms: Date.now() - t0, ...plan };
  } catch (e) {
    console.error('bridgePlan', e);
    return fail(e);
  }
});

// First version's endpoint, kept so an older panel still works during an upgrade.
resolver.define('findExperts', async ({ context }) => {
  const issueKey = keyOf(context);
  try {
    return { ok: true, issueKey, experts: await searchExperts(await issueText(issueKey), opts) };
  } catch (e) {
    console.error('findExperts', e);
    return fail(e);
  }
});

resolver.define('addShortlist', async ({ payload, context }) => {
  const issueKey = keyOf(context);
  const cap = (a) => (Array.isArray(a) ? a.slice(0, 5) : []);
  const plan = { experts: cap(payload?.experts), partners: cap(payload?.partners), papers: cap(payload?.papers) };
  if (!plan.experts.length && !plan.partners.length) return { ok: false, error: 'Build the plan first.' };
  try {
    await addComment(issueKey, planComment(plan, issueKey));
    await addLabel(issueKey, 'ib-matched');
    return { ok: true };
  } catch (e) {
    console.error('addShortlist', e);
    return fail(e);
  }
});

// Feature agents (each in src/features/<name>; see its WIRING.md).
resolver.define('brief.load', loadBrief);
resolver.define('brief.generate', generateBrief);
resolver.define('brief.post', postBrief);
resolver.define('brief.route', applyRoute);
resolver.define('teamsSuggest', teamsSuggest);
resolver.define('teamsAddPlan', teamsAddPlan);
resolver.define('programsDesign', programsDesign);
resolver.define('programsDetail', programsDetail);
resolver.define('programsSaveComment', programsSaveComment);
resolver.define('programsCreateIssue', programsCreateIssue);
resolver.define('dashboardOverview', dashboardOverview);
resolver.define('proposals.compare', proposals.compareProposals);
resolver.define('proposals.verifyAgent', proposals.verifyPartnerAgent);
resolver.define('proposals.postComparison', proposals.postComparison);
resolver.define('proposals.postTrust', proposals.postTrustCard);
resolver.define('proposals.choose', proposals.chooseProposal);

export const handler = resolver.getDefinitions();
const scopeIssueActionSited = withSite(scopeIssueAction);
const suggestTeamActionSited = withSite(suggestTeamAction);
const designHackathonActionSited = withSite(designHackathonAction);
export { scopeIssueActionSited as scopeIssueAction, suggestTeamActionSited as suggestTeamAction, designHackathonActionSited as designHackathonAction };
export const compareProposalsAction = proposals.compareProposalsAction;
export const verifyAgentAction = proposals.verifyAgentAction;

// ---------------------------------------------------------------- Rovo actions (also Rovo MCP tools)
const inputKey = (payload) => String(payload?.issueKey ?? payload?.context?.jira?.issueKey ?? '').trim().toUpperCase();

async function problemText(payload) {
  const issueKey = inputKey(payload);
  if (issueKey) return { text: await issueText(issueKey), source: `issue ${issueKey}` };
  const query = String(payload?.query ?? '').trim();
  if (query) return { text: query, source: 'the description' };
  throw new MatchError('Open a Jira issue or describe the problem, then ask again.');
}

const asAction = (name, fn) => async (payload) => {
  try {
    return await fn(payload);
  } catch (e) {
    console.error(name, e);
    return `Error: ${fail(e).error}`;
  }
};

export const findExpertsAction = asAction('findExperts', async (payload) => {
  const { text, source } = await problemText(payload);
  return expertsForAgent(await searchExperts(text, opts), source);
});

export const findCompaniesAction = asAction('findCompanies', async (payload) => {
  const { text, source } = await problemText(payload);
  const state = String(payload?.state ?? '').trim() || undefined;
  const partners = await searchPartners(text, { ...opts, state });
  return forAgent('solutionCompanies', partners.map(({ company, state: s, size, services, reason, website, demo }) =>
    ({ company, state: s, size, services, reason, website, demoData: demo })), source);
});

export const findResearchAction = asAction('findResearch', async (payload) => {
  const topic = String(payload?.topic ?? '').trim();
  if (!topic) throw new MatchError('Give a research topic, e.g. "solder joint defect detection".');
  return forAgent('papers', await searchPapers(topic, opts), `topic "${topic}"`);
});

export const bridgePlanAction = asAction('bridgePlan', async (payload) => {
  const { text, source } = await problemText(payload);
  return planForAgent(await bridgePlan(text, opts), source);
});

export const postPlanAction = asAction('postPlan', async (payload) => {
  const issueKey = inputKey(payload);
  if (!issueKey) throw new MatchError('Open the Jira issue to post the plan on.');
  const plan = await bridgePlan(await issueText(issueKey), opts);
  await addComment(issueKey, planComment(plan, issueKey));
  await addLabel(issueKey, 'ib-matched');
  return `Posted the IndustryBridge plan on ${issueKey}: ${plan.experts.length} experts, ${plan.partners.length} companies, ${plan.papers.length} papers.`;
});
