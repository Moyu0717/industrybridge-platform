import test from 'node:test';
import assert from 'node:assert/strict';
import { toChallenge, summarize, stageFromComment, firstLine, listedCount, weekly, agentGraph, fmtHours } from './overview.js';
import { planComment } from '../../lib/match.js';
import { dashboardOverview, overviewJql, searchIssues } from './backend.js';

// The real comment the issue panel writes today (lib/match.js shortlistComment).
const shortlist = {
  type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'IndustryBridge expert shortlist', marks: [{ type: 'strong' }] }, { type: 'text', text: ' for IB-1, matched on the issue summary and description.' }] },
    { type: 'bulletList', content: [1, 2, 3].map((i) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: `${i}. Dr X` }] }] })) },
  ],
};
const issue = (key, { labels = [], comments = [], created = '2026-12-20T00:00:00.000+0800', status = 'To Do', cat = 'new' } = {}) => ({
  key, fields: { summary: `Problem ${key}`, labels, created, updated: created, status: { name: status, statusCategory: { key: cat } },
    assignee: null, comment: { comments } },
});

test('stage from comment headers', () => {
  assert.equal(stageFromComment(shortlist), 'matched');
  assert.equal(stageFromComment('IndustryBridge brief for IB-2'), 'scoped');
  assert.equal(stageFromComment('IndustryBridge hackathon draft'), 'hackathon');
  assert.equal(stageFromComment('IndustryBridge proposal comparison and trust card'), 'comparing');
  assert.equal(stageFromComment('Looks good, thanks'), null);
  assert.equal(listedCount(shortlist), 3);
});

test('the Bridge plan comment the panel posts counts as matched, and only its experts are counted', () => {
  const e = (name) => ({ name, scoreLabel: '50% semantic match', reason: 'r' });
  const p = (company) => ({ company, state: 'Penang', services: 's', reason: 'r' });
  const paper = (title) => ({ title, venue: 'v', year: 2025, citations: 1, malaysianInstitutions: [] });
  const body = planComment({ experts: [e('A'), e('B'), e('C')], partners: [p('X'), p('Y')], papers: [paper('T')] }, 'IB-1');
  assert.equal(stageFromComment(body), 'matched');
  assert.match(firstLine(body), /^IndustryBridge plan for IB-1:/);
  assert.equal(stageFromComment('IndustryBridge planfor IB-1: posted by an older version'), 'matched');
  assert.equal(listedCount(body), 3);
  assert.equal(listedCount(planComment({ experts: [], partners: [p('X')], papers: [] }, 'IB-1')), 0);
  const c = toChallenge(issue('A-9', { labels: ['ib-matched'], comments: [{ created: '2026-12-20T01:00:00.000+0800', body }] }));
  assert.equal(c.suggested, 3);
  assert.equal(c.firstResultAt, '2026-12-20T01:00:00.000+0800');
});

test('labels win, furthest stage, comment fallback', () => {
  assert.equal(toChallenge(issue('A-1')).stage, 'posted');
  assert.equal(toChallenge(issue('A-2', { labels: ['ib-scoped', 'ib-comparing'] })).stage, 'comparing');
  const c = toChallenge(issue('A-3', { comments: [{ created: '2026-12-20T02:30:00.000+0800', body: shortlist }] }));
  assert.equal(c.stage, 'matched');
  assert.equal(c.suggested, 3);
  assert.deepEqual(toChallenge(issue('A-4', { labels: ['ib-selected', 'other'] })).reached, ['selected']);
});

test('summary numbers come from the issues only', () => {
  const now = new Date('2026-12-22T10:00:00Z');
  const d = summarize([
    issue('A-1'),
    issue('A-2', { labels: ['ib-scoped'] }),
    issue('A-3', { comments: [{ created: '2026-12-20T02:30:00.000+0800', body: shortlist }], cat: 'done', status: 'Done' }),
    issue('A-4', { labels: ['ib-hackathon'] }),
  ], { now });
  assert.equal(d.total, 4);
  assert.equal(d.bridged, 3);
  assert.equal(d.bridgedPct, 75);
  assert.equal(d.shortlisted, 2);
  assert.equal(d.suggested, 3);
  assert.equal(d.done, 1);
  assert.equal(d.medianHoursToResult, 2.5);
  assert.equal(d.stages.find((s) => s.id === 'matched').count, 1);
  assert.equal(d.stages.reduce((a, s) => a + s.count, 0), 4);
  const scoper = d.agents[0].nodes.find((n) => n.id === 'scoper');
  assert.equal(scoper.inJira, 1);
  assert.equal(d.agents[0].nodes.find((n) => n.id === 'messenger').inJira, null);
});

test('weekly chart rows', () => {
  const rows = weekly([{ created: '2026-12-21T09:00:00Z', stage: 'posted' }, { created: '2026-12-22T09:00:00Z', stage: 'matched' }], new Date('2026-12-22T10:00:00Z'));
  assert.equal(rows.length, 16);
  assert.deepEqual(rows.slice(-2), [['12/21', 1, 'Through IndustryBridge'], ['12/21', 1, 'Not yet']]);
});

test('agent graph matches the backend registry', () => {
  const ids = agentGraph().flatMap((l) => l.nodes.map((n) => n.id));
  for (const id of ['scoper', 'matchmaker', 'messenger', 'analyst', 'procurement', 'planner', 'designer', 'teams', 'jury', 'auditor']) assert.ok(ids.includes(id), id);
  assert.equal(fmtHours(null), '–');
  assert.equal(fmtHours(0.5), '30 min');
  assert.equal(fmtHours(72), '3 days');
});

test('jql is safe and scoped', () => {
  assert.equal(overviewJql('MOBL'), 'project = "MOBL" ORDER BY updated DESC');
  assert.match(overviewJql(null), /labels in \(ib-scoped/);
  assert.throws(() => overviewJql('x" OR 1=1'));
});

test('resolver pages through Jira and never writes', async () => {
  const calls = [];
  const pages = [
    { issues: [issue('A-1'), issue('A-2', { labels: ['ib-matched'] })], nextPageToken: 't2', isLast: false },
    { issues: [issue('A-3')], isLast: true },
  ];
  const requestJira = async (r, init) => { calls.push({ r: String(r?.value ?? r), init }); return { ok: true, status: 200, json: async () => pages[calls.length - 1] }; };
  const out = await dashboardOverview({ context: { extension: { project: { key: 'MOBL' } } }, requestJira });
  assert.equal(out.ok, true);
  assert.equal(out.total, 3);
  assert.equal(out.project.key, 'MOBL');
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.init.method === 'POST' && /search\/jql/.test(c.r)));
  assert.equal(JSON.parse(calls[1].init.body).nextPageToken, 't2');
  const bad = await dashboardOverview({ context: {}, requestJira: async () => ({ ok: false, status: 403 }) });
  assert.deepEqual(bad, { ok: false, error: 'Jira answered HTTP 403 when listing issues.' });
});

test('search stops at the cap', async () => {
  const many = Array.from({ length: 100 }, (_, i) => issue(`A-${i}`));
  const r = await searchIssues('x', async () => ({ ok: true, json: async () => ({ issues: many, nextPageToken: 'n', isLast: false }) }));
  assert.equal(r.issues.length, 200);
  assert.equal(r.truncated, true);
});
