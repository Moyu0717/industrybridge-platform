// Runs the sample story once with the live models and writes trial/recorded.json: every model answer (replayed in the
// trial for exactly the same question) and the state of the story where a visitor starts.
//   node trial/tools/record.mjs            (needs the network; GitHub Actions: "Record saved runs", what = trial)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createWorld } from '../world.js';
import { HARD, HUNTED, SAMPLE_ENTRY } from '../hackathon.js';

export const PROGRAM_LINE = 'A 6-week hybrid hackathon at UTeM in Melaka where students cut food waste in campus canteens, teams of 3 to 5.';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const memory = (m = new Map()) => ({ get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v), del: k => m.delete(k), copy: () => memory(new Map(m)) });

export async function recordAll({ data, net, pace = 1, say = console.log, keep = {}, onPart = () => {} }) {
  const out = { at: new Date().toISOString().slice(0, 16), llm: { ...keep.llm }, search: { ...keep.search }, story: {}, log: {} };
  const used = { llm: new Set(), search: new Set() };
  const onLive = (what, key, value) => { out[what][key] = value; used[what].add(key); onPart(out); };
  // answers recorded a moment ago are replayed when the same question comes again
  const open = (kind, kv, story = {}) => createWorld({ data, recorded: { ...out, at: undefined, story }, kind, kv, net, onLive, onReplay: (what, key) => used[what].add(key), pace,
    onActivity: a => say(`  ${a.agent}: ${a.text}${a.detail ? ' (' + a.detail + ')' : ''}`) });
  const must = (ok, what) => { if (!ok) throw new Error('the story broke: ' + what); };
  // the visitor meets these lines as a recording, whatever they were when the story ran
  const asRecorded = list => list.map(a => a.how === 'live' ? { ...a, how: 'recorded', text: `recorded answer from ${a.model}` } : a);
  // The company's story began nine days before: bids take days, and the Guardian lets nobody be invited twice in a week.
  const earlier = v => typeof v === 'string' ? (/^\d{4}-\d\d-\d\dT/.test(v) ? new Date(Date.parse(v) - 9 * 864e5).toISOString() : v)
    : Array.isArray(v) ? v.map(earlier) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, earlier(x)])) : v;
  const snapshot = (w, names) => Object.fromEntries(names.map(t => [t, structuredClone(w.tables()[t])]));

  /* ---- the company: CH001 up to three bids in ---- */
  const kv = memory();
  let w = open('company', kv);
  const ch = w.store.get('challenges')[0], status = () => w.store.get('challenges')[0].status;
  const code = k => { const s = w.store.get(k.expert_id ? 'experts' : 'partners').find(x => x.id === (k.expert_id || k.partner_id)); return s.code; };
  const rpc = async (fn, args) => { const r = await w.answer('POST', `/rest/v1/rpc/${fn}`, {}, args); must(r.status < 300, `${fn}: ${r.body && r.body.message}`); await w.idle(); };
  say('brief'); await rpc('challenge_brief', { p_ch: ch.id });    // it came from Jira: the search follows the brief by itself
  const list = () => w.store.get('candidates'), by = c => list().find(k => code(k) === c);
  must(status() === 'shortlisted', 'no shortlist');
  say('  ' + list().map(k => `${code(k)} ${k.score}`).join(', '));
  // Only the fictional solvers may bid. One that the Matchmaker did not pick is added by the company, and the page says so.
  for (const b of data.bids.filter(x => !by(x.candidate_ref))) {
    const type = b.candidate_ref.startsWith('DX') ? 'expert' : 'partner', same = list().filter(k => k.solver_type === type).length + 1;
    const s = w.store.get(type + 's').find(x => x.code === b.candidate_ref);
    say(`  ${b.candidate_ref} was not picked: added by the company`);
    w.rest.insert('candidates', { code: `${ch.code}-${type === 'expert' ? 'E' : 'P'}${same}`, challenge_id: ch.id, solver_type: type, [type + '_id']: s.id, rank: same,
      evidence: 'Added by the company, not picked by the Matchmaker (sample story).', is_demo: true });
  }
  say('invite');
  await rpc('challenge_invite', { p_ch: ch.id, p_track: 'research', p_candidates: ['DX01', 'DX03'].map(by).filter(Boolean).map(k => k.id) }); must(status() === 'invited', 'experts not invited');
  await rpc('challenge_invite', { p_ch: ch.id, p_track: 'partner', p_candidates: ['DP01', 'DP02'].map(by).map(k => k.id) }); must(status() === 'invited', 'companies not invited');
  for (const b of data.bids) {
    w.bridge.submitBid({ inv: by(b.candidate_ref).id, approach: `${b.approach} Payment: ${b.payment_terms}.`, weeks: b.weeks, cost_rm: b.cost_rm, team: b.team, ip_terms: b.ip_terms,
      support_months: b.support_months, payment_terms: /upfront/.test(b.payment_terms) ? 'one payment' : 'by milestone' });
  }
  await w.idle(); must(status() === 'receiving', 'no bids');
  must(w.jira.items()[0].comments.length >= 6, 'the comments did not reach the sample Jira');
  out.log.company = asRecorded(w.activity);
  out.story.company = earlier(snapshot(w, ['challenges', 'challenge_briefs', 'candidates', 'invitations', 'proposals', 'agent_runs', 'jira_connections', 'jira_links', 'jira_events', 'trial_jira']));
  say('a work item gets the label');
  const w1 = open('company', memory(), out.story), took = await w1.jira.addLabel('FAC-15'); await w1.idle();
  const fac = w1.store.get('challenges').find(c => c.title === w1.jira.items().find(i => i.key === 'FAC-15').title);
  must(took.ok && fac && fac.status === 'shortlisted', 'FAC-15: ' + (fac ? fac.status : took.message));
  const lim = w1.store.get('candidates').find(k => k.challenge_id === fac.id && code(k) === 'DX01');   // the visitor's likely next step
  must(lim, 'DX01 is not on the shortlist of FAC-15');
  await w1.answer('POST', '/rest/v1/rpc/challenge_invite', {}, { p_ch: fac.id, p_track: 'research', p_candidates: [lim.id] }); await w1.idle();
  must(w1.store.get('challenges').find(c => c.id === fac.id).status === 'invited', 'nobody was invited for FAC-15');
  /* ---- the expert and the solution company: one bid with a counter-offer, one new invitation, and price talks between the agents ---- */
  say('the solvers\' own side');
  const at15 = c => w1.store.get('candidates').find(k => k.challenge_id === fac.id && code(k) === c);
  if (!at15('DP01')) {
    say('  DP01 was not picked: added by the company');
    w1.rest.insert('candidates', { code: `${fac.code}-P9`, challenge_id: fac.id, solver_type: 'partner', partner_id: w1.store.get('partners').find(x => x.code === 'DP01').id, rank: 9, evidence: 'The company added you by hand.', is_demo: true });
  }
  await w1.answer('POST', '/rest/v1/rpc/challenge_invite', {}, { p_ch: fac.id, p_track: 'partner', p_candidates: [at15('DP01').id] }); await w1.idle();
  must(['DX01', 'DP01'].every(c => (w1.store.get('invitations').find(i => i.candidate_id === at15(c).id) || {}).sent_at), 'DX01 and DP01 are not both invited for FAC-15');
  const own = new Set(w1.store.get('candidates').filter(k => ['DX01', 'DP01'].includes(code(k))).map(k => k.id)), only = (t, f) => structuredClone(w1.tables()[t].filter(f));
  out.story.solver = { challenges: only('challenges', () => true), challenge_briefs: only('challenge_briefs', () => true), candidates: only('candidates', k => own.has(k.id)),
    ...Object.fromEntries(['invitations', 'proposals'].map(t => [t, only(t, r => own.has(r.candidate_id))])), offers: [], procurement_limits: [] };
  // Below the lowest price of either solver at first (the server refuses that), then up to where the solver's agent advises to say yes.
  const limits = { expert: [40000, 111000], partner: [55000, 112500] };
  const solver = structuredClone(out.story.solver);
  for (const kind of ['expert', 'partner']) {   // each on the own side: nobody there answers for the visitor
    const x = open(kind, memory(), out.story), bid = x.store.get('proposals')[0], [target_rm, max_rm] = limits[kind];
    x.rest.insert('procurement_limits', { challenge_id: fac.id, target_rm, max_rm, set_by: fac.owner_id });
    x.addJob('trial.company_reply', { candidate_id: bid.candidate_id }); x.addJob('offers.negotiate', { challenge_id: fac.id }); await x.idle();
    const after = x.store.get('proposals')[0], thread = x.store.get('offers');
    must(after.counter_price, kind + ': no counter-offer'); must(thread.length > 2 && thread.at(-1).status === 'open', kind + ': no price talk');
    if (thread.at(-1).side !== 'client' || !thread.some(o => o.refusal)) say(`  WARNING: ${kind}: no open offer of the company, or no refused one`);
    say(`  ${kind}: the company asks for ${after.counter_price}; ` + thread.map(o => `${o.side} ${o.price_rm} ${o.status}${o.refusal ? ' (' + o.refusal + ')' : ''}`).join(', '));
    Object.assign(solver.proposals.find(p => p.id === bid.id), structuredClone(after)); solver.offers.push(...structuredClone(thread));
  }
  out.story.solver = solver;
  out.log.solver = [];
  say('a problem nobody fits: opened to students');
  const both = memory(), w3 = open('company', both, out.story), call = async (x, fn, args) => { const r = await x.answer('POST', `/rest/v1/rpc/${fn}`, {}, args); must(r.status < 300, `${fn}: ${r.body && r.body.message}`); await x.idle(); return r.body; };
  await w3.jira.addLabel(HARD.key); await w3.idle();
  const hard = () => w3.store.get('challenges').find(c => c.title === HARD.title), best = Math.max(0, ...w3.store.get('candidates').filter(k => k.challenge_id === hard().id).map(k => k.score));
  must(hard().status === 'shortlisted', HARD.key + ': ' + hard().status); say(`  best match ${best} of 100`);
  must(best < 60, `somebody fits ${HARD.key} (${best} of 100), so it cannot show what happens when nobody does: choose another problem in hackathon.js`);
  const hunt = async (x, key, title) => {   // the crew looks on the web; the search, the pages and every answer are replayed later
    const c = x.store.get('challenges').find(y => y.title === title); await call(x, 'hunt_partners', { p_ch: c.id });
    const h = x.store.get('partner_hunts').at(-1), f = x.store.get('hunt_finds').filter(y => y.hunt_id === h.id); must(h.status === 'done', `${key}: the hunt ${h.status}: ${h.note}`);
    say(`  ${key}: ${h.summary} ${f.map(y => `${y.company} ${y.score ?? '-'}`).join(', ')}`); return f.filter(y => y.verdict === 'fits').length;
  };
  await hunt(w3, HARD.key, HARD.title);   // whatever it finds: the visitor may press the button here too
  const text = await call(w3, 'open_text', { p_ch: hard().id }); say('  students read: ' + text);
  const pid = await call(w3, 'open_to_students', { p_ch: hard().id, p_text: text }), design = w3.store.get('ai_plans').find(p => p.id === pid);
  must(design.status === 'ready' && ['plan', 'milestones', 'rubric'].every(k => design.sections[k] === 'ready'), 'hackathon: ' + JSON.stringify(design.sections));
  const inDays = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const gid = await call(w3, 'open_hackathon', { p_plan: pid, p_register: inDays(21), p_submit: inDays(50), p_prize: 5000 });
  const read = async id => { await call(w3, 'request_jury', { p_submission: id }); const r = w3.store.get('ai_jury_reviews').find(x => x.submission_id === id); must(r && r.judges.length === 5, 'jury incomplete'); say(`  ${w3.store.get('submissions').find(x => x.id === id).title}: ${JSON.stringify(r.verdict.scores)} ${r.verdict.recommendation}`); };
  for (const x of w3.store.get('submissions').filter(x => x.program_id === gid)) await read(x.id);
  const st = open('student', both), team = await call(st, 'register_solo', { p_program: gid });   // the visitor's sample entry, from the student side
  const sent = await st.answer('POST', '/rest/v1/submissions', { prefer: 'return=representation' }, { team_id: team, program_id: gid, submitted_by: st.me, title: SAMPLE_ENTRY.title, description: SAMPLE_ENTRY.description, app_url: null, video_url: null, round: 'Round 1' });
  must(sent.status === 201, 'the student could not submit'); await st.idle();
  await read(sent.body[0].id);
  say('a problem that needs a company from outside the list');
  const kv7 = memory(), w7 = open('company', kv7, out.story); await w7.jira.addLabel(HUNTED.key); await w7.idle();
  const far = w7.store.get('challenges').find(c => c.title === HUNTED.title), near = Math.max(0, ...w7.store.get('candidates').filter(k => k.challenge_id === far.id && k.solver_type === 'partner').map(k => k.score));
  must(far.status === 'shortlisted', HUNTED.key + ': ' + far.status); must(near < 60, `a company on the list fits ${HUNTED.key} (${near} of 100): choose another problem in hackathon.js`);
  must(await hunt(w7, HUNTED.key, HUNTED.title) > 0, `nobody on the web fits ${HUNTED.key}: record again, or choose another problem`);
  // the letters for what a visitor most likely ticks: one of the companies, or all that fit
  const good = w7.store.get('hunt_finds').filter(f => f.verdict === 'fits').map(f => f.id);
  for (const pick of [...good.map(id => [id]), ...(good.length > 1 ? [good] : [])]) {
    const x = open('company', kv7.copy(), out.story); await call(x, 'hunt_invite', { p_ch: far.id, p_finds: pick });
    const sent = x.store.get('invitations').filter(i => i.sent_at && x.store.get('candidates').find(k => k.id === i.candidate_id).challenge_id === far.id);
    must(sent.length === pick.length && sent.every(i => i.body && /@not-joined\.test$/.test(i.email_to)), `${HUNTED.key}: a letter is missing`); say(`  ${sent[0].subject}: ${sent[0].body}`);
  }
  say('price talks for the sample problem');
  const w4 = open('company', memory(), out.story); await call(w4, 'start_negotiation', { p_ch: ch.id });
  must(new Set(w4.store.get('offers').map(o => o.candidate_id)).size === 3, 'three agents should talk price'); say('  ' + w4.store.get('offers').filter(o => ['open', 'accepted'].includes(o.status)).map(o => `${o.side} ${o.price_rm} ${o.status}`).join(', '));
  say('a team from the agents');
  const w5 = open('student', memory()), sprint = w5.store.get('programs').find(p => p.code === 'P001').id;
  await call(w5, 'hall_join', { p_program: sprint }); await call(w5, 'request_team_building', { p_program: sprint });
  const team1 = w5.store.get('team_proposals')[0]; must(team1 && team1.members.length === 4, 'no team of four'); say(`  ${team1.name}: ${team1.why}`);
  say('Event Scout');
  const w8 = open('admin', memory()); await call(w8, 'scout_events', {});
  const run8 = w8.store.get('scrape_runs').at(-1); must(run8.finished_at && !run8.error && run8.added > 0, 'Event Scout found nothing: ' + run8.error); say(`  ${run8.found} pages, ${run8.added} new`);
  say('compare'); await rpc('challenge_compare', { p_ch: ch.id }); must(status() === 'selecting', 'no comparison');
  for (const b of data.bids) {   // one plan per possible winner
    say('plan for ' + b.candidate_ref);
    const w2 = open('company', kv.copy()), p = w2.store.get('proposals').find(x => x.candidate_id === by(b.candidate_ref).id);
    w2.bridge.clientAccept({ ch: ch.id, proposal_id: p.id }); await w2.idle();
    must(w2.store.get('engagements')[0].milestones.length >= 3, 'no milestones');
  }

  say('drafts for government funding');
  {
    const w7 = open('company', kv.copy());
    for (const [scheme, ref] of [['pprn', 'DX01'], ['crest', 'DX01'], ['smart_tech_up', 'DP01'], ['smart_tech_up', 'DP02']]) {   // what a visitor is likely to ask for
      const id = await call(w7, 'request_funding_draft', { p_ch: ch.id, p_scheme: scheme, p_proposal: w7.store.get('proposals').find(x => x.candidate_id === by(ref).id).id }), d = w7.store.get('funding_drafts').find(x => x.id === id);
      must(d.status === 'ready' && d.draft.sections.length === 6, `funding ${scheme} ${ref}: ${d.error || d.status}`); say(`  ${ref} ${scheme}: ${d.draft.title}${d.draft.removed.length ? ', numbers taken out: ' + d.draft.removed.join(', ') : ''}`);
    }
  }

  /* ---- the organiser: one line to a program, and the AI jury ---- */
  w = open('organiser', memory());
  say('program'); await rpc('request_program_design', { p_brief: PROGRAM_LINE });
  const plan = w.store.get('ai_plans')[0];
  must(plan.status === 'ready' && ['plan', 'milestones', 'rubric', 'poster_copy', 'outreach'].every(k => plan.sections[k] === 'ready'), 'program: ' + JSON.stringify(plan.sections));
  say('poster');
  const w6 = open('organiser', memory(), { organiser: snapshot(w, ['ai_plans']) }), drawn = await call(w6, 'create_program_from_plan', { p_plan: plan.id });
  for (const id of [drawn, w6.store.get('programs').find(p => p.code === 'P001').id]) {
    await call(w6, 'request_poster', { p_program: id });
    const p = w6.store.get('posters').find(x => x.program_id === id); must(p.status === 'ready' && p.drafts.length === 3, 'poster: ' + (p.error || p.status)); say(`  “${p.brief.headline}”, ${p.template}`);
  }
  const subs = [...w.store.get('submissions')].sort((a, b) => a.title < b.title ? -1 : 1);
  for (const [i, s] of subs.entries()) {
    say('jury: ' + s.title); await rpc('request_jury', { p_submission: s.id });
    const r = w.store.get('ai_jury_reviews').find(x => x.submission_id === s.id);
    must(r && r.judges.length === 5, 'jury incomplete');
    if (i > 0) continue;
    out.log.organiser = asRecorded(w.activity);
    out.story.organiser = snapshot(w, ['ai_plans', 'ai_jury_reviews', 'scores', 'agent_runs']);   // the first verdict is there already; the visitor asks for the others
  }
  for (const what of ['llm', 'search']) out[what] = Object.fromEntries(Object.entries(out[what]).filter(([k]) => used[what].has(k)));   // nothing left from an older story
  return out;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'trial/data.json'), 'utf8'));
  const win = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'supabase-config.js'), 'utf8'), { window: win });
  // Every answer is written down at once: if a later step fails, the next run (PART=file) goes on from there.
  // Answers of the last recording are kept while their question is the same; FRESH=1 asks everything again.
  const part = process.env.PART || path.join(root, 'trial/recorded.part.json'), last = path.join(root, 'trial/recorded.json');
  const from = fs.existsSync(part) ? part : !process.env.FRESH && fs.existsSync(last) ? last : null, keep = from ? JSON.parse(fs.readFileSync(from, 'utf8')) : {};
  const out = await recordAll({ data, net: { url: win.IB_SUPABASE.url, key: win.IB_SUPABASE.key, fetch }, keep, onPart: o => fs.writeFileSync(part, JSON.stringify({ llm: Object.fromEntries(Object.entries(o.llm).filter(([, v]) => !v.fail)), search: o.search })) });
  fs.writeFileSync(path.join(root, 'trial/recorded.json'), JSON.stringify(out));
  fs.rmSync(part, { force: true });
  console.log(`recorded ${Object.keys(out.llm).length} model answers and ${Object.keys(out.search).length} searches`);
}
