/* IndustryBridge · trial: the sample world behind "Try it without an account".
 *
 * What is real and what is not:
 *  - The agents are the same code the server runs (agents.js is built from supabase/functions/_shared/agents).
 *  - Their model answers come from the public router (agent-llm). The answers of the sample story were recorded once
 *    from that router (recorded.json) and are replayed; anything a visitor changes or adds is answered live.
 *  - The database is the demo seed, kept in this browser (rest.js). Nothing is written to the server, no email is sent,
 *    and only the fictional demo solvers (DX…, DP…) can be invited or make a bid.
 *  - The step rules below are the ones in supabase/migrations (bridge_api, bridge_agents, jury_panel, program_designer).
 *  - The expert, the solution company, the mentor and the admin, and what they share with the other sides, are in sides.js.
 *  - The company also gets the Jira bridge, with a stand-in for the Jira site (jira.js).
 *  - Each side keeps its own tables. A problem the company opens to students is the exception: that hackathon and the entries in
 *    it are the same on both sides (see "one hackathon, seen from both sides").
 */
import { createRest, RestError, uuid } from './rest.js';
import * as agents from './agents.js';
import { createJira, sampleJira, JIRA_SCHEMA } from './jira.js';
import { ENTRIES, HARD, SAMPLE_ENTRY } from './hackathon.js';
import { createSides, openSide, storyOf } from './sides.js';

const SCOUT_QUERIES = ['student hackathon 2027 Malaysia registration open', 'university innovation competition Malaysia 2027 registration', 'AI robotics competition students Malaysia 2027'];
const now = () => new Date().toISOString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clip = (s, n) => String(s ?? '').trim().slice(0, n);
const stop = (msg, status = 400) => { throw new RestError(status, msg, status === 404 ? 'P0002' : 'P0001'); };

