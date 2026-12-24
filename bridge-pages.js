/* IndustryBridge · shared layer for the solver pages (challenge, live, profile, optout).
 * Live mode: the `bridge` Edge Function on Supabase (supabase/functions/bridge), which checks the signed link
 * (inv + k for a solver, ch + ck for the company) or the signed-in owner, plus a few direct reads that Row Level
 * Security already allows (the expert and company directory, your own claimed profile).
 * Demo mode: ?demo=1 (or a k=demo / ck=demo link) → a built-in CH001 sample kept in this browser, so the pages still open
 * with no backend. profile.html?demo=1 and live.html?demo=1 work the same way.
 * Load order on a page: supabase-js, supabase-config.js, api.js, then this file.
 */
(function () {
  const CFG = window.IB_SUPABASE || {};
  const qs = new URLSearchParams(location.search);
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} },
  };
  // demo: ?demo=1, or a demo link (k=demo / ck=demo: real keys are 32-character signatures)
  const DEMO = qs.get('demo') === '1' || qs.get('k') === 'demo' || qs.get('ck') === 'demo' || !CFG.url;
  const API = DEMO ? '' : CFG.url.replace(/\/$/, '') + '/functions/v1/bridge';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { const n = Number(v); return isNaN(n) ? 0 : n; };
  const rm = v => 'RM ' + num(v).toLocaleString('en-MY');
  const split = v => (Array.isArray(v) ? v : String(v || '').split(/\s*[;\n]\s*/)).filter(Boolean);
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- live backend ---------------- */
  const db = () => {
    if (!window.IB || !IB.api) throw new Error('Could not load IndustryBridge. Check your connection and refresh.');
    return IB.api.client();
  };
  async function me() { try { const s = window.IB && IB.api ? await IB.api.session() : null; return s || null; } catch (e) { return null; } }
  function nice(error) {
    const m = (error && error.message) || String(error || '');
    if (/fetch|network/i.test(m)) return 'Could not reach IndustryBridge. Check your connection and try again.';
    return m || 'Something went wrong.';
  }
  // A signed-in company owner may open ?ch=CH001; the API wants the challenge id.
  async function challengeId(ch) {
    if (!ch || UUID.test(ch)) return ch;
    const { data, error } = await db().from('challenges').select('id').eq('code', ch).maybeSingle();
    if (error || !data) throw new Error('Challenge ' + ch + ' not found. Open the link from your email, or sign in as the company that owns it.');
    return data.id;
  }

  async function call(name, params = {}) {
    if (!API) return Demo.run(name, params);
    if (Direct[name]) return Direct[name](params);
    const body = Object.assign({ action: name }, params);
    if (body.inv) delete body.ch;                       // solver links carry their own candidate id
    else if (body.ch) body.ch = await challengeId(body.ch);
    const headers = { 'content-type': 'application/json', apikey: CFG.key };
    const s = await me();
    if (s && s.access_token) headers.authorization = 'Bearer ' + s.access_token;   // owner without a client link
    let r;
    try { r = await fetch(API, { method: 'POST', headers, body: JSON.stringify(body) }); }
    catch (e) { throw new Error('Could not reach IndustryBridge. Check your connection and try again.'); }
    const j = await r.json().catch(() => ({ ok: false, error: 'Unexpected answer from the server.' }));
    if (!j.ok) throw new Error(j.error || 'Something went wrong.');
    return norm(j);
  }

  /* A challenge that came from Jira, opened from the signed link in a comment: "shortlist" reads the brief and the names,
     "invite" { track, candidates } sends the invitations. Gives null when the challenge did not come from Jira. */
  async function jira(action, params) {
    if (!API) return null;
    let r;
    try { r = await fetch(API.replace(/bridge$/, 'jira-bridge'), { method: 'POST', headers: { 'content-type': 'application/json', apikey: CFG.key }, body: JSON.stringify({ ...params, action, ch: await challengeId(params.ch) }) }); }
    catch (e) { throw new Error('Could not reach IndustryBridge. Check your connection and try again.'); }
    const j = await r.json().catch(() => ({ ok: false }));
    if (r.status === 404 && action === 'shortlist') return null;
    if (!j.ok) throw new Error(j.error || j.message || 'Something went wrong.');
    return j;
  }

  /* The API sends database values (expert, by_milestone, not_selected …); the pages were written for the
     words people read (Expert, By milestone, Not selected …). Translate once here. */
  const WORDS = {
    vs_market: { below: 'Below market', within: 'Within market', above: 'Above market' },
    payment_terms: { one_payment: 'One payment', by_milestone: 'By milestone' },
    confidentiality: { public: 'Public', invited: 'Invited only' },
  };
  const human = v => typeof v === 'string' && /^[a-z_]+$/.test(v) ? v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, ' ') : v;
  // 2026-12-15T07:28:44Z → 15 Dec 2026, 15:28 (this browser's time)
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function when(v) {
    const d = new Date(v), p = n => String(n).padStart(2, '0');
    return isNaN(d) ? v : `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function msText(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    if (!Array.isArray(v)) return msText(v.milestones);
    return v.map(x => typeof x === 'string' ? x : [x.week ? 'Week ' + x.week : x.when || '', x.title || x.name || x.label || x.milestone || x.text || '']
      .filter(Boolean).join(': ')).filter(Boolean).join('; ');
  }
  function norm(o, key) {
    if (Array.isArray(o)) return o.map(x => norm(x, key));
    if (!o || typeof o !== 'object') return o;
    const out = {};
    for (const [k, v] of Object.entries(o)) {
      if (WORDS[k] && typeof v === 'string') out[k] = WORDS[k][v] || v;
      else if (/^(solver_type|response|status|counter_status)$/.test(k)) out[k] = human(v);
      else if (/_at$/.test(k) && typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)) out[k] = when(v);
      else if (k === 'milestones') out[k] = v && !Array.isArray(v) && typeof v === 'object' ? Object.assign({}, v, { text: msText(v) }) : msText(v);
      else out[k] = norm(v, k);
    }
    // show the challenge code (CH001), keep the id for links
    if (out.code && out.challenge_id && UUID.test(out.challenge_id)) { out.id = out.challenge_id; out.challenge_id = out.code; }
    return out;
  }

  /* Reads and saves the API does not cover: plain table access, limited by Row Level Security. */
  const Direct = {
    // live.html: the directory the agents search, drawn as the network
    async pool() {
      const [e, p] = await Promise.all([
        db().from('experts').select('id,name,faculty,university,fields').order('h_index', { ascending: false, nullsFirst: false }).limit(240),
        db().from('partners').select('id,company,state').eq('hidden', false).limit(80),
      ]);
      if (e.error) throw new Error(nice(e.error));
      return { ok: true,
        experts: (e.data || []).map(x => ({ id: x.id, n: x.name, f: x.faculty || '', u: x.university || '', fl: (x.fields || []).slice(0, 2).join(';'), p: '' })),
        partners: (p.data || []).map(x => ({ id: x.id, n: x.company, st: x.state || '' })) };
    },
    // profile.html?e=<expert id or code> / ?p=<company id or code>
    async profile(q) {
      const exp = !!q.e, ref = q.e || q.p, s = await me(), uid = s && s.user ? s.user.id : null;
      const t = exp ? 'experts' : 'partners';
      const cols = exp
        ? 'id,code,name,title,university,faculty,department,fields,profile_url,h_index,citations,students_supervised,claimed_by,open_to_industry,hidden,source,last_crawled'
        : 'id,code,company,website,state,size,services,clients,source,verified,claimed_by,hidden,last_crawled';
      const { data: row, error } = await db().from(t).select(cols).eq(UUID.test(ref || '') ? 'id' : 'code', ref || '-').maybeSingle();
      if (error) throw new Error(nice(error));
      if (!row) throw new Error('Profile not found. It may be hidden by its owner.');
      const mine = !!uid && row.claimed_by === uid;
      const base = { ok: true, kind: exp ? 'Expert' : 'Partner', hidden: !!row.hidden, canEdit: mine, signedIn: !!uid };
      if (exp) {
        const [pa, gr] = await Promise.all([
          db().from('publications').select('title,year,venue,doi').eq('expert_id', row.id).order('year', { ascending: false }).limit(12),
          db().from('grants').select('title,year,type,amount_rm,role').eq('expert_id', row.id).order('year', { ascending: false }).limit(20),
        ]);
        return Object.assign(base, {
          profile: { expert_id: row.id, name: row.name, title: row.title, university: row.university, faculty: row.faculty,
            faculty_full: [row.department, row.faculty].filter(Boolean).join(', '), fields: (row.fields || []).join('; '),
            h_index: row.h_index, citations: row.citations, students_supervised: row.students_supervised || '',
            claimed: !!row.claimed_by, open_to_industry: !!row.open_to_industry, source: row.source, last_crawled: row.last_crawled,
            profile_url: row.profile_url },
          papers: pa.data || [], grants: gr.data || [] });
      }
      const pr = await db().from('partner_projects').select('title,year,client,industry,tech').eq('partner_id', row.id).order('year', { ascending: false }).limit(12);
      return Object.assign(base, {
        profile: { partner_id: row.id, company: row.company, website: row.website, state: row.state, size: row.size, services: row.services,
          past_projects: row.clients ? 'Clients: ' + row.clients : '', claimed: !!row.claimed_by, source: row.source, last_crawled: row.last_crawled },
        projects: pr.data || [] });
    },
    // only the person who claimed the profile (claimed_by = you); the database refuses anyone else
    async saveProfile(q) {
      const s = await me();
      if (!s) throw new Error('Sign in first.');
      const exp = !!q.e, ref = q.e || q.p;
      const patch = { hidden: !!q.hide };
      if (exp) { patch.open_to_industry = !!q.open_to_industry; patch.fields = split(q.fields).map(x => x.trim()).filter(Boolean).slice(0, 30); }
      else patch.services = String(q.services || '').slice(0, 2000);
      const { data, error } = await db().from(exp ? 'experts' : 'partners').update(patch)
        .eq(UUID.test(ref || '') ? 'id' : 'code', ref).eq('claimed_by', s.user.id).select('id');
      if (error) throw new Error(nice(error));
      if (!data || !data.length) throw new Error('Only the person who claimed this profile can change it.');
      return { ok: true };
    },
    async claim() {
      throw new Error('Claiming a profile is not open on the new system yet: an admin links it to your account.');
    },
  };

  /* ---------------- demo backend: same calls as Engine, kept in this browser ---------------- */
  const DKEY = 'ib-bridge-demo-v3';
  const SEED = () => ({
    challenges: [{ challenge_id: 'CH001', title: 'Catch cracked and misaligned chip packages on our line', owner_org: 'Melaka Semicon Assembly (demo)',
      budget_band: 'RM 50k - 150k', deadline: '2027-06-30', location_state: 'Melaka', confidentiality: 'Invited only', status: 'Invited',
      brief_summary: 'A back-end assembly line packs about 40,000 chip packages a day and misses double-mounted, misaligned and cracked units. The company wants an AI camera check that flags bad units in real time.',
      domain: 'Manufacturing Computer Vision', skills: 'Computer vision; Deep learning; Industrial cameras; Edge deployment; Data labelling',
      deliverables: 'Trained defect model; Inline camera prototype; Accuracy report', readiness: 'Prototype needed',
      success_kpi: 'Detect 95% of cracked or misaligned units; under 1% false rejects; under 200 ms per unit',
      data_needed: 'About 5,000 labelled line images and access to the end-of-line station for a 4-week pilot',
      funding_hint: 'PPRN (MOHE Public-Private Research Network): industry co-funds university R&D',
      market_low: 60000, market_high: 120000, market_note: 'Similar university AOI pilots and vendor line-integration jobs in Malaysia, 2023–2026',
      bid_deadline: '2026-12-31', selected_proposal: '', milestones: '' }],
    cands: [
      { cand_id: 'CH001-E1', challenge_id: 'CH001', solver_type: 'Expert', solver_id: '', solver_name: 'Dr. Lim Shu Fen', org: 'A university in Melaka (demo)',
        rank: 1, score: 88, fit_topic: 90, fit_industry: 95, fit_recent: 92, fit_impact: 72, fit_capacity: 86, email_to: 'dx01@demo.industrybridge.test',
        evidence: 'Made-up example: leads an industry grant on an AI system that detects double unit mounting, misalignment and package cracks, the same defects on this line.', response: 'Sent', invited: true },
      { cand_id: 'CH001-P1', challenge_id: 'CH001', solver_type: 'Partner', solver_id: 'PTN5959610', solver_name: 'Visynamics Holdings Berhad', org: 'Melaka · visynamics.com',
        rank: 1, score: 81, fit_topic: 85, fit_industry: 88, fit_recent: 70, fit_impact: 80, fit_capacity: 78, email_to: 'dp01@demo.industrybridge.test',
        evidence: 'Delivered tray-to-tray vision inspection systems that catch IC package micro-cracks, chipped edges and unit misalignment.', response: 'Sent', invited: true },
    ],
    proposals: [], qna: [], optout: [], claims: {}, runs: [
      { run_id: 'R1', agent: 'A1 Scoper + A2 Router', status: 'Done', started_at: '', note: 'Manufacturing Computer Vision' },
      { run_id: 'R2', agent: 'R1–R4 + S1 Matchmaker', status: 'Done', started_at: '', note: '8 experts shortlisted with reasons' },
      { run_id: 'R3', agent: 'P1 Vendor Scout + P2 Portfolio', status: 'Done', started_at: '', note: '5 companies (Verified list)' },
      { run_id: 'R4', agent: 'S3 Guardian + S2 Messenger', status: 'Done', started_at: '', note: '2 sent, 0 blocked' },
    ],
  });
  const BID_KEYS = ['proposal_id', 'approach', 'weeks', 'cost_rm', 'team', 'students', 'payment_terms', 'ip_terms', 'support_months', 'vs_market', 'bid_round', 'submitted_at', 'status', 'counter_price', 'counter_terms', 'counter_note', 'counter_status', 'decided_at'];
  const Demo = {
    db() { try { return JSON.parse(ls.get(DKEY)) || SEED(); } catch (e) { return SEED(); } },
    save(d) { ls.set(DKEY, JSON.stringify(d)); },
    reset() { ls.set(DKEY, null); },
    now() { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; },
    cand(d, p, need) {
      const c = d.cands.find(x => x.cand_id === p.inv && (p.k === 'demo' || p.k === x.cand_id));
      if (need && !c) throw new Error('This link is not valid. Please use the link in your invitation email.');
      return c;
    },
    prop(d, c) { return d.proposals.filter(x => x.cand_id === c.cand_id).pop() || null; },
    counterOpen(pr) { return !!pr && !!(pr.counter_price || pr.counter_terms || pr.counter_note) && /^(|pending|sent|countered|open)$/i.test(pr.counter_status || ''); },
    decision(ch, pr) {
      if (!pr) return null;
      if (/^selected/i.test(pr.status) || (ch.selected_proposal && ch.selected_proposal === pr.proposal_id)) return 'selected';
      if (/withdrawn/i.test(pr.status)) return 'withdrawn';
      if (/not selected/i.test(pr.status) || ch.selected_proposal) return 'not_selected';
      return null;
    },
    vs(ch, v) { const lo = num(ch.market_low), hi = num(ch.market_high); return !v || !lo || !hi ? '' : v < lo ? 'Below market' : v > hi ? 'Above market' : 'Within market'; },
    opted(d, c, ch) { return d.optout.some(o => o.email === c.email_to && (o.scope === 'All' || o.topic === ch.domain)); },
    pub(ch) { return Object.assign({}, ch, { owner: ch.confidentiality === 'Public' ? ch.owner_org : 'A company in ' + ch.location_state }); },
    bidData(p, ch) {
      if (!p.approach || !num(p.weeks) || !num(p.cost_rm) || !p.team || !p.ip_terms) throw new Error('Please fill in approach, weeks, price, team and IP terms.');
      return { approach: p.approach, weeks: num(p.weeks), cost_rm: num(p.cost_rm), team: p.team,
        students: [].concat(p.students || []).filter(s => s && s.name).map(s => `${s.name} (${s.role})`).join('; '),
        payment_terms: /milestone/i.test(p.payment_terms) ? 'By milestone' : 'One payment', ip_terms: p.ip_terms, support_months: Math.max(0, Math.round(num(p.support_months))),
        vs_market: this.vs(ch, num(p.cost_rm)), submitted_at: this.now(), status: 'Submitted' };
    },
    async run(a, p) {
      await new Promise(r => setTimeout(r, 250));
      const d = this.db(), c0 = d.cands.find(c => c.cand_id === p.inv), ch = d.challenges.find(x => x.challenge_id === (c0 ? c0.challenge_id : p.ch)) || d.challenges[0];
      const out = { ok: true, demo: true };
      if (a === 'bid') {
        const c = this.cand(d, p, false);
        if (!c) return Object.assign(out, ch.confidentiality === 'Public' ? { state: 'public', challenge: this.pub(ch) } : { state: 'locked', challenge: { title: ch.title, brief_summary: ch.brief_summary, confidentiality: ch.confidentiality } });
        const pr = this.prop(d, c), mine = pr ? Object.fromEntries(BID_KEYS.map(k => [k, pr[k] ?? ''])) : null;
        return Object.assign(out, { state: 'invited', challenge: this.pub(ch), deadlinePassed: false, cand: c, proposal: mine, counterOpen: this.counterOpen(pr),
          decision: this.decision(ch, pr), milestones: pr ? { text: ch.milestones } : null, optedOut: this.opted(d, c, ch), qna: d.qna.filter(q => q.asked_by === c.solver_name) });
      }
      if (a === 'respond') { const c = this.cand(d, p, true); c.response = p.answer === 'Declined' ? 'Declined' : 'Interested'; this.save(d); return Object.assign(out, { response: c.response }); }
      if (a === 'submitBid' || (a === 'respondCounter' && p.answer === 'Revise')) {
        const c = this.cand(d, p, true), old = this.prop(d, c), data = this.bidData(p, ch);
        if (old && !/withdrawn/i.test(old.status)) { Object.assign(old, data, { bid_round: num(old.bid_round || 1) + 1 }); if (this.counterOpen(old)) old.counter_status = 'Revised'; }
        else { d.proposals.push(Object.assign({ proposal_id: 'P' + Date.now(), challenge_id: c.challenge_id, cand_id: c.cand_id, solver_name: c.solver_name, solver_type: c.solver_type, bid_round: 1 }, data));
          d.runs.push({ run_id: 'R' + Date.now(), agent: 'Proposal received', status: 'Done', started_at: this.now(), note: c.solver_name }); }
        c.response = 'Interested'; if (/^(briefed|shortlisted|invited)$/i.test(ch.status)) ch.status = 'Receiving';
        this.save(d); return Object.assign(out, { vs_market: data.vs_market });
      }
      if (a === 'respondCounter') {
        const c = this.cand(d, p, true), pr = this.prop(d, c);
        if (!this.counterOpen(pr)) throw new Error('There is no open counter-offer.');
        if (p.answer === 'Accept') { pr.counter_status = 'Accepted'; if (num(pr.counter_price)) { pr.cost_rm = num(pr.counter_price); pr.vs_market = this.vs(ch, pr.cost_rm); } }
        else if (p.answer === 'Withdraw') { pr.counter_status = 'Withdrawn'; pr.status = 'Withdrawn'; pr.decided_at = this.now(); }
        this.save(d); return out;
      }
      if (a === 'askQuestion') { const c = this.cand(d, p, true); if (!p.question) throw new Error('Please type a question.'); d.qna.push({ qna_id: 'Q' + Date.now(), question: p.question, answer: '', asked_by: c.solver_name, asked_at: this.now() }); this.save(d); return out; }
      if (a === 'optout') { const c = this.cand(d, p, true), oid = 'O' + Date.now(); d.optout.push({ optout_id: oid, email: c.email_to, scope: p.scope === 'Topic' ? 'Topic' : 'All', topic: p.scope === 'Topic' ? ch.domain : '', reason: p.reason || '' }); this.save(d); return Object.assign(out, { optout_id: oid }); }
      if (a === 'undoOptout') { const c = this.cand(d, p, true); d.optout = d.optout.filter(o => !(o.optout_id === p.optout_id && o.email === c.email_to)); this.save(d); return out; }
      if (a === 'live') {
        const live = d.proposals.filter(x => !/withdrawn/i.test(x.status)), sel = d.proposals.find(x => this.decision(ch, x) === 'selected');
        return Object.assign(out, { challenge: this.pub(ch), runs: d.runs.slice(-40),
          cands: d.cands.map(c => Object.assign({}, c, { bid: live.some(x => x.cand_id === c.cand_id) })),
          bids: { count: live.length, countered: d.proposals.filter(x => this.counterOpen(x)).length },
          selected: sel ? { cand_id: sel.cand_id, solver_name: sel.solver_name, milestones: { text: ch.milestones } } : null });
      }
      if (a === 'clientBids' || a === 'clientCounter' || a === 'clientAccept' || a === 'clientAnswer') {
        if (p.ck !== 'demo') throw new Error('This client link is not valid.');
        const c = d.challenges[0];
        if (a === 'clientAnswer') { const q = d.qna.find(x => x.qna_id === p.qna_id); if (!q || !p.answer) throw new Error('Please type an answer.'); q.answer = p.answer; this.save(d); return out; }
        if (a === 'clientCounter') {
          const pr = d.proposals.find(x => x.proposal_id === p.proposal_id);
          if (!pr || this.decision(c, pr)) throw new Error('This bid is already decided.');
          Object.assign(pr, { counter_price: num(p.counter_price) || '', counter_terms: p.counter_terms || '', counter_note: p.counter_note || '', counter_status: 'Pending' });
          c.status = 'Negotiating'; this.save(d); return out;
        }
        if (a === 'clientAccept') {
          const pr = d.proposals.find(x => x.proposal_id === p.proposal_id);
          if (!pr) throw new Error('Bid not found.');
          d.proposals.forEach(x => { if (x === pr) { x.status = 'Selected'; } else if (!/withdrawn/i.test(x.status)) x.status = 'Not selected'; x.decided_at = this.now(); });
          c.selected_proposal = pr.proposal_id; c.status = 'Engaged';
          c.milestones = 'Week 1–2: collect and label 5,000 line images; Week 3–8: train and validate the defect model on site data; Week 9–12: inline camera pilot at the end-of-line station; Week ' + (pr.weeks || 14) + ': accuracy report and handover';
          this.save(d); return out;
        }
        const sel = d.proposals.find(x => this.decision(c, x) === 'selected');
        return Object.assign(out, { challenge: Object.assign({}, c), qna: d.qna.map(q => ({ ...q, solver_name: q.asked_by })), bids: d.proposals.map(x => Object.assign({}, x, {
            match: (d.cands.find(k => k.cand_id === x.cand_id) || {}).score, counterOpen: this.counterOpen(x), decision: this.decision(c, x) })),
          engagement: sel ? { solver_name: sel.solver_name, start_date: this.now().slice(0, 10), end_date: '2027-03-31', milestones: c.milestones, agreement_type: sel.solver_type === 'Partner' ? 'Service agreement' : 'Contract research' } : null });
      }
      if (a === 'pool' || a === 'profile' || a === 'claim' || a === 'saveProfile') return this.profileish(a, p, d, out);
      throw new Error('Not available in demo mode.');
    },
    async experts() { if (!this._ex) this._ex = await (await fetch('match-experts.json')).json(); return this._ex; },
    async profileish(a, p, d, out) {
      const ex = await this.experts();
      if (a === 'pool') return Object.assign(out, { experts: ex.map(e => ({ id: e.id, n: e.n, f: e.f, u: 'UTeM', fl: e.fl.split(';').slice(0, 2).join(';'), p: (e.p[0] || [])[1] || '' })), partners: [{ id: 'PTN5959610', n: 'Visynamics Holdings Berhad', st: 'Melaka' }, { id: 'PTN5963081', n: 'TT Vision Holdings Berhad', st: 'Penang' }] });
      const e = ex.find(x => x.id === p.e);
      if (!e) throw new Error(p.p ? 'Company profiles need the live connection.' : 'Profile not found.');
      const cl = d.claims[e.id] || {};
      if (a === 'claim') { const em = String(p.email || '').toLowerCase(); if (!/@(.+\.)?utem\.edu\.my$/.test(em)) throw new Error('Use your official work email ending in @utem.edu.my.'); d.claims[e.id] = Object.assign(cl, { claimed: true }); this.save(d); return Object.assign(out, { editKey: 'demo-' + e.id }); }
      if (a === 'saveProfile') { if (p.key !== 'demo-' + e.id) throw new Error('Please claim this profile first.'); Object.assign(cl, { claimed: true, open_to_industry: !!p.open_to_industry, fields: p.fields || cl.fields, hidden: !!p.hide }); d.claims[e.id] = cl; this.save(d); return out; }
      return Object.assign(out, { kind: 'Expert', hidden: !!cl.hidden,
        profile: { expert_id: e.id, name: e.n, title: e.t, university: 'UTeM', faculty: e.f, fields: cl.fields || e.fl, h_index: e.h, citations: e.c, students_supervised: e.s || '',
          claimed: !!cl.claimed, open_to_industry: !!cl.open_to_industry, domain: 'utem.edu.my', source: 'UTeM Expert Directory + OpenAlex', last_crawled: '2026-11-27',
          profile_url: 'https://ecv.utem.edu.my/expert/' },
        papers: e.p.map(x => ({ year: x[0], title: x[1] })), grants: e.g.map(x => ({ year: x[0], title: x[1], type: x[2], amount_rm: x[3], role: x[4] })) });
    },
  };

  function demoBar(extra) {
    if (API) return;
    const bar = document.createElement('div');
    bar.className = 'demo-bar';
    bar.innerHTML = '<b>Demo data</b><span class="muted">stored in this browser</span>' + (extra || '') + '<button class="ghost" data-reset>Reset</button>';
    bar.querySelector('[data-reset]').onclick = () => { Demo.reset(); location.reload(); };
    document.body.appendChild(bar);
    document.body.classList.add('has-demo');
    return bar;
  }

  // keep IB.api (api.js) when it loaded first
  window.IB = Object.assign(window.IB || {}, { API, live: !!API, call, param: k => qs.get(k), $, esc, num, rm, split, reduced, Demo, demoBar, ls, me, jira });
})();
