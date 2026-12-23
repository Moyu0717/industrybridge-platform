// Runs the sample story once with the live models and writes trial/recorded.json: every model answer (replayed in the
// trial for exactly the same question) and the state of the story where a visitor starts.
//   node trial/tools/record.mjs            (needs the network; GitHub Actions: "Record saved runs", what = trial)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createWorld } from '../world.js';

export const PROGRAM_LINE = 'A 6-week hybrid hackathon at UTeM in Melaka where students cut food waste in campus canteens, teams of 3 to 5.';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const memory = (m = new Map()) => ({ get: k => m.get(k) ?? null, set: (k, v) => m.set(k, v), del: k => m.delete(k), copy: () => memory(new Map(m)) });

export async function recordAll({ data, net, pace = 1, say = console.log, keep = {}, onPart = () => {} }) {
  const out = { at: new Date().toISOString().slice(0, 16), llm: { ...keep.llm }, search: { ...keep.search }, story: {}, log: {} };
  const onLive = (what, key, value) => { out[what][key] = value; onPart(out); };
  // answers recorded a moment ago are replayed when the same question comes again
  const open = (kind, kv) => createWorld({ data, recorded: { ...out, at: undefined, story: {} }, kind, kv, net, onLive, pace,
    onActivity: a => say(`  ${a.agent}: ${a.text}${a.detail ? ' (' + a.detail + ')' : ''}`) });
  const must = (ok, what) => { if (!ok) throw new Error('the story broke: ' + what); };
  // the visitor meets these lines as a recording, whatever they were when the story ran
  const asRecorded = list => list.map(a => a.how === 'live' ? { ...a, how: 'recorded', text: `recorded answer from ${a.model}` } : a);
  const snapshot = (w, names) => Object.fromEntries(names.map(t => [t, structuredClone(w.tables()[t])]));

  /* ---- the company: CH001 up to three bids in ---- */
  const kv = memory();
  let w = open('company', kv);
  const ch = w.store.get('challenges')[0], status = () => w.store.get('challenges')[0].status;
  const code = k => { const s = w.store.get(k.expert_id ? 'experts' : 'partners').find(x => x.id === (k.expert_id || k.partner_id)); return s.code; };
  const rpc = async (fn, args) => { const r = await w.answer('POST', `/rest/v1/rpc/${fn}`, {}, args); must(r.status < 300, `${fn}: ${r.body && r.body.message}`); await w.idle(); };
  say('brief'); await rpc('challenge_brief', { p_ch: ch.id }); must(status() === 'briefed', 'no brief');
  const list = () => w.store.get('candidates'), by = c => list().find(k => code(k) === c);
  say('shortlist'); await rpc('challenge_scout', { p_ch: ch.id }); must(status() === 'shortlisted', 'no shortlist');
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
  out.log.company = asRecorded(w.activity);
  out.story.company = snapshot(w, ['challenges', 'challenge_briefs', 'candidates', 'invitations', 'proposals', 'agent_runs']);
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
  return out;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'trial/data.json'), 'utf8'));
  const win = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'supabase-config.js'), 'utf8'), { window: win });
  // Every answer is written down at once: if a later step fails, the next run (PART=file) goes on from there.
  const part = process.env.PART || path.join(root, 'trial/recorded.part.json');
  const keep = fs.existsSync(part) ? JSON.parse(fs.readFileSync(part, 'utf8')) : {};
  const out = await recordAll({ data, net: { url: win.IB_SUPABASE.url, key: win.IB_SUPABASE.key, fetch }, keep, onPart: o => fs.writeFileSync(part, JSON.stringify({ llm: Object.fromEntries(Object.entries(o.llm).filter(([, v]) => !v.fail)), search: o.search })) });
  fs.writeFileSync(path.join(root, 'trial/recorded.json'), JSON.stringify(out));
  fs.rmSync(part, { force: true });
  console.log(`recorded ${Object.keys(out.llm).length} model answers and ${Object.keys(out.search).length} searches`);
}