/** A short stable key for a prompt, so a recorded answer is only replayed for exactly the same question. */
export function keyOf(...parts) {
  const s = JSON.stringify(parts);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/**
 * data:     { schema, common: {table: rows}, people: {company|student|organiser|expert|partner|mentor|admin: {user, tables}}, bids, rules }
 * recorded: { at, llm: {key: {json, provider, model, ms, at}}, search: {key: rows}, story: {company|organiser|solver: {table: rows}},
 *             log: {company|organiser|solver: [activity]} }
 * kv:       { get(k), set(k, v), del(k) } text storage shared by the tabs of this browser
 * net:      { url, key, fetch } the public addresses a trial may call: agent-llm, ib-match and ib-research, nothing else
 */
export function createWorld({ data, recorded = {}, kind, kv, net, onActivity = () => {}, onLive = null, onReplay = null, pace = 1, locks = null, site = 'https://moyu0717.github.io/industrybridge-platform/' }) {
  const person = data.people[kind];
  const me = person.user.id;

  /* ---------------- tables: the sample plus this browser's changes ---------------- */
  const DB = 'ib-trial-db-' + kind, REV = 'ib-trial-rev-' + kind, version = recorded.at || '';
  const schema = kind !== 'company' ? data.schema : { fks: [...data.schema.fks, ['jira_links', 'challenge_id', 'challenges', 'id'], ['jira_events', 'challenge_id', 'challenges', 'id']],
    tables: { ...data.schema.tables, ...JIRA_SCHEMA, bridge_candidates: { cols: { ...data.schema.tables.candidates.cols, solver_id: 'uuid', solver_name: 'text', org: 'text', invite_selected: 'boolean', sent_at: 'timestamp with time zone', response: 'text', responded_at: 'timestamp with time zone', email_to: 'text' },
      defaults: {}, uniques: [['id']], pk: ['id'], cascade: [] } } };
  let tables, revs = [], dirty = new Set(), saving = false;
  function fresh() {
    tables = {};
    const story = storyOf(recorded, kind);   // what the agents already did in the sample story
    for (const t of Object.keys(schema.tables)) tables[t] = structuredClone(story[t] || [...(data.common[t] || []), ...(person.tables[t] || [])]);
    if (kind === 'company' && !story.jira_links) sampleJira(tables, me, now());
    openSide(tables, kind, me);
  }

  /* ---- one hackathon, seen from both sides ----
   * Each side writes its own part and reads the other one's: what that person could read on the server, no more. A student gets the
   * published program, the teams, and the scores of the own entry. The company gets the student's team and entry. */
  const SHARE = 'ib-trial-share-', SHARE_REV = 'ib-trial-share-rev-', from = kind === 'company' ? 'student' : 'company', visitor = data.people.student.user.id;
  function ours() {
    const open = new Set(tables.programs.filter(g => g.challenge_id && g.status !== 'draft').map(g => g.id)), inside = r => open.has(r.program_id);
    if (kind === 'student') return { teams: tables.teams.filter(t => inside(t) && t.leader_id === me), team_members: tables.team_members.filter(m => inside(m) && m.user_id === me),
      submissions: tables.submissions.filter(x => inside(x) && x.submitted_by === me).map(({ status, ...x }) => x) };   // the status is the company's to change
    if (kind !== 'company') return null;
    const theirs = tables.submissions.filter(x => inside(x) && x.submitted_by === visitor), ids = new Set(theirs.map(x => x.id));
    return { programs: tables.programs.filter(g => open.has(g.id)), modules: tables.modules.filter(inside), teams: tables.teams.filter(t => inside(t) && t.leader_id !== visitor),
      team_members: tables.team_members.filter(m => inside(m) && m.user_id !== visitor), submissions: theirs.map(x => ({ id: x.id, status: x.status })), scores: tables.scores.filter(x => ids.has(x.submission_id)) };
  }
  function theirs() {
    const got = JSON.parse(kv.get(SHARE + from) || '{}');
    if (got.version !== version) return;
    for (const [t, rows] of Object.entries(got.tables)) {
      const pk = schema.tables[t].pk;
      for (const r of rows) {
        const have = tables[t].find(x => pk.every(c => x[c] === r[c]));
        if (have) Object.assign(have, r);
        else if (t === 'programs' || t === 'scores' || r.program_id && tables.programs.some(g => g.id === r.program_id)) tables[t].push(t === 'submissions' ? { status: 'submitted', ...r } : r);
      }
    }
  }
  let shared = '';
  function share() {
    const part = ours(), text = part && Object.values(part).some(r => r.length) ? JSON.stringify({ version, tables: part }) : '';
    if (text === shared || !text) return;
    shared = text;
    kv.set(SHARE + kind, text); kv.set(SHARE_REV + kind, stamp());
  }
  const stamp = () => String(Date.now()) + Math.random().toString(36).slice(2, 6);

  function sync() {
    const r = [kv.get(REV), kv.get(SHARE_REV + from)];
    if (tables && r[0] === revs[0] && r[1] === revs[1]) return;
    fresh();
    // the jury page opens on the newest program: here the one with entries to judge
    if (kind === 'organiser') for (const g of tables.programs) if (!tables.submissions.some(s => s.program_id === g.id)) g.created_at = '2026-11-01T00:00:00+00:00';
    tables.app_settings = [{ key: 'site_url', value: site }, { key: 'jira_site_url', value: site }];
    revs = r;
    const mine = JSON.parse(kv.get(DB) || '{}');
    if (mine.kind === kind && mine.version === version) Object.assign(tables, mine.tables);
    theirs();
  }
  function save() {
    if (saving) return;
    saving = true;
    queueMicrotask(() => {
      saving = false;
      const was = JSON.parse(kv.get(DB) || '{}'), old = was.kind === kind && was.version === version ? was.tables : {};
      for (const t of dirty) old[t] = tables[t];
      dirty = new Set();
      revs[0] = stamp();
      kv.set(DB, JSON.stringify({ kind, version, tables: old }));
      kv.set(REV, revs[0]);
      share();
    });
  }
  const store = {
    get(t) { if (!saving) sync(); return t === 'bridge_candidates' ? tables.candidates.map(k => cand(k.id)) : tables[t]; },   // that one is a view
    touch(t) { dirty.add(t); save(); },
  };

  /* ---------------- the database's triggers ---------------- */
  let jira = null;
  const STEP_JOB = { briefing: 'challenge.brief', scouting: 'challenge.scout', inviting: 'challenge.invite', comparing: 'challenge.compare' };
  const addJob = (job, payload) => { const [j] = rest.insert('jobs', { kind: job, payload, status: 'queued', run_after: now() }); wake(); return j.id; };
  function onWrite(table, op, row, before) {
    if (table === 'challenges' && (op === 'INSERT' || before.status !== row.status) && STEP_JOB[row.status]) {
      addJob(STEP_JOB[row.status], { challenge_id: row.id, is_demo: row.is_demo });
    }
    if (table === 'profiles' && op === 'UPDATE') {
      const card = store.get('profile_cards').find(c => c.id === row.id);
      if (card) { for (const k of Object.keys(card)) if (k in row) card[k] = structuredClone(row[k]); store.touch('profile_cards'); }
    }
    // the Open route (20261224100100_open_to_students.sql)
    if (table === 'programs' && row.status === 'open' && (op === 'INSERT' || before.status !== 'open') && hosted(row.id)) set('challenges', row.challenge_id, { program_id: row.id, selected_track: 'open' });
    if (jira) jira.onWrite(table, op, row, before);
    sides.onWrite(table, op, row, before);
    if (table === 'certificates' && op === 'INSERT' && !row.verify_code) row.verify_code = 'CERT-' + uuid().slice(0, 6).toUpperCase();
    if (table === 'submissions' && op === 'INSERT' && !row.receipt_code) row.receipt_code = 'IB-' + uuid().slice(0, 6).toUpperCase();
  }

  /* ---------------- whose request is answered: the visitor's, that of a demo person (a fixed rule) or that of an agent ("server") ---------------- */
  let who = me, sides = null;
  const as = (id, fn) => { const was = who; who = id; try { return fn(); } finally { who = was; } };

  /* ---------------- small helpers over the tables ---------------- */
  const one = (t, id) => store.get(t).find(r => r.id === id) || null;
  const log = (ch, agent, note) => { rest.insert('agent_runs', { challenge_id: ch, agent, status: 'done', note: clip(note, 300), finished_at: now() }); return true; };
  /** the bridge_candidates view: a shortlisted solver with the name, the invitation and the address */
  function cand(id) {
    const k = one('candidates', id);
    if (!k) return null;
    const e = k.expert_id && one('experts', k.expert_id), p = k.partner_id && one('partners', k.partner_id);
    const i = store.get('invitations').find(x => x.candidate_id === id) || {};
    const c = store.get('expert_contacts').find(x => x.expert_id === k.expert_id) || {};
    return { ...k, solver_id: k.expert_id || k.partner_id, solver_name: e ? e.name : p ? p.company : null,
      org: e ? [e.faculty, e.university].filter(Boolean).join(', ') : p ? p.state : null,
      invite_selected: i.selected ?? null, sent_at: i.sent_at ?? null, response: i.response ?? null, responded_at: i.responded_at ?? null, email_to: i.email_to || c.email || null };
  }
  /** The fictional solvers have codes DX… and DP…; everyone else on the lists is a real person or company. */
  const isDemo = k => { const s = k && (one('experts', k.expert_id) || one('partners', k.partner_id)); return !!s && /^D[XP]\d/.test(s.code); };
  const counterOpen = p => !!p && (p.counter_price != null || !!p.counter_terms || !!p.counter_note) && (p.counter_status || 'pending') === 'pending';
  const vsMarket = (c, v) => v == null || c.market_low == null || c.market_high == null ? null : v < c.market_low ? 'below' : v > c.market_high ? 'above' : 'within';
  const decision = (c, p) => !p ? null : p.status === 'selected' || c.selected_proposal_id === p.id ? 'selected' : p.status === 'withdrawn' ? 'withdrawn'
    : p.status === 'not_selected' || c.selected_proposal_id ? 'not_selected' : null;
  const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const late = c => !!c.bid_deadline && c.bid_deadline < today();
  const BRIEF_COLS = ['brief_summary', 'domain', 'skills', 'deliverables', 'readiness', 'success_kpi', 'data_needed', 'funding_hint'];
  const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k] ?? null]));
  function publicChallenge(c) {
    const org = one('organisations', c.org_id), b = store.get('challenge_briefs').find(x => x.challenge_id === c.id);
    return { challenge_id: c.id, ...pick(c, ['code', 'title', 'budget_band', 'deadline', 'location_state', 'confidentiality', 'status', 'market_low', 'market_high', 'market_note', 'bid_deadline']),
      owner: c.confidentiality === 'public' ? (org && org.name) || 'The company' : 'A company in ' + (c.location_state || 'Malaysia'), ...(b ? pick(b, BRIEF_COLS) : {}) };
  }
  const bidJson = p => p && { proposal_id: p.id, ...pick(p, ['approach', 'weeks', 'cost_rm', 'team', 'students', 'payment_terms', 'ip_terms', 'support_months', 'vs_market', 'bid_round',
    'submitted_at', 'status', 'counter_price', 'counter_terms', 'counter_note', 'counter_status', 'decided_at']) };
  function mine(ch) {
    const c = one('challenges', ch);
    if (!c || (c.owner_id !== who && !store.get('org_members').some(m => m.user_id === who && m.org_id === c.org_id))) stop('challenge not found', 404);
    return c;
  }
  function step(ch, from) {
    const c = mine(ch);
    if (!from.includes(c.status)) stop(`This step is not possible while the challenge is ${c.status}.`);
    return c;
  }
  /** The challenge a program belongs to, if its host also owns that challenge. */
  function hosted(id) { const g = one('programs', id), c = g && g.challenge_id && one('challenges', g.challenge_id); return c && c.owner_id === g.host_id ? c : null; }
  const set = (t, id, patch) => rest.update(t, r => r.id === id, patch);
  const isOpen = ch => store.get('programs').some(g => g.challenge_id === ch && ['open', 'closed'].includes(g.status));
  const order = (rows, k) => [...rows].sort((a, b) => a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0);

  /* ---------------- database functions ---------------- */
  const hits = (hay, q) => { const h = String(hay || '').toLowerCase();
    return String(q || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 2)
      .filter(w => w.length <= 3 ? new RegExp(`(^|[^\\p{L}\\p{N}])${w}($|[^\\p{L}\\p{N}])`, 'u').test(h) : h.includes(w)).length; };
  const rpc = {
    challenge_brief: ({ p_ch }) => { step(p_ch, ['draft', 'briefed']); set('challenges', p_ch, { status: 'briefing' }); },
    challenge_scout: ({ p_ch }) => { step(p_ch, ['briefed', 'shortlisted']); set('challenges', p_ch, { status: 'scouting' }); },
    challenge_invite({ p_ch, p_track, p_candidates }) {
      step(p_ch, ['shortlisted', 'invited', 'receiving']);
      if (!(p_candidates || []).length) stop('Tick at least one solver to invite.');
      for (const id of p_candidates) {
        const k = one('candidates', id);
        if (!k || k.challenge_id !== p_ch || k.solver_type !== (p_track === 'research' ? 'expert' : 'partner')) stop(`Every ticked solver must be on this challenge's ${p_track} shortlist.`);
        rest.insert('invitations', { candidate_id: id, selected: true }, { conflict: ['candidate_id'], merge: true });
      }
      set('challenges', p_ch, { selected_track: p_track, status: 'inviting' });
      return p_candidates.length;
    },
    challenge_compare({ p_ch }) {
      step(p_ch, ['receiving', 'selecting', 'negotiating']);
      if (!store.get('proposals').some(p => p.challenge_id === p_ch && p.status === 'submitted')) stop('No bids to compare yet.');
      set('challenges', p_ch, { status: 'comparing' });
    },
    challenge_clear_shortlist({ p_ch }) {
      rest.remove('candidates', k => k.challenge_id === p_ch && !store.get('invitations').some(i => i.candidate_id === k.id && (i.sent_at || i.selected))
        && !store.get('proposals').some(p => p.candidate_id === k.id));
      return store.get('candidates').filter(k => k.challenge_id === p_ch).length;
    },
    bridge_log: ({ p_ch, p_agent, p_note }) => log(p_ch, p_agent, p_note),
    /* the partner hunt (20261224500000_partner_hunt.sql) */
    hunt_partners({ p_ch }) {
      const c = step(p_ch, ['shortlisted', 'invited', 'receiving']), all = store.get('partner_hunts').filter(h => h.challenge_id === c.id);
      if (!store.get('challenge_briefs').some(b => b.challenge_id === c.id)) stop('Write the brief first.');
      const on = all.find(h => ['queued', 'running', 'waiting'].includes(h.status));
      if (on) return on.id;
      const last = all[all.length - 1];   // stopped half way: it goes on from its board
      if (last && last.status === 'failed' && last.board && last.board.phase !== 'done') {
        set('partner_hunts', last.id, { status: 'queued', note: null, finished_at: null });
        addJob('partner.hunt', { hunt_id: last.id, challenge_id: c.id, is_demo: true });
        return last.id;
      }
      if (all.length >= 3) stop('The agents looked three times today for this problem. Rewrite the brief, or try again tomorrow.');
      const [h] = rest.insert('partner_hunts', { challenge_id: c.id, asked_by: who, is_demo: true });
      addJob('partner.hunt', { hunt_id: h.id, challenge_id: c.id, is_demo: true });
      return h.id;
    },
    /* Event Scout (20261225100000_event_scout.sql). The trial always asks the same three questions, so that their answers can be recorded. */
    scout_events() {
      if (kind !== 'admin') stop('Only an admin can start Event Scout.');
      const all = store.get('scrape_runs'), on = all.find(r => !r.finished_at);
      if (on) return on.id;
      if (all.length >= 3) stop('Event Scout looked three times today. Try again tomorrow.');
      const [r] = rest.insert('scrape_runs', {});
      addJob('events.scout', { run_id: r.id, queries: SCOUT_QUERIES });
      return r.id;
    },
    hunt_review({ p_find, p_action }) {
      const f = one('hunt_finds', p_find);
      if (!f) stop('not found', 404);
      if (p_action === 'added') {
        if (kind !== 'admin') stop('Only an admin can add a company to the directory.');
        if (f.verdict === 'rejected') stop('The crew rejected this company.');
        const claims = (...of) => (f.facts || []).filter(x => of.includes(x.kind)).map(x => x.claim).join(' ') || null;
        const p = store.get('partners').find(x => x.company.toLowerCase() === f.company.toLowerCase())
          || rest.insert('partners', { company: f.company, website: f.website, state: f.state, services: [f.what, claims('service', 'project')].filter(Boolean).join(' '), clients: claims('client'), source: 'public web', verified: true })[0];
        if (p.hidden && !p.claimed_by) set('partners', p.id, { hidden: false, verified: true });   // it was invited before
        for (const x of store.get('hunt_finds').filter(x => x.site === f.site && x.verdict !== 'rejected')) set('hunt_finds', x.id, { review: 'added', partner_id: p.id });
        return p.id;
      }
      if (!['aside', 'found'].includes(p_action)) stop('Unknown action.');
      set('hunt_finds', f.id, { review: p_action });
      return null;
    },
    /* 20261224700000_hunt_contact.sql: onto the shortlist with the crew's scores, then the usual road */
    hunt_invite({ p_ch, p_finds }) {
      const c = step(p_ch, ['shortlisted', 'invited', 'receiving']), ids = [];
      const list = store.get('hunt_finds').filter(f => (p_finds || []).includes(f.id) && f.challenge_id === c.id).sort((a, b) => (b.score || 0) - (a.score || 0) || a.company.localeCompare(b.company));
      for (const f of list) {
        if (f.verdict === 'rejected') stop(`The crew rejected ${f.company}.`);
        if (f.review === 'aside') stop(`You put ${f.company} aside. Take it back first.`);
        const p = one('partners', f.partner_id) || store.get('partners').find(x => x.company.toLowerCase() === f.company.toLowerCase()) || rest.insert('partners', { company: f.company, website: f.website, state: f.state, services: f.what, source: 'public web', hidden: true })[0];
        const n = store.get('candidates').filter(k => k.challenge_id === c.id && k.solver_type === 'partner').length + 1, fit = f.fit || {};
        const k = store.get('candidates').find(x => x.challenge_id === c.id && x.partner_id === p.id) || rest.insert('candidates', { code: `${c.code || c.id.slice(0, 8)}-W${n}`, challenge_id: c.id, solver_type: 'partner', partner_id: p.id, rank: n, score: f.score,
          fit_topic: fit.topic, fit_industry: fit.industry, fit_recent: fit.recent, fit_impact: fit.impact, fit_capacity: fit.capacity, evidence: f.evidence, risks: f.risks, is_demo: true })[0];
        set('hunt_finds', f.id, { candidate_id: k.id, partner_id: p.id });
        if (!store.get('invitations').some(i => i.candidate_id === k.id && i.sent_at)) ids.push(k.id);
      }
      if (!ids.length) stop('Tick at least one company that is not invited yet.');
      return rpc.challenge_invite({ p_ch: c.id, p_track: 'partner', p_candidates: ids });
    },
    hunt_recall: () => [],   // the crew's memory is on the server
    async mcp_search_experts({ p_query, p_limit = 10 }) {
      const local = store.get('experts').filter(e => !e.hidden).map(e => {
        const pubs = store.get('publications').filter(p => p.expert_id === e.id);
        return { ...pick(e, ['id', 'code', 'name', 'title', 'university', 'faculty', 'department', 'fields', 'h_index', 'citations', 'open_to_industry', 'profile_url']), similarity: null,
          keyword_hits: hits([e.name, e.title, e.faculty, e.department, e.university, (e.fields || []).join(' '), pubs.map(p => p.title).join(' ')].join(' '), p_query), method: 'keyword' };
      });
      // the live search ranks the same experts by meaning; without it the keywords decide, as on the server
      const found = await search('search_experts', { query: p_query, confidential: true, limit: 20 });
      for (const f of found || []) { const l = local.find(x => x.id === f.id); if (l && f.similarity != null) { l.similarity = f.similarity; l.method = f.method; } }
      return local.filter(e => e.similarity != null || e.keyword_hits > 0)
        .sort((a, b) => (b.similarity ?? -1) - (a.similarity ?? -1) || b.keyword_hits - a.keyword_hits || (b.citations || 0) - (a.citations || 0)).slice(0, p_limit);
    },
    mcp_search_partners({ p_query, p_limit = 10 }) {
      return store.get('partners').filter(p => !p.hidden).map(p => {
        const projects = store.get('partner_projects').filter(x => x.partner_id === p.id);
        return { ...pick(p, ['id', 'code', 'company', 'website', 'state', 'size', 'services', 'clients', 'verified']), projects,
          hits: hits([p.company, p.services, p.clients, p.state, projects.map(x => [x.title, x.industry, x.tech].join(' ')).join(' ')].join(' '), p_query) };
      }).filter(p => p.hits > 0).sort((a, b) => b.hits - a.hits || b.verified - a.verified || (a.company < b.company ? -1 : 1)).slice(0, p_limit);
    },
    request_program_design({ p_brief }) {
      const t = String(p_brief || '').trim();
      if (t.length < 10 || t.length > 500) stop('describe the program in one line (10-500 characters)');
      const [p] = rest.insert('ai_plans', { created_by: me, brief: t, status: 'generating' });
      addJob('program.design', { plan_id: p.id });
      return p.id;
    },
    /** What students may read: the brief in at most 500 characters, without the company's name. The company edits it first. */
    open_text({ p_ch }) {
      const c = mine(p_ch), b = store.get('challenge_briefs').find(x => x.challenge_id === c.id) || {}, org = one('organisations', c.org_id);
      const end = t => String(t || '').trim().replace(/[. ]+$/, '');
      let v = `${end(c.title)}. ${b.brief_summary || ''}${end(b.success_kpi) ? ` Goal: ${end(b.success_kpi)}.` : ''}`.replace(/\s+/g, ' ').trim();
      if (org) for (const n of [org.name, org.name.replace(/\s*(\(.*|sdn\.?\s*bhd.*|berhad.*|bhd.*)$/i, '').trim()]) if (n.length > 2) v = v.split(n).join('the company');
      return v.length <= 500 ? v : v.slice(0, 500).replace(/[^.!?]*$/, '').trim();
    },
    open_to_students({ p_ch, p_text }) {
      const c = step(p_ch, ['briefed', 'shortlisted', 'invited', 'receiving']), text = String(p_text || '').replace(/\s+/g, ' ').trim();
      if (store.get('proposals').some(p => p.challenge_id === c.id && p.status === 'submitted')) stop('A bid is in for this problem. Decide on it first.');
      if (isOpen(c.id)) stop('This problem is already open to students.');
      if (text.length < 40 || text.length > 500) stop('Tell students about the problem in 40 to 500 characters.');
      const busy = store.get('ai_plans').find(p => p.challenge_id === c.id && p.status === 'generating');
      if (busy) return busy.id;
      const [p] = rest.insert('ai_plans', { created_by: me, brief: text, status: 'generating', challenge_id: c.id });
      addJob('program.design', { plan_id: p.id, challenge_id: c.id });
      return p.id;
    },
    open_hackathon({ p_plan, p_register, p_submit, p_prize = null, p_name = null, p_description = null, p_show_company = false }) {
      const v = one('ai_plans', p_plan);
      if (!v || !v.challenge_id) stop('plan not found', 404);
      const c = step(v.challenge_id, ['briefed', 'shortlisted', 'invited', 'receiving']), org = one('organisations', c.org_id), name = clip(p_name, 120), text = clip(p_description, 4000);
      if (isOpen(c.id)) stop('This problem is already open to students.');
      if (!p_register || !p_submit) stop('Add the day sign-ups close and the day entries close.');
      if (p_register < today()) stop('The day sign-ups close is in the past.');
      if (p_submit < p_register) stop('Entries must close after sign-ups close.');
      if (/\[[^\]]+\]/.test(name + ' ' + text)) stop('Replace the words in square brackets first.');
      const id = rpc.create_program_from_plan({ p_plan });
      set('programs', id, { ...(name ? { name } : {}), ...(text ? { description: text } : {}), deadline_registration: p_register, deadline_submission: p_submit, prize_pool_rm: p_prize,
        host_org: p_show_company && org ? org.name : 'A company in ' + (c.location_state || 'Malaysia'), challenge_id: c.id, status: 'open' });
      if (c.title === HARD.title) addJob('trial.demo_entries', { program_id: id });
      return id;
    },
    create_program_from_plan({ p_plan }) {
      const v = one('ai_plans', p_plan);
      if (!v) stop('plan not found', 404);
      if (v.status !== 'ready') stop('plan is not ready');
      if (v.program_id) return v.program_id;
      const p = v.draft.plan, min = Math.max(1, p.min_team_size || 1);
      const [g] = rest.insert('programs', { name: p.program_name || 'New program', host_id: me, theme: p.theme, description: p.description, tracks: p.tracks || [], skills: p.skills || [],
        format: ['online', 'physical', 'hybrid'].includes(p.format) ? p.format : null, status: 'draft', min_team_size: min, max_team_size: Math.max(min, p.max_team_size || 5), challenge_id: v.challenge_id || null });
      (v.draft.milestones || []).forEach((m, i) => rest.insert('modules', { program_id: g.id, title: m.title || 'Milestone', description: m.description, order_num: i, category: 'milestone' }));
      set('ai_plans', v.id, { program_id: g.id });
      return g.id;
    },
    request_jury({ p_submission }) {
      const s = one('submissions', p_submission);
      if (!s) stop('submission not found', 404);
      const open = store.get('jobs').find(j => j.kind === 'jury.panel' && ['queued', 'running'].includes(j.status) && j.payload.submission_id === s.id);
      return open ? open.id : addJob('jury.panel', { submission_id: s.id, is_demo: s.is_demo });
    },
    // the funding step (20261224600000_funding.sql)
    save_funding_facts({ p_ch, p_facts }) {
      const c = mine(p_ch), facts = agents.fundingFacts(p_facts);
      if (!facts) stop('Please answer all the questions about your company.');
      rest.insert('funding_facts', { challenge_id: c.id, facts, saved_by: me, updated_at: now() }, { conflict: ['challenge_id'], merge: true });
      return facts;
    },
    request_funding_draft({ p_ch, p_scheme, p_proposal }) {
      const c = step(p_ch, ['receiving', 'comparing', 'selecting', 'negotiating', 'engaged']), p = one('proposals', p_proposal), all = store.get('funding_drafts').filter(d => d.challenge_id === c.id);
      if (!agents.FUNDING_DRAFTS.includes(p_scheme)) stop('There is no draft for this scheme.');
      if (!store.get('funding_facts').some(f => f.challenge_id === c.id)) stop('Answer the questions about your company first.');
      if (!p || p.challenge_id !== c.id || !['submitted', 'selected'].includes(p.status)) stop('Pick a bid of this challenge.');
      if (c.selected_proposal_id && c.selected_proposal_id !== p.id) stop('You already selected another solver.');
      const busy = all.find(d => d.status === 'writing');
      if (busy) return busy.id;
      if (all.length >= 6) stop('Six drafts were written today for this problem. Try again tomorrow.');
      const [d] = rest.insert('funding_drafts', { challenge_id: c.id, proposal_id: p.id, scheme: p_scheme, status: 'writing', asked_by: me });
      addJob('funding.draft', { draft_id: d.id, challenge_id: c.id });
      return d.id;
    },
    register_solo({ p_program }) {
      const g = one('programs', p_program);
      if (!g) stop('This program does not exist.', 404);
      if (g.status !== 'open' || g.review_status !== 'approved') stop(`"${g.name}" is not taking sign-ups.`);
      if (g.deadline_registration && g.deadline_registration < today()) stop(`Sign-ups for "${g.name}" closed on ${g.deadline_registration}.`);
      const members = store.get('team_members');
      if (members.some(m => m.program_id === g.id && m.user_id === me)) stop(`You are already in a team for "${g.name}".`);
      if (g.exclusive) {
        const span = p => [p.starts_on || p.deadline_registration || '0000', p.ends_on || p.deadline_submission || '9999'], a = span(g);
        const clash = members.filter(m => m.user_id === me).map(m => one('programs', m.program_id))
          .find(o => o && o.id !== g.id && o.exclusive && ['draft', 'open'].includes(o.status) && span(o)[0] <= a[1] && a[0] <= span(o)[1]);
        if (clash) stop(`Already in "${clash.name}", which does not allow joining another exclusive program at the same time`);
      }
      const who = store.get('profiles').find(p => p.id === me);
      const [t] = rest.insert('teams', { program_id: g.id, team_name: ((who && who.full_name) || 'Solo') + ' (solo)', status: 'registered', leader_id: me, registered_at: now() });
      rest.insert('team_members', { team_id: t.id, program_id: g.id, user_id: me, role: 'leader' });
      return t.id;
    },
  };

  const rest = createRest({ schema, store, rpc, hooks: { onWrite } });

  /* ---------------- the Bid Room (the `bridge` function) ---------------- */
  const bridge = {
    clientBids({ ch }) {
      const c = mine(ch), org = one('organisations', c.org_id);
      const bids = order(store.get('proposals').filter(p => p.challenge_id === ch), 'submitted_at').map(p => { const k = cand(p.candidate_id);
        return { ...bidJson(p), cand_id: k.id, solver_name: k.solver_name, solver_type: k.solver_type, org: k.org, match: k.score, ...pick(p, ['ai_score', 'ai_strengths', 'ai_gaps', 'ai_questions']),
          counterOpen: counterOpen(p), decision: decision(c, p) }; });
      const g = store.get('engagements').find(x => x.challenge_id === ch);
      return { ok: true, challenge: { ...publicChallenge(c), owner_org: org && org.name, compare_summary: c.compare_summary, selected_proposal: c.selected_proposal_id }, bids,
        qna: order(store.get('qna').filter(q => q.challenge_id === ch), 'asked_at').map(q => ({ qna_id: q.id, solver_name: (cand(q.candidate_id) || {}).solver_name, ...pick(q, ['question', 'answer', 'asked_at', 'answered_at']) })),
        engagement: g ? { engagement_id: g.id, ...pick(g, ['proposal_id', 'solver_name', 'start_date', 'end_date', 'milestones', 'status', 'agreement_type']) } : null };
    },
    clientCounter({ ch, proposal_id, counter_price, counter_terms, counter_note }) {
      const c = mine(ch), p = openBid(c, proposal_id), price = Number(String(counter_price ?? '').replace(/[^0-9.]/g, '')) || 0;
      const terms = clip(counter_terms, 200) || null, note = clip(counter_note, 300) || null;
      if (price <= 0 && !terms && !note) stop('Add a price, terms or a note.');
      set('proposals', p.id, { counter_price: price || null, counter_terms: terms, counter_note: note, counter_status: 'pending' });
      if (['receiving', 'comparing', 'selecting'].includes(c.status)) set('challenges', ch, { status: 'negotiating' });
      log(ch, 'Counter-offer', cand(p.candidate_id).solver_name);
      if (who === me) addJob('trial.answer_counter', { proposal_id: p.id, challenge_id: ch });
      return { ok: true };
    },
    clientAccept({ ch, proposal_id }) {
      const c = mine(ch), p = openBid(c, proposal_id), k = cand(p.candidate_id);
      set('proposals', p.id, { status: 'selected', decided_at: now() });
      rest.update('proposals', x => x.challenge_id === ch && x.id !== p.id && x.status === 'submitted', { status: 'not_selected', decided_at: now() });
      set('challenges', ch, { selected_proposal_id: p.id, status: 'engaged' });
      const [g] = rest.insert('engagements', { challenge_id: ch, proposal_id: p.id, solver_type: k.solver_type, solver_name: k.solver_name, lead_email: k.email_to,
        agreement_type: k.solver_type === 'partner' ? 'Service agreement' : 'Contract research', agreement_status: 'draft', status: 'active' }, { conflict: ['proposal_id'], merge: true });
      addJob('project.start', { challenge_id: ch, proposal_id: p.id, engagement_id: g.id });
      log(ch, 'Selected', k.solver_name);
      return { ok: true, engagement_id: g.id, emails: [] };
    },
    clientAnswer({ ch, qna_id, answer }) {
      mine(ch);
      const a = clip(answer, 1000);
      if (!a) stop('Please type an answer.');
      if (!rest.update('qna', q => q.id === qna_id && q.challenge_id === ch, { answer: a, answered_by: who, answered_at: now() }).length) stop('Question not found on this challenge.', 404);
      return { ok: true };
    },
    live({ ch }) {
      const c = one('challenges', ch);
      if (!c) stop('Challenge not found.', 404);
      const b = store.get('challenge_briefs').find(x => x.challenge_id === ch), bids = store.get('proposals').filter(p => p.challenge_id === ch);
      const sel = bids.find(p => p.id === c.selected_proposal_id), g = sel && store.get('engagements').find(x => x.proposal_id === sel.id);
      return { ok: true,
        challenge: { challenge_id: c.id, ...pick(c, ['code', 'title', 'status', 'market_low', 'market_high', 'market_note', 'bid_deadline', 'updated_at']), owner: publicChallenge(c).owner,
          ...(b ? pick(b, ['domain', 'keywords', 'brief_summary', 'success_kpi', 'track_research', 'track_partner', 'track_open', 'recommended_track']) : {}) },
        runs: order(store.get('agent_runs').filter(r => r.challenge_id === ch), 'started_at').slice(-40).map(r => ({ run_id: r.id, agent: r.agent, status: r.status, started_at: r.started_at, note: clip(r.note, 160) })),
        cands: store.get('candidates').filter(k => k.challenge_id === ch).sort((x, y) => x.solver_type < y.solver_type ? -1 : x.solver_type > y.solver_type ? 1 : x.rank - y.rank).map(k => { const v = cand(k.id);
          return { cand_id: k.id, ...pick(v, ['solver_type', 'solver_name', 'org', 'rank', 'score', 'evidence', 'response']), invited: !!v.sent_at, bid: bids.some(p => p.candidate_id === k.id && p.status !== 'withdrawn') }; }),
        bids: { count: bids.filter(p => p.status !== 'withdrawn').length, countered: bids.filter(counterOpen).length },
        selected: sel ? { cand_id: sel.candidate_id, solver_name: cand(sel.candidate_id).solver_name, milestones: g ? { milestones: g.milestones, start: g.start_date, end: g.end_date, status: g.status } : null } : null };
    },
    // the solver's side, opened from the invitation that the Messenger wrote
    bid({ inv }) {
      const k = solver(inv), c = one('challenges', k.challenge_id), p = store.get('proposals').find(x => x.candidate_id === k.id);
      const b = store.get('challenge_briefs').find(x => x.challenge_id === c.id) || {}, g = p && store.get('engagements').find(x => x.proposal_id === p.id);
      return { ok: true, state: 'invited', challenge: publicChallenge(c), deadlinePassed: late(c),
        cand: { cand_id: k.id, ...pick(k, ['solver_type', 'solver_id', 'solver_name', 'org', 'rank', 'score', 'fit_topic', 'fit_industry', 'fit_recent', 'fit_impact', 'fit_capacity', 'evidence', 'response', 'responded_at']) },
        proposal: bidJson(p) || null, counterOpen: counterOpen(p), decision: decision(c, p), milestones: g ? { milestones: g.milestones, start: g.start_date, end: g.end_date, status: g.status } : null,
        optedOut: store.get('optouts').some(o => o.email === k.email_to && (o.scope === 'all' || o.topic === b.domain)),
        qna: order(store.get('qna').filter(q => q.candidate_id === k.id), 'asked_at').map(q => ({ qna_id: q.id, ...pick(q, ['question', 'answer', 'asked_at', 'answered_at']) })) };
    },
    respond({ inv, answer, response, reason }) {
      const k = solver(inv), r = /^(declined|decline|no)$/i.test(answer ?? response ?? '') ? 'declined' : 'interested';
      rest.insert('invitations', { candidate_id: k.id, response: r, responded_at: now(), ...(r === 'declined' ? { decline_reason: clip(reason, 300) || null } : {}) }, { conflict: ['candidate_id'], merge: true });
      if (r === 'declined') { sides.endTalk(k.id); log(k.challenge_id, 'Solver declined', k.solver_name + (reason ? ' · ' + clip(reason, 140) : '')); }
      return { ok: true, response: r };
    },
    submitBid({ inv, ...bid }) { return submit(solver(inv), bid); },
    respondCounter({ inv, answer, ...bid }) {
      const k = solver(inv), a = String(answer || '').toLowerCase();
      if (a === 'revise') return submit(k, bid);
      const c = one('challenges', k.challenge_id), p = store.get('proposals').find(x => x.candidate_id === k.id);
      if (!counterOpen(p)) stop('There is no open counter-offer.');
      if (decision(c, p)) stop('The company has already decided.');
      if (a === 'accept') { const cost = p.counter_price ?? p.cost_rm;
        set('proposals', p.id, { counter_status: 'accepted', submitted_at: now(), cost_rm: cost, vs_market: vsMarket(c, cost) }); log(c.id, 'Counter accepted', k.solver_name);
      } else if (a === 'withdraw') { set('proposals', p.id, { counter_status: 'withdrawn', status: 'withdrawn', decided_at: now() }); log(c.id, 'Bid withdrawn', k.solver_name);
      } else stop('Unknown answer: use accept, revise or withdraw.');
      return { ok: true };
    },
    askQuestion({ inv, question }) {
      const k = solver(inv), q = clip(question, 500);
      if (!q) stop('Please type a question.');
      const [r] = rest.insert('qna', { challenge_id: k.challenge_id, candidate_id: k.id, proposal_id: (store.get('proposals').find(p => p.candidate_id === k.id) || {}).id || null, question: q });
      return { ok: true, qna_id: r.id };
    },
    optout({ inv, scope, reason }) {
      const k = solver(inv), domain = (store.get('challenge_briefs').find(b => b.challenge_id === k.challenge_id) || {}).domain, one = /^topic$/i.test(scope || '') && domain;
      if (!k.email_to) stop('There is no email on this invitation to opt out.');
      const [o] = rest.insert('optouts', { email: k.email_to, scope: one ? 'topic' : 'all', topic: one ? domain : null, reason: clip(reason, 300) || null });
      log(k.challenge_id, 'S3 Guardian', `Opt-out (${o.scope}) · ${k.solver_name}`);
      return { ok: true, optout_id: o.id, scope: o.scope, topic: o.topic };
    },
    undoOptout({ inv, optout_id }) {
      const k = solver(inv);
      if (!rest.remove('optouts', o => o.id === optout_id && o.email === k.email_to).length) stop('Nothing to undo.');
      return { ok: true };
    },
  };
  function solver(inv) {
    const k = cand(inv);
    if (k && !isDemo(k) && k.sent_at) stop('A company opens its Bid Room here from the letter. In the trial nobody answers in the name of a real company.', 404);
    if (!k || !isDemo(k)) stop('This link is not valid. Please use the link in your invitation email.', 404);
    return k;
  }
  function openBid(c, id) {
    const p = one('proposals', id);
    if (!p || p.challenge_id !== c.id) stop('Bid not found on this challenge.', 404);
    const d = decision(c, p);
    if (d) stop(d === 'withdrawn' ? 'This bid was withdrawn.' : 'This Bid Room is already decided.');
    return p;
  }
  function submit(k, b) {
    const c = one('challenges', k.challenge_id), prev = store.get('proposals').find(p => p.candidate_id === k.id), d = decision(c, prev);
    if (c.selected_proposal_id || d === 'selected' || d === 'not_selected') stop('The company has already decided.');
    if (!['invited', 'receiving', 'comparing', 'selecting', 'negotiating'].includes(c.status)) stop('This Bid Room is not taking bids.');
    if (late(c)) stop('The bid deadline has passed.');
    const n = v => Number(String(v ?? '').replace(/[^0-9.]/g, '')) || 0;
    const f = { approach: clip(b.approach, 600), weeks: Math.round(n(b.weeks)), cost_rm: n(b.cost_rm), team: clip(b.team, 300), ip_terms: clip(b.ip_terms, 200), support_months: Math.round(n(b.support_months)),
      students: Array.isArray(b.students) ? b.students.filter(s => s && clip(s.name, 80)).map(s => `${clip(s.name, 80)} (${clip(s.role, 40) || 'FYP'})`).join('; ') || null : clip(b.students, 300) || null,
      payment_terms: /milestone/i.test(b.payment_terms || '') ? 'by_milestone' : 'one_payment' };
    if (!f.approach || f.weeks <= 0 || f.cost_rm <= 0 || !f.team || !f.ip_terms) stop('Please fill in approach, weeks, price, team and IP terms.');
    f.vs_market = vsMarket(c, f.cost_rm);
    let id, round = 1;
    if (prev) {
      round = d === 'withdrawn' ? 1 : prev.bid_round + 1; id = prev.id;
      set('proposals', id, { ...f, bid_round: round, status: 'submitted', submitted_at: now(), decided_at: null, ...(counterOpen(prev) ? { counter_status: 'revised' } : {}) });
      log(c.id, 'Bid revised', `${k.solver_name} · round ${round}`);
    } else {
      id = rest.insert('proposals', { challenge_id: c.id, candidate_id: k.id, ...f, bid_round: 1, status: 'submitted' })[0].id;
      log(c.id, 'Proposal received', k.solver_name);
    }
    rest.insert('invitations', { candidate_id: k.id, response: 'interested', responded_at: now() }, { conflict: ['candidate_id'], merge: true });
    if (c.status === 'invited') set('challenges', c.id, { status: 'receiving' });
    return { ok: true, proposal_id: id, bid_round: round, vs_market: f.vs_market };
  }

  /* ---------------- the outside: the public model router and the expert search ---------------- */
  const LOG = 'ib-trial-log-' + kind;
  const activity = [];   // what this tab saw; history() is what every tab of this trial saw
  function say(agent, text, extra = {}) {
    const a = { at: now(), agent, text, ...extra };
    activity.push(a);
    kv.set(LOG, JSON.stringify([...mineLog(), a].slice(-60)));
    onActivity(a);
  }
  const mineLog = () => { try { return JSON.parse(kv.get(LOG) || '[]'); } catch (e) { return []; } };
  const history = () => [...((recorded.log && recorded.log[kind === 'expert' || kind === 'partner' ? 'solver' : kind]) || []), ...mineLog()];
  let active = 0; const line = [];
  async function gate(fn) {   // at most three model calls at a time, as on the server
    if (active >= 3) await new Promise(r => line.push(r));
    active++;
    try { return await fn(); } finally { active--; const n = line.shift(); if (n) n(); }
  }
  async function tool(server, name, args, ms) {
    const r = await net.fetch(`${net.url}/functions/v1/${server}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', apikey: net.key },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), signal: AbortSignal.timeout(ms) });
    const j = await r.json(), res = j.result || {};
    return res.isError ? { error: String((res.content && res.content[0] && res.content[0].text) || 'no answer') } : { out: res.structuredContent ? res.structuredContent.result : null };
  }
  async function search(name, args) {
    const key = keyOf(name, args), hit = recorded.search && recorded.search[key];
    if (hit) { if (onReplay) onReplay('search', key); return hit; }
    try {
      const out = (await tool('ib-match', name, args, 20000)).out || null;
      if (onLive) onLive('search', key, out || []);   // no answer is replayed as no answer: the keywords decide
      return out;
    } catch (e) { return null; }
  }
  /** The web for the partner hunt: the same search and the same page reader as on the server, through the public ib-research tools. */
  const web = {
    async search({ query, limit }) {
      const key = keyOf('search_companies_web', query), hit = recorded.search && recorded.search[key];
      if (hit) { if (onReplay) onReplay('search', key); await sleep(1500 * pace); return structuredClone(hit); }
      const { out, error } = await tool('ib-research', 'search_companies_web', { query, limit }, 150000);
      if (error || !out) throw new agents.WebError(error || 'Web search is busy. Try again later.');
      const r = { provider: out.provider, model: out.model, companies: out.companies.map(c => ({ name: c.name, website: c.website, state: c.state, what: c.what_they_do })), results: out.results };
      if (onLive) onLive('search', key, structuredClone(r));
      return r;
    },
    async read({ url, ticket }) {
      const key = keyOf('read_company_page', url), hit = recorded.search && recorded.search[key];
      if (hit) { if (onReplay) onReplay('search', key); await sleep(500 * pace); if (hit.error) throw new agents.WebError(hit.error); return structuredClone(hit); }
      const { out, error } = await tool('ib-research', 'read_company_page', { url, ticket }, 30000);
      if (onLive) onLive('search', key, error ? { error } : out);
      if (error || !out) throw new agents.WebError(error || 'The page could not be opened.');
      return out;
    },
  };
  function llmFor(worker) {
    return async req => {
      const agent = req.as || worker;   // a crew names the member that asks
      const key = keyOf(req.system, req.prompt, (req.models || [])[0] || null), hit = recorded.llm && recorded.llm[key];
      if (hit) {
        if (onReplay) onReplay('llm', key);
        await sleep(Math.min(hit.ms || 1500, 2500) * pace);
        if (hit.fail) throw new Error(hit.fail);   // a call that failed in the recorded story too: the agent went on with its second question
        say(agent, `recorded answer from ${hit.model}`, { how: 'recorded', model: hit.model, recorded_at: hit.at });
        return { text: '', json: structuredClone(hit.json), provider: hit.provider, model: hit.model, fallback: false, cached: true, attempts: [] };
      }
      return gate(async () => {
        let model = null;
        const t0 = Date.now();
        // the server's own llm(): schema check, one repair round. Its provider is the public router, which picks the model.
        const llm = agents.createLlm({ store: new agents.MemoryStore(), env: n => n === 'GROQ_API_KEY' ? 'public-router' : undefined, timeoutMs: 60000,
          fetch: async (u, init) => {
            for (let i = 0; ; i++) {
              const r = await net.fetch(`${net.url}/functions/v1/agent-llm/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: net.key }, body: init.body, signal: init.signal });
              model = r.headers.get('x-ib-model') || model;
              if (r.ok || i >= 2 || ![429, 503].includes(r.status)) return r;
              await sleep(8000 * (i + 1));
            }
          } });
        let r;
        try { r = await llm({ ...req, jobClass: 'ib:confidential', confidential: true, models: [{ provider: 'groq', model: 'openai/gpt-oss-120b' }] }); }
        catch (e) { if (onLive) onLive('llm', key, { fail: String(e.message || e).slice(0, 200) }); throw e; }
        if (model) { const i = model.indexOf('/'); r.provider = model.slice(0, i); r.model = model.slice(i + 1); }
        const ms = Date.now() - t0;
        say(agent, `live answer from ${r.model} in ${(ms / 1000).toFixed(1)} s`, { how: 'live', model: r.model });
        if (onLive) onLive('llm', key, { json: r.json, provider: r.provider, model: r.model, ms, at: now().slice(0, 10), agent });
        return r;
      });
    };
  }

  /* ---------------- the company's Jira ---------------- */
  jira = kind === 'company' ? createJira({ rest, store, one, set, cand, me, agents, addJob, say, now, sleep, pace, site, isDemo, hosted }) : null;
  if (jira) Object.assign(rpc, jira.rpc);
  sides = createSides({ kind, me, rest, store, one, set, cand, stop, now, clip, sleep, pace, say, addJob, bridge, actor: () => who, as, agents, late, decision, counterOpen, vsMarket, publicChallenge, bidJson, site });
  Object.assign(rpc, sides.rpc);

  /* ---------------- the worker: runs the agents ---------------- */
  const AGENTS = { ...agents.BRIDGE_AGENTS, ...agents.JIRA_AGENTS, 'jury.panel': agents.juryPanel, 'program.design': agents.programDesigner,
    ...agents.NEGOTIATION_AGENTS, 'partner.hunt': agents.partnerHunt, 'hall.teams': agents.teamBuilder, 'poster.design': agents.posterDesigner, 'funding.draft': agents.fundingWriter, 'events.scout': agents.eventScout };
  agents.bridgeEnv.linkSecret = () => 'trial';
  const db = {
    async select(t, q) { return rest.handle('GET', `${t}?${q}`, {}, null).body; },
    async insert(t, rows, o = {}) { const r = rest.insert(t, rows, { conflict: o.upsertOn ? o.upsertOn.split(',') : null, merge: !!o.upsertOn }); return o.returning ? structuredClone(r) : []; },
    async update(t, f, patch) { rest.handle('PATCH', `${t}?${f}`, {}, patch); },
    async rpc(fn, args = {}) { return (await as('server', () => rest.handle('POST', `rpc/${fn}`, {}, args))).body; },
  };
  const BACK = { 'challenge.brief': 'draft', 'challenge.scout': 'briefed', 'challenge.invite': 'shortlisted', 'challenge.compare': 'receiving' };
  const BUSY = 'The free AI models are busy right now. Try again in a minute. The sample problems work meanwhile: their answers are recorded.';
  async function work(job) {
    const p = job.payload || {};
    if (job.kind === 'trial.answer_counter') return answerCounter(p);
    if (job.kind === 'trial.demo_entries') return demoEntries(p);
    if (sides.jobs[job.kind]) return sides.jobs[job.kind](p);
    const def = AGENTS[job.kind];
    if (!def) throw new Error(`no agent for ${job.kind}`);
    const [run] = rest.insert('agent_runs', { job_id: job.id, agent: def.name, status: 'running', input: p, challenge_id: p.challenge_id || null, program_id: p.program_id || null });
    const nothing = () => { throw new Error('not part of the trial'); };
    const ctx = { job: { ...job, attempts: 3 }, runId: run.id, llm: llmFor(def.name), embed: nothing, db, web, image: nothing, storage: { upload: nothing, read: nothing },
      mail: async e => { say('messenger', `wrote an invitation to ${e.toName}. In the trial it stays here: no email is sent.`, { how: 'note', mail: { to: e.toName, subject: e.subject, text: e.text } }); return { sent: true }; } };
    try {
      await def.run(p, ctx);
      set('agent_runs', run.id, { status: 'done', finished_at: now() });
      if (job.kind === 'offers.negotiate') sides.afterTalks(p.challenge_id);
    } catch (e) {
      set('agent_runs', run.id, { status: 'failed', note: clip(e.message, 300), finished_at: now() });
      if (BACK[job.kind]) rest.update('challenges', c => c.id === p.challenge_id && STEP_JOB[c.status] === job.kind, { status: BACK[job.kind] });
      if (job.kind === 'project.start') {   // the planner's own fallback milestones
        await def.run(p, { ...ctx, llm: async () => ({ json: { milestones: [] } }) }).catch(() => {});
        say(def.name, 'used its three standard milestones: the free AI models are busy right now', { how: 'busy' });
        throw e;
      }
      if (job.kind === 'hall.teams') {   // the matching is code; without a model the teams only get plain names
        await def.run(p, { ...ctx, llm: async () => ({ json: { teams: [] } }) }).catch(() => {});
        say(def.name, 'matched the people, but could not name the team: the free AI models are busy right now', { how: 'busy' });
        throw e;
      }
      const why = e.attempts ? BUSY : 'This step did not finish. Please try again.';
      if (job.kind === 'program.design') set('ai_plans', p.plan_id, { status: 'failed', error: why });
      say(def.name, why, { how: 'busy', detail: clip(e.message, 300) });
      throw e;
    }
  }
  /** The demo solvers answer a counter-offer by a fixed rule: never below their floor (seed/challenge.json, _agent_rules). */
  async function answerCounter({ proposal_id, challenge_id }) {
    await sleep(5000 * pace);
    const p = one('proposals', proposal_id), c = one('challenges', challenge_id);
    if (!counterOpen(p) || decision(c, p)) return;
    const k = cand(p.candidate_id), rule = data.rules[k.solver_type === 'expert' ? one('experts', k.expert_id).code : one('partners', k.partner_id).code] || {};
    const price = p.counter_price == null ? null : Number(p.counter_price), floor = rule.floor_price_rm || Number(p.cost_rm) * 0.9;
    if (price == null || price >= floor) {
      bridge.respondCounter({ inv: k.id, answer: 'accept' });
      say(k.solver_name, 'accepted the counter-offer', { how: 'rule' });
    } else {
      const mid = Math.max(floor, Math.round((Number(p.cost_rm) + price) / 2000) * 1000);
      submit(k, { ...p, cost_rm: mid });
      say(k.solver_name, 'cannot go that low and sent a revised bid', { how: 'rule' });
    }
  }
  /** Two demo teams enter the hackathon of the sample problem at once, so that the jury has something to read (hackathon.js). */
  async function demoEntries({ program_id }) {
    for (const e of ENTRIES) {
      await sleep(3500 * pace);
      const ids = e.members.map(n => store.get('profile_cards').find(c => c.full_name === n).id);
      const [t] = rest.insert('teams', { program_id, team_name: e.team, status: 'registered', leader_id: ids[0], registered_at: now(), is_demo: true });
      rest.insert('team_members', ids.map((user_id, i) => ({ team_id: t.id, program_id, user_id, role: i ? 'member' : 'leader' })));
      rest.insert('submissions', { team_id: t.id, program_id, submitted_by: ids[0], title: e.title, description: e.description, is_demo: true });
      say(e.team, `signed up and handed in “${e.title}”`, { how: 'rule' });
    }
  }
  let busy = false;
  async function drain() {
    rest.update('jobs', j => j.status === 'running', { status: 'queued' });   // the tab that ran them is gone
    for (;;) {
      const j = store.get('jobs').find(x => x.status === 'queued');
      if (!j) return;
      set('jobs', j.id, { status: 'running' });
      try { await work(structuredClone(j)); set('jobs', j.id, { status: 'done' }); } catch (e) { set('jobs', j.id, { status: 'failed', error: clip(e.message, 300) }); }
    }
  }
  /** One tab runs the agents; the others wait for the lock, so a job never runs twice. */
  async function wake() {
    if (busy) return;
    busy = true;
    await null;
    try { if (locks) await locks.request('ib-trial-worker', drain); else await drain(); } finally { busy = false; }
    if (store.get('jobs').some(j => j.status === 'queued')) wake();
  }

  /* ---------------- requests from the pages ---------------- */
  const session = () => {
    const user = { id: me, aud: 'authenticated', role: 'authenticated', email: person.user.email, app_metadata: { provider: 'trial' }, user_metadata: { full_name: person.user.full_name }, created_at: '2026-12-01T00:00:00Z' };
    return { access_token: 'trial', token_type: 'bearer', expires_in: 86400 * 365, expires_at: Math.floor(Date.now() / 1000) + 86400 * 365, refresh_token: 'trial', user };
  };
  /** Answers a request to our own server from the sample. Returns { status, body, headers }. */
  async function answer(method, path, headers, body) {
    try {
      if (path.startsWith('/rest/v1/')) return await rest.handle(method, path.slice(9), headers, body);
      if (path.startsWith('/auth/v1/user')) return { status: 200, body: session().user };
      if (path.startsWith('/auth/v1/')) return { status: 204, body: null };
      if (path.startsWith('/functions/v1/bridge')) {
        const { action, ...p } = body || {};
        if (!bridge[action]) stop('This part is not in the trial.');
        return { status: 200, body: await bridge[action](p) };
      }
      if (jira && path.startsWith('/functions/v1/jira-bridge')) return await jira.page(body || {});
      return { status: 404, body: { ok: false, error: 'This part is not in the trial.', message: 'This part is not in the trial.' } };
    } catch (e) {
      if (!(e instanceof RestError)) console.error('trial', e);
      return { status: e.status || 500, body: { ok: false, error: e.message, message: e.message, code: e.code || 'XX000', details: e.details || null, hint: null } };
    }
  }

  sync();
  return { answer, session, person, me, sampleEntry: SAMPLE_ENTRY, rest, bridge, jira, store, hint: sides.hint, activity, history, wake, cand, isDemo, addJob, tables: () => { sync(); return tables; }, idle: async () => { while (busy || saving || store.get('jobs').some(j => ['queued', 'running'].includes(j.status))) await sleep(20); } };
}
