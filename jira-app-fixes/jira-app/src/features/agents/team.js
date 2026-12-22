// IndustryBridge for Jira · the Rovo agent team. One source of truth for the manifest snippet (snippet.mjs),
// the "Agent team" panel (View.jsx) and the tests. Pure data + pure functions: no Forge imports.

/** Rovo actions that only read. Agents started by Jira Automation can only use these (Forge: non-GET actions are skipped there). */
export const READ_ACTIONS = [
  'bridge-plan', 'find-experts', 'find-companies', 'find-research', 'scope-issue', 'suggest-team',
  'design-hackathon', 'compare-proposals', 'verify-agent',
];
/** Rovo actions that write to Jira. Each one runs only after the user says so in the chat. */
export const WRITE_ACTIONS = ['post-plan'];

// Stage labels the panel adds on the user's click (agreed convention). Furthest stage wins.
export const STAGES = ['ib-scoped', 'ib-matched', 'ib-hackathon', 'ib-team', 'ib-comparing', 'ib-selected'];

/**
 * The team. `key` is the rovo:agent module key; the lead keeps the original key so existing chats and
 * automation rules keep working. Names are at most 30 characters (Forge limit).
 */
export const AGENTS = [
  {
    key: 'industrybridge-matchmaker',
    name: 'IndustryBridge Concierge',
    short: 'Concierge',
    role: 'Lead agent. Reads where the issue is, runs the whole pipeline or hands off to the right specialist.',
    icon: 'concierge.svg',
    prompt: 'concierge.md',
    actions: [...READ_ACTIONS, ...WRITE_ACTIONS],
    starters: [
      'Who can solve this issue?',
      'Run the full IndustryBridge pipeline on this issue',
      'Which IndustryBridge agent should I talk to next?',
    ],
    followUpPrompt: 'Suggest up to three short next steps the user can ask for, each naming the IndustryBridge agent that does it.',
    handsOffTo: ['ib-scoper', 'ib-matchmaker', 'ib-program-designer', 'ib-team-builder', 'ib-proposal-analyst', 'ib-trust-guard'],
  },
  {
    key: 'ib-scoper',
    name: 'Bridge Scoper',
    short: 'Scoper',
    role: 'Turns a messy issue into a problem brief, lists what is missing and picks the route.',
    icon: 'scoper.svg',
    prompt: 'scoper.md',
    actions: ['scope-issue'],
    starters: [
      'Scope this issue',
      'What is missing from this issue?',
      'Which route fits: researcher, company or hackathon?',
    ],
    followUpPrompt: 'Suggest asking the missing questions back to the reporter, or handing the brief to the agent the route points to.',
    handsOffTo: ['ib-matchmaker', 'ib-program-designer'],
  },
  {
    key: 'ib-matchmaker',
    name: 'Bridge Matchmaker',
    short: 'Matchmaker',
    role: 'Finds university experts, Malaysian solution companies and research evidence for the issue.',
    icon: 'matchmaker.svg',
    prompt: 'matchmaker.md',
    actions: ['bridge-plan', 'find-experts', 'find-companies', 'find-research', 'post-plan'],
    starters: [
      'Who can solve this issue?',
      'Find solution companies in Penang for this issue',
      'Show research evidence that this can work',
      'Post the Bridge plan to this issue',
    ],
    followUpPrompt: 'Suggest posting the plan to the issue, narrowing companies to a state, or asking for proposals and handing them to Bridge Proposal Analyst.',
    handsOffTo: ['ib-proposal-analyst', 'ib-program-designer'],
  },
  {
    key: 'ib-program-designer',
    name: 'Bridge Program Designer',
    short: 'Program Designer',
    role: 'Turns an open problem into a student hackathon: tracks, timeline, rubric and prize suggestion.',
    icon: 'program.svg',
    prompt: 'program-designer.md',
    actions: ['design-hackathon'],
    starters: [
      'Turn this issue into a student hackathon',
      'Design a 48-hour hackathon for this problem',
      'What rubric should judges use for this issue?',
    ],
    followUpPrompt: 'Suggest saving the plan from the Hackathon tab, or asking Bridge Team Builder for a balanced team.',
    handsOffTo: ['ib-team-builder'],
  },
  {
    key: 'ib-team-builder',
    name: 'Bridge Team Builder',
    short: 'Team Builder',
    role: 'Plans a balanced student team: roles, why each is needed, skills to look for.',
    icon: 'team.svg',
    prompt: 'team-builder.md',
    actions: ['suggest-team'],
    starters: [
      'Suggest a student team for this issue',
      'Which roles does this problem need?',
      'Is one ML student enough for this issue?',
    ],
    followUpPrompt: 'Suggest adding the team plan from the Student team tab, or asking Bridge Program Designer for the hackathon around it.',
    handsOffTo: ['ib-program-designer'],
  },
  {
    key: 'ib-proposal-analyst',
    name: 'Bridge Proposal Analyst',
    short: 'Proposal Analyst',
    role: 'Ranks the partner proposals on the issue by fit, price, timeline and risk and recommends one.',
    icon: 'analyst.svg',
    prompt: 'proposal-analyst.md',
    actions: ['compare-proposals', 'verify-agent'],
    starters: [
      'Compare the proposals on this issue',
      'Which proposal is the safest choice?',
      'What are the main risks in each proposal?',
    ],
    followUpPrompt: 'Suggest checking a partner agent with Bridge Trust Guard, or recording the choice from the Proposals tab.',
    handsOffTo: ['ib-trust-guard'],
  },
  {
    key: 'ib-trust-guard',
    name: 'Bridge Trust Guard',
    short: 'Trust Guard',
    role: 'Red team. Checks partner AI agents before anyone trusts them: trust card, checks and reasons.',
    icon: 'trust.svg',
    prompt: 'trust-guard.md',
    actions: ['verify-agent', 'compare-proposals'],
    starters: [
      'Check the partner agents on this issue',
      'Is this agent network safe? https://partner.example/network',
      'Red-team the proposals before we choose',
    ],
    followUpPrompt: 'Suggest going back to Bridge Proposal Analyst with the verdicts, or asking the partner to fix a failed check.',
    handsOffTo: ['ib-proposal-analyst'],
  },
];

