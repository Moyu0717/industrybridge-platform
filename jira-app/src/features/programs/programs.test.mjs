// node --test src/features/programs/*.test.mjs  (no network: agent-llm and ib-data are mocked)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_LLM_URL, IB_DATA_URL, ProgramError, issueBrief, parseJson, rankLibrary, similarPrograms, factWarnings, weightsTo100,
  datesFromDue, designCore, designTimeline, designRubric, designPrizes, planWarnings, planAdf, planForAgent, llmJson,
} from './lib.js';

const LIB = [
  { code: 'H001', title: 'PayHack 2023', organiser: 'PayNet', topic: 'Fintech', date_label: 'May 2023', prize: 'RM20,000 grand prize (RM47,000 total)', source_url: 'https://example.org/payhack', held_on: '2023-05-27' },
  { code: 'H007', title: 'Smart Manufacturing Hackathon', organiser: 'Penang Skills', topic: 'Manufacturing', date_label: 'Aug 2024', prize: null, source_url: 'https://example.org/sm', held_on: '2024-08-01' },
  { code: 'H009', title: 'AI Vision Challenge', organiser: 'UTeM', topic: 'AI', date_label: 'Mar 2025', prize: 'RM10,000', source_url: 'https://example.org/vision', held_on: '2025-03-01' },
];
const CORE = {
  program_name: 'ZeroEscape Vision Sprint', tagline: 'Halve false calls, let no defect through', theme: 'AI for manufacturing',
  objective: 'Cut AOI false calls in half with zero extra escapes.', problem_statement: 'An SMT line flags too many good joints. Build a second opinion.',
  description: 'Students build computer vision models that review solder joint images flagged by an AOI machine, so operators only re-check real suspects. '.repeat(2),
  tracks: [{ name: 'Vision models', challenge: 'Classify flagged joints' }, { name: 'Edge deployment', challenge: 'Run on-premise' }],
  skills: ['Python', 'PyTorch', 'OpenCV'], format: 'hybrid', duration_weeks: 6, min_team_size: 3, max_team_size: 2, audience: 'Engineering students',
  deliverables: ['Model', 'Demo', 'Report'], keywords: ['vision', 'manufacturing', 'inspection', 'AI', 'solder'],
};
const TIMELINE = { milestones: [{ week: 3, title: 'Baseline', description: 'First model', owner: 'teams' }, { week: 1, title: 'Launch', owner: 'organiser' }, { week: 6, title: 'Demo day', owner: 'judges' }] };
const RUBRIC = { criteria: [{ name: 'innovation', weight: 30, what_good_looks_like: 'New idea', score_5: 'a', score_3: 'b', score_1: 'c' },
  { name: 'Creativity', weight: 30, what_good_looks_like: 'Fresh UX' }, { name: 'functionality', weight: 50, what_good_looks_like: 'Works on real images' }] };
const PRIZES = { tiers: [{ place: 'Grand prize', reward: 'RM8,000 + paid pilot', why: 'Below RM10,000 of AI Vision Challenge' }], rationale: 'Sized against AI Vision Challenge.' };

const reply = (obj, ok = true, status = 200) => ({ ok, status, json: async () => obj });
const chat = (content) => reply({ model: 'openai/gpt-oss-120b', choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] });
const libReply = (rows) => reply({ jsonrpc: '2.0', id: 1, result: { structuredContent: { result: rows } } });

function mock(answers) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body, headers: init.headers });
    if (url === IB_DATA_URL) return libReply(body.params.arguments.query ? LIB.filter((r) => /vision|manufactur/i.test(r.title)) : LIB);
    const next = answers.shift();
    if (!next) throw new Error('no more mocked answers');
    return typeof next === 'function' ? next(body) : chat(next);
  };
  return { fetchImpl, calls };
}

const issue = { summary: 'Cut false calls on solder joint inspection', duedate: '2027-03-31', labels: ['aoi'],
  description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'AOI flags 6,000 joints per shift; budget RM50,000.' }] }] } };

