// The trial without a browser: the REST stand-in, the step rules, the recorded story and what may leave the browser.
//   node trial/test/world.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorld } from '../world.js';
import { parseSelect } from '../rest.js';
import { recordAll, memory, PROGRAM_LINE } from '../tools/record.mjs';
import { mockNet } from './mock-net.mjs';
import { HARD, HUNTED, SAMPLE_ENTRY } from '../hackathon.js';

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
{   // a search that breaks off must not start itself again: it would use up the free models
  const asked = [], w = createWorld({ data, recorded: { ...story, llm: {} }, kind: 'company', kv: memory(), pace: 0,
    net: mockNet({ fail: (url, body) => /the Matchmaker/.test(JSON.stringify(body)) && !!asked.push(1) }) });
  await w.jira.addLabel(HARD.key);
  await Promise.race([w.idle(), new Promise(r => setTimeout(r, 5000))]);
  const c = w.store.get('challenges').find(x => x.title === HARD.title), n = asked.length, text = w.jira.items().find(i => i.key === HARD.key).comments.map(x => x.text).join('\n');
  check('models busy during the search: it stops, and the work item says so', c.status === 'briefed' && n > 0 && n <= 4 && /models are busy, so there is no shortlist yet/.test(text), `${c.status}, asked ${n} times`);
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
  check('jira: a challenge from the website becomes a work item', !!it && it.issue_key === 'FAC-18' && it.from === 'website' && /came from IndustryBridge/.test(text('FAC-18')), JSON.stringify(it));
  check('jira: it is sent once', (await call('jira_send', { p_id: (await con()).id, p_ch: mine.id })).status >= 400);
  await call('challenge_brief', { p_ch: mine.id }); await w.idle();
  check('jira: and then follows the same path', w.store.get('challenges').find(x => x.id === mine.id).status === 'shortlisted' && /IndustryBridge brief/.test(text('FAC-18')));
  check('jira: nothing is sent to an Atlassian address', !seen.some(u => /atlassian/.test(u)));
}
{   // the funding step: rules in code, a draft on request, a comment in Jira
  const seen = [], { w } = world('company', { seen }), c = w.store.get('challenges').find(x => x.code === 'CH001'), bid = n => w.store.get('proposals').find(p => (w.cand(p.candidate_id) || {}).solver_name.includes(n)).id;
  const rpc = (fn, args) => w.answer('POST', '/rest/v1/rpc/' + fn, {}, args), draft = id => w.store.get('funding_drafts').find(d => d.id === id), text = () => w.jira.items().find(i => i.key === 'FAC-12').comments.map(x => x.text).join('\n===\n');
  check('funding: the sample company has answered the questions', (await get(w, `funding_facts?select=facts&challenge_id=eq.${c.id}`)).body[0].facts.staff === 180);
  const id = (await rpc('request_funding_draft', { p_ch: c.id, p_scheme: 'pprn', p_proposal: bid('Lim') })).body; await w.idle();
  const d = draft(id);
  check('funding: a draft with the money from the rules', d.status === 'ready' && d.draft.sections.length === 6 && d.draft.cost_rm === 48000 && d.draft.grant_rm === 24000 && d.draft.own_rm === 24000, JSON.stringify(d).slice(0, 300));
  check('funding: the sample draft is replayed', seen.length === 0, seen.join());
  check('funding: Jira gets one comment, and it says that nothing was sent', text().match(/^IndustryBridge funding$/gm)?.length === 1 && /could pay RM 24,000[\s\S]*Nothing was sent to an agency/.test(text()), text().slice(-500));
  const no = (await rpc('request_funding_draft', { p_ch: c.id, p_scheme: 'pprn', p_proposal: bid('Lensa') })).body; await w.idle();
  check('funding: a scheme that does not fit is refused without a model', draft(no).status === 'failed' && /does not fit this project/.test(draft(no).error) && seen.length === 0, draft(no).error);
  check('funding: bad answers and unknown schemes are refused', (await rpc('save_funding_facts', { p_ch: c.id, p_facts: { sector: 'x' } })).status >= 400 && (await rpc('request_funding_draft', { p_ch: c.id, p_scheme: 'dtd', p_proposal: bid('Lim') })).status >= 400);
  await rpc('save_funding_facts', { p_ch: c.id, p_facts: { sector: 'manufacturing', sales: 's4', stage: 'trial', staff: 40, years: 5, malaysian: true, product: true } });
  const small = (await rpc('request_funding_draft', { p_ch: c.id, p_scheme: 'pprn', p_proposal: bid('Lim') })).body; await w.idle();
  check('funding: other answers, other money', draft(small).draft.grant_rm === 33600, JSON.stringify(draft(small)).slice(0, 200));
  const st = world('student').w; check('funding: a student sees none of it', (await get(st, 'funding_facts?select=facts')).body.length === 0);
}
{
  const { w } = world('company', { fail: () => true }), c = w.store.get('challenges').find(x => x.code === 'CH001');
  await w.answer('POST', '/rest/v1/rpc/save_funding_facts', {}, { p_ch: c.id, p_facts: { sector: 'manufacturing', sales: 's4', stage: 'lab', staff: 40, years: 5, malaysian: true, product: true } });
  const id = (await w.answer('POST', '/rest/v1/rpc/request_funding_draft', {}, { p_ch: c.id, p_scheme: 'pemacu', p_proposal: w.store.get('proposals')[0].id })).body; await w.idle();
  const d = w.store.get('funding_drafts').find(x => x.id === id);
  check('funding: models busy, and the page can say so', d.status === 'failed' && /busy/.test(d.error), JSON.stringify(d));
}
{   // the Open route: nobody fits, students get it, both sides of the trial see the same hackathon
  const seen = [], kv = memory(), { w } = world('company', { kv, seen }), side = kind => createWorld({ data, recorded: story, kind, kv, net: mockNet({ seen }), pace: 0 });
  const rpc = (x, fn, args = {}) => x.answer('POST', '/rest/v1/rpc/' + fn, {}, args), text = () => w.jira.items().find(i => i.key === HARD.key).comments.map(c => c.text).join('\n===\n');
  await w.jira.addLabel(HARD.key); await w.idle();
  const c = () => w.store.get('challenges').find(x => x.title === HARD.title), id = c().id;
  check('open: the comment says once that nobody fits and offers the hackathon', text().match(/Nobody on IndustryBridge fits this problem yet\. Open it to students/g)?.length === 1 && c().status === 'shortlisted', text().slice(-600));
  const shown = (await rpc(w, 'open_text', { p_ch: id })).body;
  check('open: students would read the brief, not the company', shown.length >= 40 && shown.length <= 500 && !/Kenanga/i.test(shown), shown);
  check('open: a text of two words is refused', /40 to 500/.test((await rpc(w, 'open_to_students', { p_ch: id, p_text: 'Fix it' })).body.message));
  const plan = (await rpc(w, 'open_to_students', { p_ch: id, p_text: shown })).body; await w.idle();
  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), go = over => rpc(w, 'open_hackathon', { p_plan: plan, p_register: day(21), p_submit: day(50), p_prize: 5000, ...over });
  check('open: dates in the wrong order and words in brackets are refused', /after sign-ups/.test((await go({ p_submit: day(3) })).body.message) && /square brackets/.test((await go({ p_description: 'Win [prize]' })).body.message));
  const st = side('student');
  check('open: before publishing, students see nothing', !st.store.get('programs').some(g => g.challenge_id));
  const prog = (await go()).body; await w.idle();
  const g = w.store.get('programs').find(x => x.id === prog);
  check('open: one press publishes it without the company name', g.status === 'open' && g.host_org === 'A company in Malaysia' && c().program_id === prog && c().selected_track === 'open' && /IndustryBridge student hackathon/.test(text()), JSON.stringify(g));
  const subs = () => w.store.get('submissions').filter(x => x.program_id === prog);
  check('open: two demo teams enter', subs().length === 2 && w.activity.filter(a => a.how === 'rule').length === 2);
  const there = st.store.get('programs').find(x => x.id === prog);
  check('open: the student side has the same hackathon, and not the problem or the entries of others', !!there && st.store.get('modules').some(m => m.program_id === prog) && st.store.get('challenges').length === 0 && st.store.get('submissions').length === 0 && !JSON.stringify(st.tables()).includes('38,000'));
  const team = (await rpc(st, 'register_solo', { p_program: prog })).body;
  const mine = (await st.answer('POST', '/rest/v1/submissions', { prefer: 'return=representation' }, { team_id: team, program_id: prog, submitted_by: st.me, title: SAMPLE_ENTRY.title, description: SAMPLE_ENTRY.description, app_url: null, video_url: null, round: 'Round 1' })).body[0];
  await st.idle();
  check('open: the entry of the student is on the company side', subs().length === 3 && subs().some(x => x.title === SAMPLE_ENTRY.title && x.status === 'submitted'), subs().map(x => x.title).join());
  for (const x of subs()) { await rpc(w, 'request_jury', { p_submission: x.id }); await w.idle(); }
  check('open: the whole sample is replayed, no model call', seen.length === 0, seen.join());
  check('open: each verdict is a comment in Jira, with the order so far', (text().match(/IndustryBridge jury result/g) || []).length === 3 && /So far:\n1\. .+\n2\. .+\n3\. /.test(text()), text().slice(-900));
  await w.answer('POST', '/rest/v1/scores', {}, { submission_id: mine.id, judge_id: w.me, source: 'human', innovation: 9, creativity: 8, functionality: 8, recommendation: 'advance', comments: 'Come and see the room.' });
  await w.answer('PATCH', '/rest/v1/submissions?id=eq.' + mine.id, {}, { status: 'advanced' }); await w.idle();
  check("open: the company's own decision goes to Jira too", /IndustryBridge final decision\nBuddy Card by .* goes ahead \(25\/30\)\.\nCome and see the room\./.test(text()) && w.jira.items().find(i => i.key === HARD.key).labels.includes('ib-selected'), text().slice(-300));
  const back = side('student');
  check('open: and the student sees the scores and the new status, of the own entry only', back.store.get('submissions')[0].status === 'advanced' && back.store.get('scores').length === 2 && back.store.get('submissions').length === 1, JSON.stringify(back.store.get('scores')).slice(0, 300));
  const again = side('company');
  check('open: coming back to the company, everything is still there', again.store.get('submissions').find(x => x.id === mine.id).status === 'advanced' && again.store.get('ai_jury_reviews').length === 3);
  check('open: the organiser finds it on Discover, without the entries', side('organiser').store.get('programs').some(x => x.id === prog) && !side('organiser').store.get('submissions').some(x => x.program_id === prog));
  const page = await w.jira.page({ action: 'shortlist', ...Object.fromEntries(new URL(text().match(/https?:\S+challenge\.html\S+/)[0]).searchParams) });
  check('open: the page behind the comment lists the entries', page.body.hackathon.entries.length === 3 && page.body.hackathon.entries.every(e => e.ai != null) && page.body.hackathon.teams === 3);
}
{   // the partner hunt: nobody on the list fits, a crew looks on the web (the server's code, stand-in web and models)
  const seen = [], { w } = world('company', { seen }), call = (fn, args = {}) => w.answer('POST', '/rest/v1/rpc/' + fn, {}, args), all = t => w.store.get(t);
  const text = () => w.jira.items().find(i => i.key === HUNTED.key).comments.map(c => c.text).join('\n===\n');
  await w.jira.addLabel(HUNTED.key); await w.idle();
  const ch = all('challenges').find(c => c.title === HUNTED.title), before = JSON.stringify([all('invitations'), all('email_log') || [], all('partners')]);
  check('hunt: not before there is a shortlist', /not possible/.test((await call('hunt_partners', { p_ch: (await w.answer('POST', '/rest/v1/challenges', { prefer: 'return=representation' }, { owner_id: w.me, title: 'Draft', problem_text: 'x', status: 'draft' })).body[0].id })).body.message));
  const id = (await call('hunt_partners', { p_ch: ch.id })).body, twice = (await call('hunt_partners', { p_ch: ch.id })).body; await w.idle();
  const h = all('partner_hunts').find(x => x.id === id), finds = all('hunt_finds').filter(f => f.hunt_id === id), by = n => finds.find(f => f.company.startsWith(n));
  check('hunt: pressed twice, one hunt, and it ends', id === twice && all('partner_hunts').length === 1 && h.status === 'done' && h.board.phase === 'done', JSON.stringify([h.status, h.note]));
  check('hunt: fits, fits after an answer, does not prove it', by('Lantai').verdict === 'fits' && by('Lapis').answer && by('Lapis').verdict === 'fits' && by('Kedai').verdict === 'rejected' && /does not prove this/.test(by('Kedai').reason), JSON.stringify(finds.map(f => [f.company, f.verdict, f.score, f.answer, f.reason])));
  check('hunt: an unanswered objection caps the score, an invented quote is gone', by('Salut').score <= 70 && !by('Salut').answer && finds.every(f => !JSON.stringify(f.facts).includes('NASA')), String(by('Salut').score));
  check('hunt: no address is kept, nobody is invited, the directory stays as it is', !/@/.test(JSON.stringify([h, finds])) && JSON.stringify([all('invitations'), all('email_log') || [], all('partners')]) === before);
  check('hunt: the result is a comment in Jira', /IndustryBridge web search for a company[\s\S]*nobody has been contacted/.test(text()), text().slice(-500));
  check('hunt: the sample is replayed, nothing left the browser', seen.length === 0, seen.join());
  await call('hunt_review', { p_find: by('Salut').id, p_action: 'aside' });
  check('hunt: a find can be put aside; the directory is for the admin', by('Salut').review === 'aside' && (await call('hunt_review', { p_find: by('Lantai').id, p_action: 'added' })).status === 400);
  check('hunt: a rejected company, or one put aside, is not invited', (await call('hunt_invite', { p_ch: ch.id, p_finds: [by('Kedai').id] })).status === 400 && (await call('hunt_invite', { p_ch: ch.id, p_finds: [by('Salut').id] })).status === 400 && !all('candidates').some(k => /-W/.test(k.code)));
  const mails = () => w.activity.filter(x => x.mail && /Lantai|Lapis/.test(x.mail.to)); await call('hunt_invite', { p_ch: ch.id, p_finds: [by('Lapis').id, by('Lantai').id] }); await w.idle();
  const asked = all('candidates').filter(k => k.challenge_id === ch.id && /-W\d$/.test(k.code)).map(k => all('invitations').find(i => i.candidate_id === k.id));
  check('hunt: ticked ones are invited like a listed solver, to a stand-in address', asked.length === 2 && asked.every(i => i.sent_at && i.guardian_result === 'ok' && /^[\w.-]+@not-joined\.test$/.test(i.email_to)) && all('challenges').find(x => x.id === ch.id).status === 'invited', JSON.stringify(asked));
  check('hunt: two letters to read, none leaves the browser, the client is not named', mails().length === 2 && mails().every(x => /Why you: we read https:/.test(x.mail.text) && !/Kenanga/i.test(x.mail.text)) && seen.every(u => u.endsWith('/agent-llm/chat/completions')), JSON.stringify(mails().map(x => x.mail)));
  check('hunt: the comment in Jira says written, not sent', /IndustryBridge invitations\s*Letter written for [^.]*Lantai[^.]*\. These companies have not joined[\s\S]*nothing was sent to them/.test(text()) && !/Sent to [^.]*Lantai/.test(text()), text().slice(0, 400));
  check('hunt: nobody can answer for a real company in the trial', /in the name of a real company/.test(JSON.stringify((await w.answer('POST', '/functions/v1/bridge', {}, { action: 'bid', inv: asked[0].candidate_id, k: 'trial' })).body)));
  await call('hunt_partners', { p_ch: ch.id }); await w.idle(); await call('hunt_partners', { p_ch: ch.id }); await w.idle();
  check('hunt: three a day for one problem', /three times today/.test((await call('hunt_partners', { p_ch: ch.id })).body.message));
}
{   // busy models half way: what was checked is kept, and the next press goes on from there
  let down = true;
  const seen = [], w = createWorld({ data, recorded: { ...story, search: {} }, kind: 'company', kv: memory(), net: mockNet({ seen, fail: (u, b) => down && /You are the Skeptic/.test(JSON.stringify(b)) }), pace: 0 }), call = (fn, args = {}) => w.answer('POST', '/rest/v1/rpc/' + fn, {}, args);
  const [c] = (await w.answer('POST', '/rest/v1/challenges', { prefer: 'return=representation' }, { owner_id: w.me, title: 'A new wall', problem_text: 'Our wall is old and we need a new one that does not hold dust.', status: 'draft' })).body;
  await call('challenge_brief', { p_ch: c.id }); await w.idle(); await call('challenge_scout', { p_ch: c.id }); await w.idle();
  const id = (await call('hunt_partners', { p_ch: c.id })).body; await w.idle();
  const h = () => w.store.get('partner_hunts').find(x => x.id === id);
  check('hunt: the Skeptic got no answer: it stops there and says so', h().status === 'failed' && h().board.phase === 'doubt' && /busy/.test(h().note), JSON.stringify([h().status, h().board.phase, h().note]));
  check('hunt: a problem of the visitor uses the web search', seen.some(u => u.endsWith('/ib-research')) && seen.every(u => /\/functions\/v1\/(agent-llm\/chat\/completions|ib-match|ib-research)$/.test(u)));
  down = false; const n = seen.filter(u => u.endsWith('/ib-research')).length;
  const same = (await call('hunt_partners', { p_ch: c.id })).body; await w.idle();
  check('hunt: the next press goes on from the board, without a new search', same === id && h().status === 'done' && seen.filter(u => u.endsWith('/ib-research')).length === n, JSON.stringify([h().status, h().note]));
}
/* ---------------- the other four sides, and what they share with the first three ---------------- */
{
  const rpc = (w, name, body = {}) => w.answer('POST', '/rest/v1/rpc/' + name, {}, body);
  const seen = [], kv = memory(), { w } = world('expert', { kv, seen }), all = t => w.store.get(t);
  const list = (await rpc(w, 'my_invitations')).body, names = new Set(list.map(i => i.solver_name));
  check('expert: a counter-offer to answer and a new invitation, all of one person', list.length === 2 && names.size === 1 && list.some(i => i.counterOpen) && list.some(i => !i.proposal), JSON.stringify(list).slice(0, 300));
  check('expert: nothing about the other solvers on the list', all('candidates').length === 2 && all('proposals').length === 1 && !JSON.stringify(list).includes('budget_max'), String(all('candidates').length));
  const talks = all('offers'), k = talks[0].candidate_id, refused = talks.find(o => o.status === 'refused');
  check('expert: the agents talked price, one counter was under the lowest price', refused && refused.side === 'client' && refused.price_rm < 42000 && talks.filter(o => o.status === 'open').length === 1, JSON.stringify(talks.map(o => [o.side, o.round, o.price_rm, o.status])));
  check('expert: the lowest price is in no offer, note or agent run', !JSON.stringify([talks.map(o => [o.note, o.terms, o.refused_reason]), all('agent_runs')]).includes('42000'));
  const mine = talks.find(o => o.status === 'open' && o.side === 'solver');   // with the stand-in models the last word is the expert's
  if (mine) await rpc(w, 'respond_offer', { p_offer: mine.id, p_action: 'withdraw' });
  const low = await rpc(w, 'make_offer', { p_candidate: k, p_side: 'solver', p_price_rm: 30000 });
  check('expert: an own offer under the own lowest price is refused', low.body.status === 'refused' || low.status >= 400, JSON.stringify(low.body));
  const fair = await rpc(w, 'make_offer', { p_candidate: k, p_side: 'solver', p_price_rm: 90000 }); await w.idle();
  const reply = all('offers').filter(o => o.side === 'client').pop();
  check('expert: the company answers the offer by its fixed rule', fair.status < 300 && reply.status === 'open' && reply.price_rm < 90000, JSON.stringify([fair.body, all('offers').map(o => [o.side, o.round, o.price_rm, o.status])]));
  check('expert: the story needs no model call', seen.length === 0, seen.join());
  await rpc(w, 'respond_offer', { p_offer: reply.id, p_action: 'accept' }); await w.idle();
  check('expert: a person accepts the price', all('offers').find(o => o.id === reply.id).status === 'accepted');
  const bid = all('proposals').find(p => p.candidate_id === k);
  check('expert: the accepted price is the bid, and the company picks it', !!bid && Number(bid.cost_rm) === Number(reply.price_rm) && bid.status === 'selected' && !(await rpc(w, 'my_invitations')).body.some(i => !i.proposal), JSON.stringify(bid));
  const ask = (action, x) => w2.answer('POST', '/functions/v1/bridge', {}, { action, inv: k, k: 'trial', ...x }), { w: w2 } = world('expert'), open = () => w2.store.get('offers').some(o => o.candidate_id === k && o.status === 'open');
  const out = await ask('optout', { scope: 'All' });
  check('expert: invitations can be stopped, and that can be undone', !!out.body.optout_id && (await ask('bid')).body.optedOut === true && (await ask('undoOptout', { optout_id: out.body.optout_id })).body.ok && (await ask('bid')).body.optedOut === false, JSON.stringify(out.body));
  const before = open(); await ask('respond', { answer: 'declined' });
  check('expert: a declined invitation leaves no offer to accept', before && !open());
}
{
  const rpc = (w, name, body = {}) => w.answer('POST', '/rest/v1/rpc/' + name, {}, body);
  const { w } = world('admin'), all = t => w.store.get(t), asks = all('role_requests').filter(r => r.status === 'pending'), solver = asks.find(r => r.role === 'expert');
  check('admin: two people ask for a role', asks.length === 2 && !!solver && !!solver.expert_id);
  await rpc(w, 'decide_role_request', { p_request: solver.id, p_approve: true });
  check('admin: a yes gives the role and links the profile', all('user_roles').some(r => r.user_id === solver.user_id && r.role === 'expert') && all('experts').find(x => x.id === solver.expert_id).claimed_by === solver.user_id);
  check('admin: a request is answered once', (await rpc(w, 'decide_role_request', { p_request: solver.id, p_approve: false })).status >= 400);
  const { w: st } = world('student');
  check('student: cannot answer a request for a role', (await rpc(st, 'decide_role_request', { p_request: solver.id, p_approve: true })).status >= 400);
  check('student: sees no lowest price, no request of others and no question of another team', !st.store.get('role_requests').length && !JSON.stringify(st.store.get('agent_settings')).includes('42000')
    && !(await get(st, 'mentor_slots?select=*')).body.some(x => x.status === 'booked'), JSON.stringify((await get(st, 'mentor_slots?select=*')).body));
}
{
  const rpc = (w, name, body = {}) => w.answer('POST', '/rest/v1/rpc/' + name, {}, body);
  const seen = [], { w } = world('student', { seen }), all = t => w.store.get(t), sprint = all('programs').find(p => p.code === 'P001').id;
  await rpc(w, 'hall_join', { p_program: sprint }); await rpc(w, 'request_team_building', { p_program: sprint }); await w.idle();
  const p = all('team_proposals').find(x => x.members.includes(w.me));
  check('team: the agents suggest four people, with a name', !!p && p.members.length === 4 && p.status === 'proposed' && !!p.name, JSON.stringify(p));
  await rpc(w, 'answer_team', { p_proposal: p.id, p_answer: 'accepted' }); await w.idle();
  const mine = all('team_members').find(m => m.user_id === w.me && m.program_id === sprint).team_id;
  check('team: after four yeses it is one team', all('team_members').filter(m => m.team_id === mine).length === 4 && all('team_proposals').find(x => x.id === p.id).status === 'formed', JSON.stringify(all('team_proposals').find(x => x.id === p.id)));
  const slots = (await rpc(w, 'team_mentor_slots', { p_team: mine })).body;
  check('mentor time: a free time shows who, not the meeting link', slots.length > 0 && slots.every(x => x.mentor && !x.meeting_link));
  await rpc(w, 'book_mentor_slot', { p_slot: slots[0].id, p_team: mine, p_topic: 'Which camera first?' });
  check('mentor time: booked once, for the team', (await rpc(w, 'team_mentor_slots', { p_team: mine })).body.some(x => x.mine && x.topic === 'Which camera first?') && (await rpc(w, 'book_mentor_slot', { p_slot: slots[0].id, p_team: mine, p_topic: 'Again please' })).status >= 400);
  check('team: the story needs no model call', seen.length === 0, seen.join());
}
{
  const rpc = (w, name, body = {}) => w.answer('POST', '/rest/v1/rpc/' + name, {}, body);
  const seen = [], { w } = world('organiser', { seen }), all = t => w.store.get(t), sprint = all('programs').find(p => p.code === 'P001');
  const id = (await rpc(w, 'request_poster', { p_program: sprint.id, p_wishes: null })).body; await w.idle();
  const p = all('posters').find(x => x.program_id === sprint.id), prize = Number(sprint.prize_pool_rm).toLocaleString('en-MY');
  check('poster: backgrounds to choose from, the prize comes from the program', !!id && p.status === 'ready' && p.drafts.length >= 3 && JSON.stringify(p.layers).includes(prize), JSON.stringify(p).slice(0, 300));
  check('poster: not approved before a design is chosen', (await rpc(w, 'approve_poster', { p_poster: p.id })).status >= 400);
  await rpc(w, 'choose_poster', { p_poster: p.id, p_draft: 0, p_template: 'songket' }); await rpc(w, 'approve_poster', { p_poster: p.id });
  check('poster: chosen, then approved by a person', all('posters').find(x => x.id === p.id).status === 'approved' && seen.length === 0, seen.join());
}
{
  const { w } = world('mentor'), all = t => w.store.get(t);
  check('mentor: one new invite, entries to read, and only the own times', all('mentor_invites').filter(i => i.status === 'invited').length === 1 && all('submissions').length > 1 && all('mentor_slots').every(s => s.mentor_id === w.me));
}
{
  const rpc = (w, name, body = {}) => w.answer('POST', '/rest/v1/rpc/' + name, {}, body), room = (w, body) => w.answer('POST', '/functions/v1/bridge', {}, body);
  const { w } = world('company'), all = t => w.store.get(t), bid = all('proposals').find(p => p.status === 'submitted'), g = () => all('engagements').find(x => x.proposal_id === bid.id);
  await room(w, { action: 'clientAccept', ch: bid.challenge_id, proposal_id: bid.id }); await w.idle();
  check('project: the solver delivers the first milestone, the next waits', g().milestones[0].status === 'delivered' && g().milestones[1].status === 'pending', JSON.stringify(g()));
  check('project: the company cannot deliver, nor end it early', (await rpc(w, 'engagement_milestone', { p_id: g().id, p_n: 2, p_status: 'delivered' })).status >= 400 && (await rpc(w, 'engagement_close', { p_id: g().id, p_status: 'done' })).status >= 400);
  for (const m of g().milestones) { await rpc(w, 'engagement_milestone', { p_id: g().id, p_n: m.n, p_status: 'done' }); await w.idle(); }
  check('project: every milestone accepted, then ended, then rated', (await rpc(w, 'engagement_rate', { p_id: g().id, p_stars: 5 })).status >= 400 && (await rpc(w, 'engagement_close', { p_id: g().id, p_status: 'done' })).status < 300
    && (await rpc(w, 'engagement_rate', { p_id: g().id, p_stars: 5 })).status < 300 && g().status === 'done' && g().client_rating === 5, JSON.stringify(g()));
}
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
