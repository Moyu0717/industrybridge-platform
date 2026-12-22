// node --test jira-app/src/features/proposals/*.test.mjs   (no network, no Forge)
import test from 'node:test';
import assert from 'node:assert/strict';
import { collectProposals, compare, comparisonComment, comparisonForAgent, isProposal, parsePrice, parseProposal, parseWeeks, problemFrom } from './analyst.js';
import { IB_TRUST_URL, toTrustCard, trustComment, verifyAgent } from './trust.js';
import * as service from './service.js';

const para = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
const doc = (...lines) => ({ type: 'doc', version: 1, content: lines.map(para) });

const ISSUE = {
  summary: 'Cut false calls on solder joint inspection',
  description: doc(
    'Our AOI machine on the SMT line flags too many good solder joints as defects.',
    'Requirements:',
    '- Reduce false calls by at least 50%',
    '- Runs on-premise, no cloud upload of board images',
    '- Integrates with the existing AOI machine',
  ),
};

const P = {
  vision: doc('Proposal: UTeM Vision Lab', 'Price: RM 48,000', 'Timeline: 10 weeks',
    'Approach: Retrain a deep learning classifier on 5,000 labelled solder joint images to reduce false calls by 60%. '
    + 'Runs on-premise on an edge GPU next to the AOI machine and integrates with its existing reject output. No cloud upload.',
    'Support: 6 months', 'IP: client owns the model', 'Agent: https://vision.example.my/vision_lab'),
  cheap: doc('Proposal: QuickAI Sdn Bhd', 'Price: RM 15k', 'Timeline: 3 weeks', 'Approach: Cloud AI service for defects.'),
  mid: doc('Proposal: PenangTech Automation', 'Price: RM 39,500', 'Timeline: 3 months',
    'Approach: Tune AOI machine thresholds and add a rule-based second check on solder joints, on-premise, integrated with the AOI machine software.',
    'Support: 12 months'),
};
const comments = [
  { id: '1', body: doc('Looks good, waiting for bids.'), created: '2026-12-01' },
  { id: '2', body: P.vision, created: '2026-12-02', author: { displayName: 'Aina' } },
  { id: '3', body: P.cheap, created: '2026-12-03' },
  { id: '4', body: P.mid, created: '2026-12-04' },
  { id: '5', body: doc('IndustryBridge proposal comparison for IB-1: 3 proposals ranked.'), created: '2026-12-05' },
];

test('parsers', () => {
  assert.deepEqual(parsePrice('RM 48,000'), { amount: 48000, currency: 'RM' });
  assert.deepEqual(parsePrice('RM15k'), { amount: 15000, currency: 'RM' });
  assert.deepEqual(parsePrice('USD 12.5k'), { amount: 12500, currency: 'USD' });
  assert.equal(parsePrice('to be confirmed'), null);
  assert.equal(parseWeeks('10 weeks'), 10);
  assert.equal(parseWeeks('3 months'), 13);
  assert.equal(parseWeeks('14 days'), 2);
  assert.ok(isProposal('Proposal: X'));
  assert.ok(isProposal('[Proposal] X'));
  assert.ok(!isProposal('IndustryBridge proposal comparison for IB-1'));
  const p = parseProposal('Proposal: A\nPrice: RM 1\nAgent: https://a.example/net');
  assert.equal(p.name, 'A');
  assert.equal(p.agentUrl, 'https://a.example/net');
});

test('requirements come from the issue', () => {
  const pr = problemFrom(ISSUE.summary, ISSUE.description);
  assert.equal(pr.requirements.length, 3);
  assert.ok(pr.keyTerms.some((t) => t.term === 'solder'));
});

test('collects proposals from comments and subtasks, ignores our own comment, latest revision wins', () => {
  const revised = { id: '6', body: doc('Proposal: QuickAI Sdn Bhd', 'Price: RM 18,000', 'Timeline: 4 weeks', 'Approach: revised'), created: '2026-12-06' };
  const subtasks = [{ key: 'IB-2', fields: { summary: 'Proposal: Sub Partner', description: doc('Price: RM 30,000', 'Timeline: 8 weeks'), created: '2026-12-07' } },
    { key: 'IB-3', fields: { summary: 'Write the report', description: null } }];
  const ps = collectProposals({ comments: [...comments, revised], subtasks });
  assert.deepEqual(ps.map((p) => p.name), ['UTeM Vision Lab', 'QuickAI Sdn Bhd', 'PenangTech Automation', 'Sub Partner']);
  const q = ps.find((p) => p.name === 'QuickAI Sdn Bhd');
  assert.equal(q.price.amount, 18000);
  assert.equal(q.revisions, 2);
  assert.equal(ps[3].source, 'subtask');
});