test('issue brief and JSON parsing', () => {
  const b = issueBrief(issue);
  assert.match(b, /Summary: Cut false calls/);
  assert.match(b, /Due date: 2027-03-31/);
  assert.match(b, /6,000 joints/);
  assert.deepEqual(parseJson('Sure!\n```json\n{"a":{"b":"}"}}\n```'), { a: { b: '}' } });
  assert.equal(parseJson('no json'), null);
});

test('core plan goes to agent-llm with the publishable key only, and is tidied', async () => {
  const { fetchImpl, calls } = mock([CORE]);
  const { plan, model } = await designCore(issueBrief(issue), { fetchImpl });
  assert.equal(calls[0].url, AGENT_LLM_URL);
  assert.ok(calls[0].headers.apikey.startsWith('sb_publishable_'));
  assert.equal(calls[0].headers.authorization, undefined);
  assert.match(calls[0].body.messages[1].content, /solder joint/);
  assert.equal(model, 'openai/gpt-oss-120b');
  assert.equal(plan.programName, 'ZeroEscape Vision Sprint');
  assert.equal(plan.maxTeamSize, 3, 'max team size never below min');
  assert.equal(plan.tracks[1].name, 'Edge deployment');
});

test('a bad answer gets one repair try, then a clear error', async () => {
  const ok = mock(['not json at all', CORE]);
  const { plan } = await designCore('x', { fetchImpl: ok.fetchImpl });
  assert.equal(plan.programName, 'ZeroEscape Vision Sprint');
  assert.match(ok.calls[1].body.messages.at(-1).content, /not usable/);
  const bad = mock([{ program_name: 'x' }, { program_name: 'x' }]);
  await assert.rejects(designCore('x', { fetchImpl: bad.fetchImpl }), /could not be used.*objective/);
});

test('router errors are shown, never replaced by made-up plans', async () => {
  const busy = async () => reply({ error: { message: 'The agent models are busy right now. (groq: HTTP 429 ...)' } }, false, 503);
  await assert.rejects(llmJson({ system: 's', prompt: 'p', check: () => null, fetchImpl: busy }), (e) => e instanceof ProgramError && /AI models are busy right now/.test(e.message) && !/settings/.test(e.message));
  await assert.rejects(llmJson({ system: 's', prompt: 'p', check: () => null, fetchImpl: async () => { throw new Error('ENOTFOUND'); } }), /Could not reach/);
});

test('similar programs: keyword search, then the whole library ranked locally', async () => {
  const { fetchImpl, calls } = mock([]);
  const refs = await similarPrograms(['vision', 'manufacturing', 'fintech'], { fetchImpl });
  assert.equal(calls.length, 2, 'falls back to the full library when fewer than 3 matched');
  assert.equal(calls[0].body.params.name, 'search_library');
  assert.deepEqual(refs.map((r) => r.code).sort(), ['H001', 'H007', 'H009']);
  assert.ok(refs.every((r) => r.matched.length));
  assert.deepEqual(rankLibrary(LIB, ['robotics']), []);
});

test('timeline: sorted, dates only from the due date', async () => {
  const plan = (await designCore('x', mock([CORE]))).plan;
  const t1 = await designTimeline(plan, [], { fetchImpl: mock([TIMELINE]).fetchImpl });
  assert.deepEqual(t1.milestones.map((m) => m.week), [1, 3, 6]);
  assert.equal(t1.milestones[0].from, undefined);
  const t2 = await designTimeline(plan, [], { duedate: '2027-03-31', fetchImpl: mock([TIMELINE]).fetchImpl });
  assert.equal(t2.milestones.at(-1).to, '2027-03-31');
  assert.equal(t2.milestones[0].from, '2027-02-18');
  assert.equal(datesFromDue('soon', 3), null);
});

test('rubric: the platform criteria, weights sum to 100', async () => {
  const plan = (await designCore('x', mock([CORE]))).plan;
  const r = await designRubric(plan, [], { fetchImpl: mock([RUBRIC]).fetchImpl });
  assert.deepEqual(r.criteria.map((k) => k.name), ['innovation', 'creativity', 'functionality']);
  assert.equal(r.criteria.reduce((a, k) => a + k.weight, 0), 100);
  assert.deepEqual(weightsTo100([1, 1, 1]), [34, 33, 33]);
  const missing = mock([{ criteria: [RUBRIC.criteria[0]] }, { criteria: [RUBRIC.criteria[0]] }]);
  await assert.rejects(designRubric(plan, [], { fetchImpl: missing.fetchImpl }), /creativity is missing/);
});

