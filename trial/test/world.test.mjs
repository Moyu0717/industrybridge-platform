// The trial without a browser: the REST stand-in, the step rules, the recorded story and what may leave the browser.
//   node trial/test/world.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorld } from '../world.js';
import { parseSelect } from '../rest.js';
import { recordAll, memory, PROGRAM_LINE } from '../tools/record.mjs';
import { mockNet } from './mock-net.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
let ok = 0, bad = 0;
const check = (label, cond, more = '') => { cond ? ok++ : bad++; console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ' ' + more}`); };

/* ---------------- select grammar ---------------- */
const s = parseSelect('id,name:full_name,teams(team_name),lead:profiles!host_id(full_name,x(y)),draft->plan->>program_name');
check('select: columns, alias, embeds with hint, JSON path', s.length === 5 && s[1].alias === 'name' && s[1].col === 'full_name' && s[2].embed === 'teams'
  && s[3].alias === 'lead' && s[3].hint === 'host_id' && s[3].items[1].embed === 'x' && s[4].alias === 'program_name' && s[4].text, JSON.stringify(s));

/* ---------------- the story, recorded with stand-in models ---------------- */
const story = await recordAll({ data, net: mockNet(), pace: 0, say: process.env.DEBUG ? console.log : () => {} });
const world = (kind, over = {}) => { const kv = over.kv || memory(); return { kv, w: createWorld({ data, recorded: story, kind, kv, net: mockNet(over), pace: 0 }) }; };
const get = async (w, p, h = {}) => (await w.answer('GET', '/rest/v1/' + p, h, null));

{
  const seen = [], { w } = world('company', { seen });
  const ch = (await get(w, 'challenges?select=id,code,status&code=eq.CH001', { accept: 'application/vnd.pgrst.object+json' })).body;
  check('company: CH001 starts with bids in', ch.status === 'receiving');
  const cands = (await get(w, `candidates?select=id,code,score,experts(name,is_demo),partners(company),invitations(sent_at,guardian_result)&challenge_id=eq.${ch.id}&order=rank.asc`)).body;
  check('shortlist embeds the solver and one invitation', cands.length > 4 && cands.every(k => !!(k.experts || k.partners)) && cands.some(k => k.invitations && k.invitations.sent_at), JSON.stringify(cands[0]));
  const opted = cands.find(k => k.experts && /opted out/.test(k.experts.name));
  check('Guardian blocked the expert who opted out', !opted || (opted.invitations && opted.invitations.guardian_result === 'opted_out' && !opted.invitations.sent_at), JSON.stringify(opted));
  check('no real person or company was invited or made a bid', w.store.get('invitations').every(i => w.isDemo(w.cand(i.candidate_id))) && w.store.get('proposals').every(p => w.isDemo(w.cand(p.candidate_id))));

  await w.answer('POST', '/rest/v1/rpc/challenge_compare', {}, { p_ch: ch.id }); await w.idle();
  const bids = await w.answer('POST', '/functions/v1/bridge', {}, { action: 'clientBids', ch: ch.id });
  check('compare: a score for each bid and a summary', bids.body.bids.length === 3 && bids.body.bids.every(b => b.ai_score != null) && !!bids.body.challenge.compare_summary, JSON.stringify(bids.body).slice(0, 200));
  check('the sample story is replayed: no model call left the browser', seen.length === 0, seen.join());

  const dp1 = bids.body.bids.find(b => /Lensa/.test(b.solver_name)), dp2 = bids.body.bids.find(b => /Pintar/.test(b.solver_name));
  await w.answer('POST', '/functions/v1/bridge', {}, { action: 'clientCounter', ch: ch.id, proposal_id: dp1.proposal_id, counter_price: 62000 });
  await w.answer('POST', '/functions/v1/bridge', {}, { action: 'clientCounter', ch: ch.id, proposal_id: dp2.proposal_id, counter_price: 30000 });
  await w.idle();
  const p1 = w.store.get('proposals').find(p => p.id === dp1.proposal_id), p2 = w.store.get('proposals').find(p => p.id === dp2.proposal_id);
  check('counter above the floor is accepted at that price', p1.cost_rm === 62000 && p1.counter_status === 'accepted');
  check('counter below the floor gets a revised bid, never under the floor', p2.counter_status === 'revised' && p2.cost_rm >= 50000 && p2.bid_round === 2, JSON.stringify(p2));
  await w.answer('POST', '/functions/v1/bridge', {}, { action: 'clientAccept', ch: ch.id, proposal_id: dp1.proposal_id }); await w.idle();
  const g = (await get(w, `engagements?select=solver_name,milestones,status&challenge_id=eq.${ch.id}`)).body[0];
  check('select: a project with milestones, the others not selected', g.milestones.length >= 2 && w.store.get('proposals').filter(p => p.status === 'not_selected').length === 2, JSON.stringify(g));
  check('a changed price is planned live', seen.some(u => u.endsWith('/agent-llm/chat/completions')));
  check('nothing but the model router and the search is called', seen.every(u => /\/functions\/v1\/(agent-llm\/chat\/completions|ib-match)$/.test(u)), seen.join());
  const again = await w.answer('POST', '/functions/v1/bridge', {}, { action: 'clientAccept', ch: ch.id, proposal_id: dp2.proposal_id });
  check('a second select is refused', again.status === 400 && /decided/.test(again.body.error));
}
{
  const { w, kv } = world('company');
  const r = await w.answer('POST', '/rest/v1/challenges?select=id', { prefer: 'return=representation', accept: 'application/vnd.pgrst.object+json' },
    { owner_id: w.me, title: 'Cracked tiles', problem_text: 'Our kiln line in Kluang cracks one tile in twenty and we find it only at packing.', budget_band: 'RM 20k - 50k', location_state: 'Johor', confidentiality: 'invited', status: 'draft' });
  check('post a new problem', r.status === 201 && !!r.body.id, JSON.stringify(r));
  await w.answer('POST', '/rest/v1/rpc/challenge_brief', {}, { p_ch: r.body.id }); await w.idle();
  const b = (await get(w, `challenge_briefs?select=*&challenge_id=eq.${r.body.id}`)).body[0];
  check('its brief is written by the Scoper', !!b && b.keywords.length > 1);
  const other = createWorld({ data, recorded: story, kind: 'company', kv, net: mockNet(), pace: 0 });
  check('another tab sees it', other.store.get('challenges').some(c => c.id === r.body.id && c.status === 'briefed'));
  const st = createWorld({ data, recorded: story, kind: 'student', kv, net: mockNet(), pace: 0 });
  check('another person does not', st.store.get('challenges').length === 0);
}
{
  const { w } = world('company', { fail: () => true });
  const [c] = w.rest.insert('challenges', { owner_id: w.me, title: 'x', problem_text: 'y'.repeat(50), status: 'draft', confidentiality: 'invited' });
  await w.answer('POST', '/rest/v1/rpc/challenge_brief', {}, { p_ch: c.id }); await w.idle();
  check('models busy: the step goes back and says so', w.store.get('challenges').find(x => x.id === c.id).status === 'draft' && w.activity.some(a => a.how === 'busy'));
}
{
  const { w } = world('student'), me = w.me;
  const progs = (await get(w, 'programs?select=*&status=eq.open')).body, p = c => progs.find(x => x.code === c);
  const reg = code => w.answer('POST', '/rest/v1/rpc/register_solo', {}, { p_program: p(code).id });
  check('student: register alone', (await reg('P003')).status === 200 && (await get(w, `team_members?select=team_id,role&user_id=eq.${me}&program_id=eq.${p('P003').id}`)).body.length === 1);
  check('student: the exclusive rule holds', /exclusive/.test((await reg('P004')).body.message));
  await w.answer('PATCH', `/rest/v1/profiles?id=eq.${me}`, {}, { bio: 'New bio' });
  check('student: an edit shows on the public card', (await get(w, `profile_cards?select=bio&id=eq.${me}`)).body[0].bio === 'New bio');
  check('student: no challenge, no submission of others', (await get(w, 'submissions?select=id')).body.length === 0);
  check('unknown column is an error, as on the server', (await get(w, 'programs?select=nope')).status === 400);
}
{
  const { w } = world('organiser');
  const plan = (await get(w, 'ai_plans?select=id,brief,status,draft->plan->>program_name')).body[0];
  check('organiser: a program plan is there', plan.brief === PROGRAM_LINE && !!plan.program_name, JSON.stringify(plan));
  const id = (await w.answer('POST', '/rest/v1/rpc/create_program_from_plan', {}, { p_plan: plan.id })).body;
  check('organiser: the plan becomes a draft program with modules', w.store.get('programs').find(x => x.id === id).status === 'draft' && w.store.get('modules').some(m => m.program_id === id));
  const subs = (await get(w, 'submissions?select=id,title,teams(team_name),ai:scores(total)&order=title')).body, reviewed = w.store.get('ai_jury_reviews').map(r => r.submission_id);
  check('organiser: one of three entries has its verdict', subs.length === 3 && reviewed.length === 1);
  const next = subs.find(x => !reviewed.includes(x.id));
  await w.answer('POST', '/rest/v1/rpc/request_jury', {}, { p_submission: next.id }); await w.idle();
  const r = w.store.get('ai_jury_reviews').find(x => x.submission_id === next.id);
  check('organiser: the jury answers on request with five judges', !!r && r.judges.length === 5 && !!r.verdict.consensus);
}
{   // the Jira bridge: the server's code against the stand-in for Jira
  const seen = [], { w } = world('company', { seen });
  const call = async (fn, args = {}) => w.answer('POST', '/rest/v1/rpc/' + fn, {}, args), con = async () => (await call('my_jira')).body[0];
  const item = k => w.jira.items().find(i => i.key === k), text = k => item(k).comments.map(c => c.text).join('\n===\n');
  check('jira: the sample work item has the brief, the shortlist, the invitations and three bids as comments',
    /brief/.test(text('FAC-12')) && /expert shortlist/.test(text('FAC-12')) && (text('FAC-12').match(/^Proposal: /gm) || []).length === 3, text('FAC-12').slice(0, 400));
  const a = await w.jira.addLabel('FAC-15'); await w.idle();
  const c = w.store.get('challenges').find(x => x.title === item('FAC-15').title);
  check('jira: a label makes an invite-only challenge, and the search follows the brief by itself', a.ok && c && c.status === 'shortlisted' && c.confidentiality === 'invited', c && c.status);
  check('jira: that story is replayed too', seen.length === 0, seen.join());
  check('jira: the brief and the shortlist come back with their labels', item('FAC-15').labels.join() === 'industrybridge,ib-scoped,ib-matched' && /Nobody has been contacted/.test(text('FAC-15')), item('FAC-15').labels.join());
  const url = new URL(text('FAC-15').match(/https?:\S+challenge\.html\S+/)[0]), p = { ch: url.searchParams.get('ch'), ck: url.searchParams.get('ck') };
  const page = body => w.answer('POST', '/functions/v1/jira-bridge', {}, body);
  const list = await page({ action: 'shortlist', ...p });
  check('jira: the link in the comment opens the shortlist', list.status === 200 && list.body.issue.key === 'FAC-15' && list.body.candidates.length > 4);
  check('jira: a changed link does not', (await page({ action: 'shortlist', ch: p.ch, ck: p.ck.slice(0, -1) + (p.ck.endsWith('A') ? 'B' : 'A') })).status === 403);
  const real = list.body.candidates.find(k => k.only_shown && k.type === 'expert'), demo = list.body.candidates.find(k => !k.only_shown && k.type === 'expert' && !/opted out/.test(k.name));
  check('jira: a real person cannot be invited in the trial', (await page({ action: 'invite', ...p, track: 'research', candidates: [real.id] })).status === 400);
  check('jira: a demo expert can', (await page({ action: 'invite', ...p, track: 'research', candidates: [demo.id] })).body.invited === 1);
  await w.idle();
  check('jira: the invitation is told to Jira', new RegExp('Sent to ' + demo.name.replace(/[.()]/g, '\\$&')).test(text('FAC-15')), text('FAC-15').slice(-500));
  const [mine] = (await w.answer('POST', '/rest/v1/challenges', { prefer: 'return=representation' }, { owner_id: w.me, title: 'Count returned lunch trays', problem_text: 'Staff count returned trays by hand and miss about one in ten, so we order too much food.', status: 'draft' })).body;
  await call('jira_send', { p_id: (await con()).id, p_ch: mine.id }); await w.idle();
  const it = (await con()).items.find(i => i.challenge_id === mine.id);
  check('jira: a challenge from the website becomes a work item', !!it && it.issue_key === 'FAC-16' && it.from === 'website' && /came from IndustryBridge/.test(text('FAC-16')), JSON.stringify(it));
  check('jira: it is sent once', (await call('jira_send', { p_id: (await con()).id, p_ch: mine.id })).status >= 400);
  await call('challenge_brief', { p_ch: mine.id }); await w.idle();
  check('jira: and then follows the same path', w.store.get('challenges').find(x => x.id === mine.id).status === 'shortlisted' && /IndustryBridge brief/.test(text('FAC-16')));
  check('jira: nothing is sent to an Atlassian address', !seen.some(u => /atlassian/.test(u)));
}
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