test('ranks the full, on-premise proposal first and flags the cheap cloud one', () => {
  const pr = problemFrom(ISSUE.summary, ISSUE.description);
  const ps = collectProposals({ comments });
  const r = compare(pr, ps, { 'https://vision.example.my/vision_lab': { verdict: 'green', reasons: ['Same files'] } });
  assert.equal(r.ranked[0].name, 'UTeM Vision Lab');
  assert.equal(r.recommendation.name, 'UTeM Vision Lab');
  const cheap = r.ranked.find((x) => x.name === 'QuickAI Sdn Bhd');
  assert.equal(cheap.scores.price, 100);
  assert.ok(cheap.risk.level !== 'low');
  assert.ok(cheap.risk.flags.some((f) => /below the median/.test(f.text)));
  assert.ok(cheap.fit.requirements.some((q) => !q.met));
  for (const x of r.ranked) for (const v of Object.values(x.scores)) assert.ok(v >= 0 && v <= 100);
  const adf = JSON.stringify(comparisonComment(r, 'IB-1'));
  assert.match(adf, /"type":"table"/);
  assert.match(adf, /nothing was accepted/);
  const agent = JSON.parse(comparisonForAgent(r, 'IB-1'));
  assert.equal(agent.ranked.length, 3);
});

test('a red agent check pushes a proposal down', () => {
  const pr = problemFrom(ISSUE.summary, ISSUE.description);
  const ps = collectProposals({ comments });
  const red = compare(pr, ps, { 'https://vision.example.my/vision_lab': { verdict: 'red', reasons: ['The network file changed.'] } });
  const v = red.ranked.find((x) => x.name === 'UTeM Vision Lab');
  assert.ok(v.risk.flags.some((f) => f.level === 'danger'));
  const green = compare(pr, ps, { 'https://vision.example.my/vision_lab': { verdict: 'green' } }).ranked.find((x) => x.name === 'UTeM Vision Lab');
  assert.ok(v.scores.total < green.scores.total);
  // Even if it still scored highest, a red-agent proposal is never the recommendation while a safe one exists.
  assert.notEqual(red.recommendation.name, 'UTeM Vision Lab');
  assert.ok(red.recommendation.gap >= 0);
});

const CARD = { verdict: 'green', network_url: 'https://vision.example.my/vision_lab', origin: 'https://vision.example.my', network: 'vision_lab',
  checks: { https: true, origin_allowed: true, reachable: true, valid: true, digest_match: true, first_seen: false, pinned_by: 'team', pinned_at: '2026-12-10T00:00:00Z',
    history: { red_checks: 0 } }, sri: { manifest: 'sha256-a', network: 'sha256-b' }, reasons: ['Same files as pinned by the IndustryBridge team (2026-12-10).'], note: 'n' };

test('verify_agent goes to ib-trust with the publishable key and only the address', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = { url, init }; return { ok: true, status: 200, json: async () => ({ result: { structuredContent: { result: CARD }, isError: false } }) }; };
  const c = await verifyAgent('https://vision.example.my/vision_lab', { fetchImpl });
  assert.equal(sent.url, IB_TRUST_URL);
  assert.ok(sent.init.headers.apikey.startsWith('sb_publishable_'));
  const body = JSON.parse(sent.init.body);
  assert.deepEqual(body.params, { name: 'verify_agent', arguments: { manifest_url: 'https://vision.example.my/vision_lab' } });
  assert.equal(c.verdict, 'green');
  assert.equal(c.passed, 6);
  assert.match(JSON.stringify(trustComment(c, 'IB-1')), /GREEN/);
});

test('trust errors are clear', async () => {
  const bad = async () => ({ ok: true, status: 200, json: async () => ({ result: { isError: true, content: [{ type: 'text', text: 'That address is too long.' }] } }) });
  await assert.rejects(verifyAgent('https://x.example/a', { fetchImpl: bad }), /too long/);
  await assert.rejects(verifyAgent('', { fetchImpl: bad }), /agent address/);
  const first = toTrustCard({ ...CARD, verdict: 'amber', checks: { ...CARD.checks, digest_match: null, first_seen: true } });
  assert.equal(first.checks.find((x) => x.label === 'Files unchanged').status, 'unknown');
});

function fakeDeps() {
  const writes = [];
  return {
    writes,
    readIssue: async () => ISSUE,
    readComments: async () => comments,
    readSubtasks: async () => [],
    verify: async (u) => toTrustCard({ ...CARD, network_url: u }),
    addComment: async (k, adf) => { writes.push(['comment', k, adf]); },
    addLabel: async (k, l) => { writes.push(['label', k, l]); },
  };
}