test('prizes are labelled suggestions and cite real past prizes', async () => {
  const plan = (await designCore('x', mock([CORE]))).plan;
  const refs = rankLibrary(LIB, ['vision', 'manufacturing']);
  const p = await designPrizes(plan, refs, { fetchImpl: mock([PRIZES]).fetchImpl });
  assert.equal(p.suggestion, true);
  assert.deepEqual(p.basedOn.map((b) => b.prize), ['RM10,000']);
});

test('fact warnings flag money and dates nobody supplied', () => {
  assert.deepEqual(factWarnings('plan', 'Prize RM50,000 on 12 March', 'budget RM50,000'), ['plan: date "12 March" is not from the issue']);
  assert.equal(factWarnings('plan', 'Pool $3,000', '').length, 1);
});

test('Jira document: valid ADF with every section, under the size limit', async () => {
  const { fetchImpl } = mock([CORE, TIMELINE, RUBRIC, PRIZES]);
  const { plan } = await designCore(issueBrief(issue), { fetchImpl });
  const refs = rankLibrary(LIB, plan.keywords);
  const timeline = await designTimeline(plan, refs, { duedate: issue.duedate, fetchImpl });
  const rubric = await designRubric(plan, refs, { fetchImpl });
  const prizes = await designPrizes(plan, refs, { fetchImpl });
  const warnings = planWarnings({ plan, timeline, rubric }, issueBrief(issue), refs);
  const doc = planAdf({ plan, refs, timeline, rubric, prizes, warnings }, 'IB-1');
  assert.equal(doc.type, 'doc');
  assert.equal(doc.version, 1);
  const s = JSON.stringify(doc);
  for (const x of ['ZeroEscape', 'Timeline', 'Judging rubric', 'Prizes (AI suggestion)', 'AI Vision Challenge', '2027-03-31', 'do not train']) assert.ok(s.includes(x), x);
  assert.ok(s.length < 32000);
  // every text node is a non-empty string (Jira rejects empty text nodes)
  const walk = (n) => { if (n.type === 'text') assert.ok(typeof n.text === 'string' && n.text.length, 'empty text node'); (n.content ?? []).forEach(walk); };
  walk(doc);
  const agent = JSON.parse(planForAgent({ plan, refs, timeline, rubric, prizes, warnings }, 'IB-1'));
  assert.equal(agent.program.name, 'ZeroEscape Vision Sprint');
  assert.match(agent.note, /AI suggestions/);
});

test('core plan only (parts failed) still renders', () => {
  const plan = { programName: 'P', tagline: '', objective: 'o', description: 'd', problemStatement: '', tracks: [{ name: 'A', challenge: '' }],
    skills: [], format: 'online', durationWeeks: 4, minTeamSize: 2, maxTeamSize: 4, audience: '', deliverables: [], keywords: [] };
  const doc = planAdf({ plan, refs: [] }, 'IB-2');
  const walk = (n) => { if (n.type === 'text') assert.ok(n.text.length); (n.content ?? []).forEach(walk); };
  walk(doc);
});

test('quota and slow answers get Jira wording and stay inside Forge time limits', async () => {
  const daily = async () => reply({ error: { message: "You have used today's free agent calls. Try again tomorrow, or add your own key in AI model settings." } }, false, 429);
  await assert.rejects(llmJson({ system: 's', prompt: 'p', check: () => null, fetchImpl: daily }), (e) => /for today/.test(e.message) && !/settings/.test(e.message));
  const hang = () => new Promise(() => {});
  const t0 = Date.now();
  await assert.rejects(llmJson({ system: 's', prompt: 'p', check: () => null, fetchImpl: hang, budgetMs: 300 }), /took too long/);
  assert.ok(Date.now() - t0 < 1500);
});