export const byKey = (key) => AGENTS.find((a) => a.key === key);

/** Furthest stage label on an issue, or null. */
export function stageOf(labels) {
  const set = new Set((labels ?? []).map(String));
  for (let i = STAGES.length - 1; i >= 0; i -= 1) if (set.has(STAGES[i])) return STAGES[i];
  return null;
}

/**
 * Which agent should take the issue next, with a ready prompt. Pure: labels in, suggestion out.
 * Route labels come from the Scoper (ib-route-research | ib-route-partner | ib-route-open).
 */
export function nextAgent(labels, issueKey) {
  const set = new Set((labels ?? []).map(String));
  const k = issueKey ? ` ${issueKey}` : ' this issue';
  const pick = (key, why, prompt) => ({ agent: byKey(key), why, prompt });
  switch (stageOf(labels)) {
    case null:
      return pick('ib-scoper', 'Nothing has been scoped yet. Start with a clear brief.', `Scope${k} and recommend a route`);
    case 'ib-scoped':
      if (set.has('ib-route-open')) {
        return pick('ib-program-designer', 'The Scoper picked an open hackathon.', `Turn${k} into a student hackathon`);
      }
      if (set.has('ib-route-partner')) {
        return pick('ib-matchmaker', 'The Scoper picked a solution company.', `Find solution companies for${k}`);
      }
      return pick('ib-matchmaker', 'The brief is ready. Find who can solve it.', `Who can solve${k}?`);
    case 'ib-matched':
      return pick('ib-proposal-analyst', 'Matches are posted. Compare the proposals as they come in.', `Compare the proposals on${k}`);
    case 'ib-hackathon':
      return pick('ib-team-builder', 'The hackathon is planned. Build balanced teams for it.', `Suggest a student team for${k}`);
    case 'ib-team':
      return pick('industrybridge-matchmaker', 'The team is set. Get a status summary.', `The stage of${k} is ib-team. What is done and what comes next?`);
    case 'ib-comparing':
      return pick('ib-trust-guard', 'Proposals are being compared. Check the partner agents before choosing.', `Check the partner agents on${k}`);
    default:
      return pick('industrybridge-matchmaker', 'A proposal is chosen. Confirm the deal in IndustryBridge.', `The stage of${k} is ib-selected. Summarise what is done and what is left`);
  }
}

/** Pipeline steps for the panel's progress tracker (UI Kit ProgressTracker items). */
export const PIPELINE = [
  { id: 'scope', label: 'Scope', agent: 'ib-scoper', stages: ['ib-scoped'] },
  { id: 'match', label: 'Match or hackathon', agent: 'ib-matchmaker', stages: ['ib-matched', 'ib-hackathon'] },
  { id: 'team', label: 'Team', agent: 'ib-team-builder', stages: ['ib-team'] },
  { id: 'compare', label: 'Compare', agent: 'ib-proposal-analyst', stages: ['ib-comparing'] },
  { id: 'choose', label: 'Chosen', agent: 'industrybridge-matchmaker', stages: ['ib-selected'] },
];

export function pipelineSteps(labels) {
  const stage = stageOf(labels);
  const reached = stage ? PIPELINE.findIndex((p) => p.stages.includes(stage)) : -1;
  const done = stage === 'ib-selected';
  return PIPELINE.map((p, i) => {
    let status = 'unvisited';
    if (i <= reached) status = 'visited';
    if (!done && i === reached + 1) status = 'current';
    return { id: p.id, label: p.label, status, percentageComplete: i <= reached ? 100 : 0 };
  });
}