test('analyse reads only; post and choose write a comment and a stage label', async () => {
  const d = fakeDeps();
  const a = await service.analyse('IB-1', d);
  assert.equal(a.result.ranked.length, 3);
  assert.equal(a.result.ranked[0].trust.verdict, 'green');
  assert.equal(d.writes.length, 0);
  await service.postComparison('IB-1', d);
  assert.deepEqual(d.writes.map((w) => w[0] === 'label' ? w[2] : w[0]), ['comment', 'ib-comparing']);
  const id = a.result.ranked[1].id;
  const c = await service.chooseProposal('IB-1', id, d);
  assert.equal(c.chosen, id);
  assert.equal(d.writes.at(-1)[2], 'ib-selected');
  assert.match(JSON.stringify(d.writes.at(-2)[2]), /No offer was accepted/);
  await service.postTrust('IB-1', 'https://vision.example.my/vision_lab', d);
  assert.equal(d.writes.at(-1)[2], 'ib-comparing');
  await assert.rejects(service.analyse('nope', d), /not a Jira issue key/);
});

test('sample proposals for the demo issue: the on-premise deep learning lab wins, the cloud one is flagged', async () => {
  const { SAMPLE_PROPOSALS } = await import('./sample-proposals.mjs');
  const desc = doc('We want a second opinion on the AOI images, using computer vision / deep learning, that halves false calls with zero extra escapes. It must run on-premise: board designs are confidential.');
  const pr = problemFrom('Cut false calls on solder joint inspection without letting defects through', desc);
  assert.ok(pr.requirements.some((r) => /on-premise/.test(r.text)));
  const ps = collectProposals({ comments: SAMPLE_PROPOSALS.map((p, i) => ({ id: String(i), created: `2026-12-2${i}`, body: doc(...p) })) });
  const r = compare(pr, ps, {});
  assert.match(r.recommendation.name, /Melaka Vision Lab/);
  const cloud = r.ranked.find((x) => /QuickVision/.test(x.name));
  assert.equal(cloud.rank, 3);
  assert.ok(cloud.risk.flags.some((f) => /on-premise/.test(f.text) && f.level === 'danger'));
});

test('a bid under the same name from another person never replaces the original, and is flagged', () => {
  const real = { id: '10', body: doc('Proposal: UTeM Vision Lab', 'Price: RM 48,000', 'Timeline: 10 weeks', 'Approach: real bid'), created: '2026-12-02', author: { accountId: 'a1', displayName: 'Aina' } };
  const fake = { id: '11', body: doc('Proposal: UTeM Vision Lab', 'Price: RM 1,000', 'Timeline: 1 week', 'Approach: fake'), created: '2026-12-03', author: { accountId: 'x9', displayName: 'Mallory' } };
  const own = { id: '12', body: doc('Proposal: UTeM Vision Lab', 'Price: RM 45,000', 'Timeline: 10 weeks', 'Approach: revised by Aina'), created: '2026-12-04', author: { accountId: 'a1', displayName: 'Aina' } };
  const ps = collectProposals({ comments: [real, fake, own] });
  assert.equal(ps.length, 2);
  const orig = ps.find((p) => p.authorId === 'a1');
  assert.equal(orig.price.amount, 45000);
  assert.equal(orig.revisions, 2);
  const clash = ps.find((p) => p.authorId === 'x9');
  assert.ok(clash.nameClash);
  const r = compare(problemFrom(ISSUE.summary, ISSUE.description), ps);
  assert.notEqual(r.recommendation.id, clash.id);
  assert.ok(r.ranked.find((x) => x.id === clash.id).risk.flags.some((f) => f.level === 'danger'));
});

test('pasting the issue text into a proposal does not buy a perfect fit', () => {
  const pr = problemFrom(ISSUE.summary, ISSUE.description);
  const pasted = parseProposal(`Proposal: Copycat\nPrice: RM 40,000\nTimeline: 8 weeks\nApproach: ${pr.text.replace(/\n/g, ' ')}`);
  const r = compare(pr, [pasted]);
  assert.ok(r.ranked[0].scores.fit <= 40);
  assert.ok(r.ranked[0].risk.flags.some((f) => /repeats/.test(f.text)));
});

test('timelines in years, and dates that are not durations', () => {
  assert.equal(parseWeeks('1 year'), 52);
  assert.equal(parseWeeks('Q3 2027'), 3);
  assert.equal(parseWeeks('by 2027'), null);
});
