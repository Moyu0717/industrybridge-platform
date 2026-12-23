// The issue panel's tabs, in order, and where each result leads next. Pure data + pure functions, so it is unit-testable.
export const TABS = [
  { key: 'plan', label: 'Plan' },
  { key: 'brief', label: 'Brief' },
  { key: 'team', label: 'Team' },
  { key: 'hackathon', label: 'Hackathon' },
  { key: 'proposals', label: 'Proposals' },
  { key: 'agents', label: 'Agents' },
];
export const tabIndex = (key) => TABS.findIndex((t) => t.key === key);

const NEXT = {
  plan: { text: 'You know who can solve it. When their proposals come in, compare them here. You can also open the problem to students.',
    actions: [{ tab: 'proposals', label: 'Compare proposals' }, { tab: 'hackathon', label: 'Design a hackathon' }] },
  team: { text: 'The roles are planned. Design the hackathon they compete in, or compare proposals if you already have some.',
    actions: [{ tab: 'hackathon', label: 'Design a hackathon' }, { tab: 'proposals', label: 'Compare proposals' }] },
  hackathon: { text: 'The hackathon is planned. See which students each team needs.',
    actions: [{ tab: 'team', label: 'Plan a student team' }] },
  proposals: { text: 'The proposals are ranked. Ask the Rovo agents about this issue, or check a partner\'s AI agent.',
    actions: [{ tab: 'agents', label: 'Open the agents' }] },
  'proposals-empty': { text: 'No proposals yet? Find the experts and companies to ask first.',
    actions: [{ tab: 'plan', label: 'Find experts and companies' }] },
};
const BRIEF_NEXT = {
  research: { text: 'The brief points to a university researcher. Find the ones who fit.',
    actions: [{ tab: 'plan', label: 'Find experts' }] },
  partner: { text: 'The brief points to a solution company. Find the ones who fit.',
    actions: [{ tab: 'plan', label: 'Find companies' }] },
  open: { text: 'The brief points to an open hackathon. Design it from this issue.',
    actions: [{ tab: 'hackathon', label: 'Design a hackathon' }] },
};

/** Next step after a tab's result: { text, actions: [{ tab, label }] }. For the brief, pass the route key. */
export const nextStep = (from, route) => (from === 'brief' ? BRIEF_NEXT[route] ?? BRIEF_NEXT.research : NEXT[from] ?? null);
