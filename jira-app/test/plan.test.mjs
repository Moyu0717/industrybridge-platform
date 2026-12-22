import test from 'node:test';
import assert from 'node:assert/strict';
import { bridgePlan, researchTopic, planComment, planForAgent, toPartner } from '../src/lib/match.js';

const expert = { id: 'e1', name: 'Dr A', university: 'UTeM', fields: ['Industrial Vision Systems and Defect Detection', 'Scheduling'], method: 'keyword', keyword_hits: 5, top_publications: ['PCB defect detection review'] };
const partner = { id: 'p1', company: 'Vision Co', state: 'Penang', services: 'AOI machines and machine vision for solder inspection', clients: 'EMS', verified: true, projects: [] };
const demo = { id: 'p2', company: 'Lensa (demo partner)', size: 'SME (fictional)', services: 'edge AI next to AOI', clients: 'Fictional', projects: [{ title: 'AOI false-call filter', year: 2025 }] };
const paper = { title: 'Solder joint defect detection', year: 2025, citations: 5, doi: 'https://doi.org/x', venue: 'Measurement', authors: [{ name: 'X', institutions: ['Universiti Teknologi MARA'] }] };

function fakeFetch(calls) {
  return async (url, init) => {
    const { params } = JSON.parse(init.body);
    calls.push({ url, name: params.name, args: params.arguments });
    const data = { search_experts: [expert], search_partners: [partner, demo], search_papers: [paper] }[params.name];
    return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: 1, result: { structuredContent: { result: data } } }) };
  };
}

test('bridge plan: experts + companies + papers, papers never get issue text', async () => {
  const calls = [];
  const issue = 'SECRET-PART-123 solder joint inspection with machine vision defects';
  const plan = await bridgePlan(issue, { fetchImpl: fakeFetch(calls) });
  assert.equal(plan.experts.length, 1);
  assert.equal(plan.partners.length, 2);
  assert.equal(plan.papers.length, 1);
  const papersCall = calls.find((c) => c.name === 'search_papers');
  assert.match(papersCall.url, /ib-research$/);
  assert.ok(!/secret/i.test(papersCall.args.query), 'issue text must not reach OpenAlex');
  assert.equal(papersCall.args.malaysia, true);
  assert.equal(plan.partners[1].demo, true);
  assert.deepEqual(plan.papers[0].malaysianInstitutions, ['Universiti Teknologi MARA']);
});

test('a failing part does not sink the plan', async () => {
  const f = async (url, init) => {
    const { params } = JSON.parse(init.body);
    if (params.name === 'search_partners') return { ok: false, status: 500 };
    return fakeFetch([])(url, init);
  };
  const plan = await bridgePlan('solder vision', { fetchImpl: f });
  assert.equal(plan.partners.length, 0);
  assert.match(plan.errors.partners, /500/);
  assert.equal(plan.experts.length, 1);
});

test('topic, comment, agent json', () => {
  assert.equal(researchTopic([{ matchedFields: ['Industrial Vision Systems and Defect Detection'] }]), 'industrial vision defect detection');
  const p = toPartner(partner, 'solder inspection machine vision');
  assert.ok(p.matchedTerms.includes('solder'));
  const doc = planComment({ experts: [], partners: [p], papers: [] }, 'IB-1');
  assert.match(JSON.stringify(doc), /Solution companies/);
  const j = JSON.parse(planForAgent({ experts: [], partners: [p], papers: [], topic: '', errors: {} }, 'issue IB-1'));
  assert.equal(j.solutionCompanies[0].company, 'Vision Co');
});

test('comment survives empty and odd fields', () => {
  const doc = planComment({ experts: [{ name: 42, title: '', affiliation: '', scoreLabel: 'x', reason: '', profileUrl: 'javascript:alert(1)' }],
    partners: [{ company: 'Co', services: '', reason: '', state: '', size: '', website: null }], papers: [] }, 'IB-1');
  const walk = (n) => [n, ...(n.content ?? []).flatMap(walk)];
  const nodes = walk(doc);
  assert.ok(nodes.filter((n) => n.type === 'text').every((n) => typeof n.text === 'string' && n.text.length > 0));
  assert.ok(!JSON.stringify(doc).includes('javascript:'));
});

test('a hung backend call times out with a clear error', async () => {
  const hang = (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const { callTool } = await import('../src/lib/match.js');
  await assert.rejects(callTool('ib-match', 'search_experts', {}, { fetchImpl: hang, timeoutMs: 50 }), /took too long/);
});
