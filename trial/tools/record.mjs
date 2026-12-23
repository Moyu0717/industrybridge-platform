// Runs the sample story once with the live models and writes trial/recorded.json: every model answer (replayed in the
// trial for exactly the same question) and the state of the story where a visitor starts.
//   node trial/tools/record.mjs            (needs the network; GitHub Actions: "Record saved runs", what = trial)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createWorld } from '../world.js';
import { HARD, SAMPLE_ENTRY } from '../hackathon.js';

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
  say('a problem nobody fits: opened to students');
  const both = memory(), w3 = open('company', both, out.story), call = async (x, fn, args) => { const r = await x.answer('POST', `/rest/v1/rpc/${fn}`, {}, args); must(r.status < 300, `${fn}: ${r.body && r.body.message}`); await x.idle(); return r.body; };
  await w3.jira.addLabel(HARD.key); await w3.idle();
  const hard = () => w3.store.get('challenges').find(c => c.title === HARD.title), best = Math.max(0, ...w3.store.get('candidates').filter(k => k.challenge_id === hard().id).map(k => k.score));
  must(hard().status === 'shortlisted', HARD.key + ': ' + hard().status); say(`  best match ${best} of 100`);
  must(best < 60, `somebody fits ${HARD.key} (${best} of 100), so it cannot show what happens when nobody does: choose another problem in hackathon.js`);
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
  say('compare'); await rpc('challenge_compare', { p_ch: ch.id }); must(status() === 'selecting', 'no comparison');
  for (const b of data.bids) {   // one plan per possible winner
    say('plan for ' + b.candidate_ref);
    const w2 = open('company', kv.copy()), p = w2.store.get('proposals').find(x => x.candidate_id === by(b.candidate_ref).id);
    w2.bridge.clientAccept({ ch: ch.id, proposal_id: p.id }); await w2.idle();
    must(w2.store.get('engagements')[0].milestones.length >= 3, 'no milestones');
  }

  /* ---- the organiser: one line to a program, and the AI jury ---- */
  w = open('organiser', memory());
  say('program'); await rpc('request_program_design', { p_brief: PROGRAM_LINE });
  const plan = w.store.get('ai_plans')[0];
  must(plan.status === 'ready' && ['plan', 'milestones', 'rubric', 'poster_copy', 'outreach'].every(k => plan.sections[k] === 'ready'), 'program: ' + JSON.stringify(plan.sections));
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
