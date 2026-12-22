import test from 'node:test';
import assert from 'node:assert/strict';
import { searchExperts, issueQuery, adfToText, shortlistComment, expertsForAgent, MatchError, IB_MATCH_URL } from '../src/lib/match.js';

const row = { id: 'u1', name: 'Dr Aina', title: 'Senior Lecturer', university: 'UTeM', faculty: 'FTKEK', fields: ['computer vision', 'robotics'],
  similarity: 0.8123, keyword_hits: 2, method: 'vector', open_to_industry: true, top_publications: ['Deep learning for solder joint inspection'] };
const ok = (result) => async () => ({ ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: 1, result }) });

test('adf to text', () => {
  const adf = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Solder' }, { type: 'hardBreak' }, { type: 'text', text: 'joints' }] }] };
  assert.equal(adfToText(adf), 'Solder\njoints\n');
  assert.equal(issueQuery('Defects', adf), 'Defects Solder joints');
});

test('calls ib-match search_experts and maps results', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = { url, init }; return ok({ structuredContent: { result: [row, row, row, row] }, isError: false })(); };
  const ex = await searchExperts('solder joint inspection with computer vision', { fetchImpl });
  assert.equal(sent.url, IB_MATCH_URL);
  const body = JSON.parse(sent.init.body);
  assert.equal(body.params.name, 'search_experts');
  assert.equal(body.params.arguments.confidential, true);
  assert.equal(body.params.arguments.limit, 6);
  assert.ok(sent.init.headers.apikey.startsWith('sb_publishable_'));
  assert.equal(ex.length, 3);
  assert.equal(ex[0].score, 81);
  assert.match(ex[0].reason, /computer vision/);
  assert.match(ex[0].reason, /solder joint/);
  assert.equal(ex[0].affiliation, 'FTKEK, UTeM');
});

test('keyword fallback label', async () => {
  const ex = await searchExperts('x robots', { fetchImpl: ok({ content: [{ type: 'text', text: JSON.stringify([{ ...row, similarity: null, method: 'keyword', keyword_hits: 4 }]) }] }) });
  assert.equal(ex[0].score, null);
  assert.equal(ex[0].scoreLabel, 'keyword match (4 hits)');
});

test('errors are clear, never fake results', async () => {
  await assert.rejects(searchExperts('  '), MatchError);
  await assert.rejects(searchExperts('a', { fetchImpl: async () => ({ ok: false, status: 503 }) }), /HTTP 503/);
  await assert.rejects(searchExperts('a', { fetchImpl: ok({ isError: true, content: [{ type: 'text', text: 'boom' }] }) }), /boom/);
  await assert.rejects(searchExperts('a', { fetchImpl: async () => { throw new Error('ENOTFOUND'); } }), /Could not reach/);
});

test('comment and agent output', async () => {
  const ex = await searchExperts('computer vision', { fetchImpl: ok({ structuredContent: { result: [row] } }) });
  const doc = shortlistComment(ex, 'IB-1');
  assert.equal(doc.type, 'doc');
  assert.match(JSON.stringify(doc), /Dr Aina/);
  assert.match(expertsForAgent(ex, 'issue IB-1'), /Dr Aina/);
  assert.match(expertsForAgent([], 'issue IB-1'), /No experts matched/);
});

test('fictional demo experts are never returned', async () => {
  const { searchExperts } = await import('../src/lib/match.js');
  const rows = [
    { id: 'd1', code: 'DX01', name: 'Dr. Lim Shu Fen (demo expert)', university: 'Demo Research Lab (fictional)', method: 'vector', similarity: 0.6 },
    { id: 'r1', code: 'EX001', name: 'Real One', university: 'UTeM', method: 'vector', similarity: 0.55 },
    { id: 'r2', code: 'EX002', name: 'Real Two', university: 'UKM', method: 'vector', similarity: 0.5 },
  ];
  const fetchImpl = async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(rows) }] } }), { status: 200 });
  const got = await searchExperts('solder joint inspection', { fetchImpl });
  assert.deepEqual(got.map((e) => e.id), ['r1', 'r2']);
});
