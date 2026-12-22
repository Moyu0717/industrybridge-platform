// IndustryBridge for Jira · "Suggest a team" backend (resolver functions + Rovo action).
// 1. Reads the issue (as the user), 2. works out the roles and skills it needs in code (plan.js, no model call),
// 3. asks the IndustryBridge backend (ib-data, tool find_teammates) for students under its matching rule
//    (students.js). Only derived skill words go there, never the issue text. With the public key the backend answers
//    "Log in to use this tool." for students; the panel then shows the roles-only plan and says why.
// Writes (comment + labels ib-team / ib-selected) happen only from the panel's buttons.
import api, { route } from '@forge/api';
import { MatchError, issueQuery } from '../../lib/match.js';
import { addComment, addLabel } from '../../lib/jira.js';
import { blueprint, staffTeam, teamComment, teamForAgent } from './plan.js';
import { findStudents } from './students.js';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

async function readIssue(issueKey) {
  if (!ISSUE_KEY.test(issueKey ?? '')) throw new MatchError(`"${issueKey}" is not a Jira issue key.`);
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404) throw new MatchError(`Issue ${issueKey} was not found, or you cannot see it.`);
  if (!res.ok) throw new MatchError(`Jira answered HTTP ${res.status} when reading ${issueKey}.`);
  const issue = await res.json();
  return issueQuery(issue.fields?.summary ?? '', issue.fields?.description ?? null);
}

async function suggest(issueKey, program, fetchImpl) {
  const text = await readIssue(issueKey);
  if (!text) throw new MatchError('The issue has no summary or description to plan a team from.');
  const plan = blueprint(text);
  const found = await findStudents(program, plan.skills, { fetchImpl });
  const team = found.students?.length ? staffTeam(plan, found.students) : null;
  return {
    plan, team,
    studentsChecked: found.students?.length ?? 0,
    studentsNote: found.unavailable ?? (found.students && !found.students.length ? 'No students in this program are looking for a team right now.' : null),
    loginRequired: !!found.loginRequired,
  };
}

const fail = (e) => ({ ok: false, error: e instanceof MatchError ? e.message : 'Something went wrong. Please try again.' });
const cleanProgram = (p) => String(p ?? '').trim().slice(0, 64);

/** Resolver "teamsSuggest": payload { program? } on the issue in view. */
export async function teamsSuggest({ payload, context }) {
  const issueKey = context?.extension?.issue?.key;
  try {
    return { ok: true, issueKey, ...(await suggest(issueKey, cleanProgram(payload?.program), api.fetch)) };
  } catch (e) {
    console.error('teamsSuggest', e);
    return fail(e);
  }
}

/**
 * Resolver "teamsAddPlan": payload { plan, team?, choose? }. Writes the plan as a comment and labels the issue ib-team;
 * with choose (a staffed team the user picked) also ib-selected. Only called from the panel's buttons.
 */
export async function teamsAddPlan({ payload, context }) {
  const issueKey = context?.extension?.issue?.key;
  const plan = payload?.plan;
  if (!plan || !Array.isArray(plan.slots) || !plan.slots.length) return { ok: false, error: 'Suggest a team first.' };
  const safePlan = { ...plan, slots: plan.slots.slice(0, 6) };
  const team = payload?.team && Array.isArray(payload.team.members) && payload.team.members.length
    ? { ...payload.team, members: payload.team.members.slice(0, 6) } : null;
  const choose = payload?.choose === true && !!team;
  try {
    if (!ISSUE_KEY.test(issueKey ?? '')) throw new MatchError('Open a Jira issue first.');
    await addComment(issueKey, teamComment(safePlan, team, issueKey, { chosen: choose }));
    await addLabel(issueKey, 'ib-team');
    if (choose) await addLabel(issueKey, 'ib-selected');
    return { ok: true, labels: choose ? ['ib-team', 'ib-selected'] : ['ib-team'] };
  } catch (e) {
    console.error('teamsAddPlan', e);
    return fail(e);
  }
}

/** Rovo action "suggest-team": by issue key (given, or the issue in view), optional program code. Read only. */
export async function suggestTeamAction(payload) {
  const issueKey = String(payload?.issueKey ?? payload?.context?.jira?.issueKey ?? '').trim().toUpperCase();
  if (!issueKey) return 'Error: open a Jira issue or give its key, then ask again.';
  try {
    const r = await suggest(issueKey, cleanProgram(payload?.program), api.fetch);
    return teamForAgent(r.plan, r.team, `issue ${issueKey}`);
  } catch (e) {
    console.error('suggestTeamAction', e);
    return `Error: ${fail(e).error}`;
  }
}
