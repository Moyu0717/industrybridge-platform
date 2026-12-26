/* IndustryBridge · organiser and client screens on Supabase (T1.10 / #19). Loaded after the main script in index.html.
 *   Program plan: one sentence -> request_program_design; the ai_plans draft fills in live (plan, milestones, rubric,
 *     poster copy, outreach, past hackathons it is grounded on, fact warnings); create_program_from_plan makes a draft
 *     program. Nothing is published by the AI.
 *   Design & publish: that draft program with the organiser's own dates, prize and place; publishing puts it on Discover.
 *   Jury panel: the programs you host -> submissions -> request_jury; shows the five judges, the debate, the consensus
 *     and the dissent from ai_jury_reviews (first pass, advisory). Your own final call is a human score.
 *   My challenges (client): post a problem, then each Bridge Match step with its agent: brief (challenge_brief),
 *     find solvers (challenge_scout), pick a route and tick whom to invite (challenge_invite), compare the bids
 *     (challenge_compare). Counter and select happen in the Bid Room (challenge.html), which a signed-in owner opens
 *     without a link key. The Open route: when nobody fits, the problem becomes a student hackathon (open_to_students,
 *     open_hackathon), and its entries and what the AI jury said come back to the same page.
 * Team rules: no emails of other people are read here; new accounts are students and the client role comes from an
 * admin. Nothing in this file calls an AI model: the agents run on the server.
 */
(() => {
  if (typeof MEETUP !== 'undefined' && MEETUP) return;
  if (!window.IB || !IB.api) return;

  const db = () => IB.api.client();
  const S = { timer: null, plan: null, planId: null, jury: { prog: null, open: null, waiting: {} }, ch: { id: null, ticks: {} } };
  window.IB.organiser = S;
  S.reload = () => renderChallenges();   // hunt.js, after it changed the shortlist

  // ---------- helpers ----------
  const nice = e => {
    const m = (e && (e.message || e.details)) || String(e || '');
    if (/row-level security|permission denied|42501/i.test(m + ' ' + (e && e.code || ''))) return 'You do not have access to do this. Ask an admin if you need the organiser (client) role.';
    if (/only organisers/i.test(m)) return 'Only organisers can do this. Ask an admin for the client role.';
    if (/fetch|network/i.test(m)) return 'Could not reach IndustryBridge. Check your connection and try again.';
    return m;
  };
  const q = async (p, what) => { const { data, error } = await p; if (error) throw new Error((what ? what + ': ' : '') + nice(error)); return data; };
  const soft = async (p, fallback = []) => { try { return (await q(p)) ?? fallback; } catch (e) { console.warn(e.message); return fallback; } };
  const meId = () => ME && ME.id;
  const day = iso => { if (!iso) return '–'; const x = new Date(iso); return isNaN(x) ? '–' : `${x.getDate()} ${MON_S[x.getMonth()]} ${x.getFullYear()}`; };
  const when = iso => { if (!iso) return '–'; const x = new Date(iso); return isNaN(x) ? '–' : `${day(iso)}, ${x.toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}`; };
  const rm = n => n == null ? '–' : 'RM ' + Number(n).toLocaleString('en-MY');
  const empty = t => `<div class="empty">${t}</div>`;
  const words = s => String(s || '').replace(/_/g, ' ');
  const pill = (t, k) => `<span class="badge ${k || ''}">${esc(words(t))}</span>`;
  const busy = (b, on, label) => { if (!b) return; b.disabled = on; if (label) b.textContent = label; };
  const stop = () => { clearTimeout(S.timer); S.timer = null; };
  const later = (fn, ms) => { stop(); S.timer = setTimeout(fn, ms); };
  const signedOut = () => empty('Sign in to use this page.');

  // ---------- page plumbing ----------
  const css = document.createElement('style');
  css.textContent = `
.og-grid{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:16px;align-items:start}
@media (max-width:900px){.og-grid{grid-template-columns:minmax(0,1fr)}}
.og-list{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.og-row{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--bg)}
.og-row>div{min-width:0}.og-row b{display:block;font-size:13.5px}.og-row small{display:block;color:var(--muted);font-size:12px;margin-top:2px}
.og-row.on{border-color:var(--ok-line);background:var(--ok-soft)}
button.og-row{width:100%;text-align:left;cursor:pointer;font:inherit;color:inherit}
@media (max-width:640px){.og-entry{flex-wrap:wrap}.og-entry>div:first-child{flex:1 0 100%}.og-entry .og-acts{margin:0}}
.og-acts{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.og-form{display:grid;gap:12px}.og-form .two{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
.og-msg{font-size:12.5px;margin:0;color:var(--muted)}.og-msg.bad{color:var(--bad)}.og-msg.ok{color:var(--ok)}
.og-sec{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}.og-sec h3{font-size:14.5px;margin:0;display:flex;gap:8px;align-items:center}
.og-sec p{margin:0;font-size:13.5px}
.og-kv{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 14px;font-size:13px;margin:0}.og-kv dt{color:var(--muted)}.og-kv dd{margin:0}
.og-tags{display:flex;gap:6px;flex-wrap:wrap}.og-tags .badge{max-width:100%;height:auto;min-height:26px;padding-block:6px;line-height:1.3;white-space:normal;text-align:left}#og-ch,#og-jury{margin-top:16px}
.og-warn{border:1px solid var(--warn-line,#e6c66a);background:var(--warn-soft,#fff7e0);border-radius:10px;padding:10px 12px;font-size:13px}
.og-steps{display:flex;gap:4px;flex-wrap:wrap;margin:4px 0 2px}
.og-step{flex:1 1 90px;padding:7px 8px;border-radius:8px;border:1px solid var(--line);font-size:11.5px;text-align:center;color:var(--muted);background:var(--bg)}
.og-step.done{color:var(--ok);border-color:var(--ok-line);background:var(--ok-soft)}
.og-step.now{color:var(--ink,#111);border-color:var(--ink,#111);font-weight:600}
.og-bar{margin:8px 0 4px}.og-bar p{display:flex;justify-content:space-between;gap:12px;font-size:13px}.og-bar p span{color:var(--muted)}
.og-bar div{display:flex}.og-bar button{flex:1;min-width:0;position:relative;height:30px;padding:0 2px;border:0;background:none;cursor:default}.og-bar button.go{cursor:pointer}
.og-bar i{display:block;height:5px;border-radius:99px;background:var(--line);transition:transform .15s}.og-bar .done i{background:var(--moss)}.og-bar .now i{background:var(--ink)}.og-bar .go:hover i{transform:scaleY(1.8)}
.og-bar button span{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);z-index:5;padding:5px 9px;border-radius:7px;background:var(--ink);color:#fff;font:600 12px/1.2 var(--font-body);white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .12s}.og-bar button:is(:hover,:focus-visible,.tap) span{opacity:1}
.og-next{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;margin:8px 0 4px;padding:12px 14px;border-radius:12px;background:var(--ok-soft);border:1px solid var(--ok-line)}
.og-next p{flex:1 1 240px;margin:0;font-size:14px}.og-next p b{display:block;font-size:12px;color:var(--ok);margin-bottom:1px}
.og-tip{display:inline}.og-tip summary{display:inline-grid;place-items:center;width:18px;height:18px;margin-left:2px;border:1px solid var(--line);border-radius:50%;font-size:11px;font-weight:600;cursor:pointer;list-style:none;vertical-align:middle}.og-tip summary::-webkit-details-marker{display:none}.og-tip[open] summary{margin-right:6px}
.og-msg.og-err{font-size:13.5px;font-weight:600;margin-top:6px}
.og-spin{display:inline-block;width:12px;height:12px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:ogspin .8s linear infinite;vertical-align:-2px}
@keyframes ogspin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.og-spin{animation:none}}
.og-score{display:flex;gap:10px;flex-wrap:wrap;font-size:13px}.og-score b{font-size:18px}
.og-tbl{width:100%;border-collapse:collapse;font-size:12.5px}.og-tbl th,.og-tbl td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
.og-tbl th{color:var(--muted);font-weight:600}
.og-note{font-size:12px;color:var(--muted);margin:0}
@media (max-width:640px){.og-bids tr{display:flex;flex-wrap:wrap;gap:2px 14px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}.og-bids tr:first-child{display:none}.og-bids td{border:0;padding:0}.og-bids td:first-child{flex:1 0 100%;padding-bottom:6px}.og-bids td[data-k]::before{content:attr(data-k) ' ';color:var(--muted)}}
.og-plan-in{display:flex;gap:10px;flex-wrap:wrap}.og-plan-in .text-input{flex:1 1 320px}`;
  document.head.appendChild(css);

  const head = (crumb, soft1, title, sub) => `<header class="phead"><div class="phead-main"><span class="eyebrow"><span>${crumb}</span></span>
    <h1 class="page-title"><span class="soft">${soft1}</span> ${title}</h1><p class="page-sub">${sub}</p></div></header>`;

  // new views, after Manage programs
  const NEW_VIEWS = {
    jury: head('<a href="#studio-manage">Studio</a> / Jury panel', 'AI jury', 'panel', 'Five AI judges score first. You decide.') + '<div id="og-jury"></div>',
    challenges: head('Bridge Match / Company', 'My', 'challenges', 'Post a problem. AI finds who can solve it.') + '<div id="og-ch"></div>',
  };
  const anchor = $('#view-studio-manage');
  Object.entries(NEW_VIEWS).reverse().forEach(([v, html]) => {
    const s = document.createElement('section'); s.className = 'view'; s.id = 'view-' + v; s.hidden = true;
    s.innerHTML = `<div class="wrap">${html}</div>`; anchor.after(s);
    VIEWS.push(v);
  });
  Object.assign(VIEW_ROLES, { jury: ['client', 'admin'], challenges: ['client'] });
  const nav = $('.mainnav');
  const link = (v, label, roles, before) => {
    const a = document.createElement('a'); a.href = '#' + v; a.dataset.nav = v; a.dataset.role = roles; a.hidden = true; a.textContent = label;
    const ref = before && $(`a[data-nav="${before}"]`, nav); ref ? ref.before(a) : nav.appendChild(a);
  };
  link('challenges', 'My challenges', 'client', 'studio-plan');
  link('jury', 'Jury panel', 'client admin', 'sponsors');

  // Program plan: a one-sentence card above the old brief form (kept, hidden, so the rest of the page still works)
  const planView = $('#view-studio-plan .wrap');
  const planBox = document.createElement('div'); planBox.id = 'og-plan';
  const oldGrid = $('#view-studio-plan .plan-grid');
  if (planView && oldGrid) oldGrid.before(planBox);

  const RENDER = { 'studio-plan': () => renderPlanPage(), 'studio-design': () => renderDesignPage(), jury: () => renderJury(), challenges: () => renderChallenges() };
  const route0 = route;
  route = function (v) {
    stop();
    route0(v);
    const cur = document.body.dataset.view;
    const live = !!ME;
    if (oldGrid) oldGrid.hidden = live;                // signed in: the real flow replaces the old offline form
    if (planBox) planBox.hidden = !live;
    if (live && RENDER[cur]) RENDER[cur]();
  };
  IB.api.onAuth(ev => {
    if (ev === 'SIGNED_OUT') { stop(); S.plan = null; S.planId = null; S.jury = { prog: null, open: null, waiting: {}, late: null }; S.ch = { id: null, ticks: {} }; D.id = D.row = null; }
  });

  /* =====================================================================
     Program plan: one sentence -> full hackathon draft
     ===================================================================== */
  /** Brief, Plan, Design, Publish: the step this program has really reached. */
  const steps = (view, n) => document.querySelectorAll(`#view-${view} .step`).forEach(s => { const k = Number(s.dataset.step); s.classList.toggle('done', k < n); s.classList.toggle('on', k === n); k === n ? s.setAttribute('aria-current', 'step') : s.removeAttribute('aria-current'); });
  const SECTIONS = [['plan', 'Plan'], ['milestones', 'Milestones'], ['rubric', 'Rubric'], ['poster_copy', 'Poster copy'], ['outreach', 'Outreach']];
  const draftRow = p => `<div><b>${esc(p.program_name || p.brief)}</b><small>${when(p.created_at)}${p.program_id ? ' · draft program created' : ''}</small></div>${pill(p.status, p.status === 'ready' ? 'ok' : p.status === 'failed' ? 'bad' : 'warn')}`;
  async function renderPlanPage() {
    if (!ME) { planBox.innerHTML = signedOut(); return; }
    const past = await soft(db().from('ai_plans').select('id,brief,status,program_id,created_at,draft->plan->>program_name')
      .eq('created_by', meId()).order('created_at', { ascending: false }).limit(6));
    planBox.innerHTML = `<div class="card panel og-form" style="margin-bottom:16px">
        <h2 style="font-size:18px;margin:0">Describe your program in one line</h2>
        <form class="og-plan-in" id="og-plan-form">
          <input class="text-input" id="og-plan-text" maxlength="500" value="${esc(IB.planSeed || '')}" placeholder="e.g. A 6-week AI for Melaka tourism challenge for UTeM students" aria-label="Your program in one line">
          <button class="btn primary" id="og-plan-go" type="submit">Generate the program</button>
        </form>
        <div class="og-note">AI writes the plan. You add dates and prizes. <details class="og-tip"><summary aria-label="More about this">?</summary>You get a plan, milestones, a judging rubric, poster text and outreach in English and Bahasa Malaysia. Dates, prizes and sponsors stay as [placeholders].</details></div>
        <p class="og-msg" id="og-plan-msg"></p>
        ${past.length ? `<div class="og-list"><span class="og-note">Your recent drafts</span>${past.map(p => `<button type="button" class="og-row${p.id === S.planId ? ' on' : ''}" data-plan="${p.id}">${draftRow(p)}</button>`).join('')}</div>` : ''}
      </div><div id="og-plan-out"></div>`;
    $('#og-plan-form').onsubmit = async e => {
      e.preventDefault();
      const t = $('#og-plan-text').value.trim(), b = $('#og-plan-go'), m = $('#og-plan-msg');
      if (t.length < 10) { m.className = 'og-msg bad'; m.textContent = 'Write at least a short sentence (10 characters or more).'; return; }
      busy(b, true, 'Starting…'); m.className = 'og-msg'; m.textContent = '';
      try { S.planId = await q(db().rpc('request_program_design', { p_brief: t }), 'Program designer'); S.plan = null; IB.planSeed = ''; await renderPlanPage(); }
      catch (x) { busy(b, false, 'Generate the program'); m.className = 'og-msg bad'; m.textContent = x.message; }
    };
    planBox.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => { S.planId = b.dataset.plan; S.plan = null; renderPlanPage(); });
    if (S.planId) pollPlan(); else steps('studio-plan', 1);
  }
  async function pollPlan() {
    const out = $('#og-plan-out'); if (!out || !S.planId) return;
    let p;
    try { p = await q(db().from('ai_plans').select('id,brief,status,draft,sections,error,program_id,challenge_id,created_at').eq('id', S.planId).maybeSingle(), 'Draft'); }
    catch (e) { out.innerHTML = `<p class="og-msg bad">${esc(e.message)}</p>`; return; }
    if (!p) { out.innerHTML = empty('That draft was not found.'); return; }
    S.plan = p; out.innerHTML = planHtml(p); wirePlan(p);
    const row = planBox.querySelector(`[data-plan="${p.id}"]`); if (row) row.innerHTML = draftRow({ ...p, program_name: p.draft && p.draft.plan && p.draft.plan.program_name });
    steps('studio-plan', p.status === 'failed' ? 1 : p.program_id && !p.challenge_id ? 3 : 2);
    if (p.status === 'generating' && document.body.dataset.view === 'studio-plan') later(pollPlan, 2500);
  }
  function planHtml(p) {
    const d = p.draft || {}, sec = p.sections || {}, pl = d.plan;
    const state = k => sec[k] === 'ready' ? pill('ready', 'ok') : sec[k] === 'failed' ? pill('failed', 'bad') : p.status === 'generating' ? '<span class="og-spin" aria-label="writing"></span>' : pill('not written', '');
    const box = (k, title, body) => `<section class="card panel og-sec"><h3>${title} ${state(k)}</h3>${body || (sec[k] === 'failed' ? `<p class="og-msg bad">${esc((d.errors || {})[k] || 'This part failed.')}</p>` : '<p class="og-note">Writing…</p>')}</section>`;
    const top = p.status === 'generating' ? `<p class="og-msg"><span class="og-spin"></span> The agents are writing: each part appears here when it lands.</p>`
      : p.status === 'failed' ? `<p class="og-msg bad">The draft failed: ${esc(p.error || 'unknown error')}. Try again with another sentence.</p>`
      : p.program_id && !p.challenge_id ? `<div class="og-next"><p><b>Next step</b>Your draft is created</p><a class="btn primary sm" href="#studio-design">Add dates and publish</a></div>` : '';
    const warn = (d.warnings || []).length ? `<div class="og-warn"><b>Check these before you publish:</b> the AI wrote money or dates nobody gave it.<ul style="margin:6px 0 0 18px;padding:0">${d.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : '';
    const plan = pl ? `<p style="font-size:16px"><b>${esc(pl.program_name)}</b></p><p>${esc(pl.description || '')}</p>
      <dl class="og-kv"><dt>Theme</dt><dd>${esc(pl.theme || '')}</dd><dt>Objective</dt><dd>${esc(pl.objective || '')}</dd><dt>Audience</dt><dd>${esc(pl.audience || '')}</dd>
      <dt>Format</dt><dd>${esc(pl.format || '')} · ${esc(pl.duration_weeks || '?')} weeks · teams of ${esc(pl.min_team_size || '?')}–${esc(pl.max_team_size || '?')}</dd>
      <dt>Tracks</dt><dd><div class="og-tags">${(pl.tracks || []).map(t => pill(t)).join('')}</div></dd><dt>Skills</dt><dd><div class="og-tags">${(pl.skills || []).map(t => pill(t)).join('')}</div></dd></dl>` : '';
    const ms = Array.isArray(d.milestones) ? `<ol style="margin:0;padding-left:18px;font-size:13.5px">${d.milestones.map(m => `<li><b>Week ${esc(m.week)} · ${esc(m.title)}</b><br><span class="og-note">${esc(m.description)}</span></li>`).join('')}</ol>` : '';
    const rb = Array.isArray(d.rubric) ? `<table class="og-tbl"><tr><th>Criterion</th><th>Weight</th><th>What a strong entry looks like</th></tr>${d.rubric.map(c => `<tr><td>${esc(words(c.name))}</td><td>${esc(c.weight)}%</td><td>${esc(c.what_good_looks_like)}</td></tr>`).join('')}</table>` : '';
    const pc = d.poster_copy ? `<p style="font-size:20px;font-weight:700;margin:0">${esc(d.poster_copy.headline)}</p><p>${esc(d.poster_copy.tagline)}</p><p class="og-note">Call to action: ${esc(d.poster_copy.call_to_action)}</p><p class="og-note">Make the poster in <a href="#studio-design">Design &amp; publish</a>.</p>` : '';
    const lang = (o, l) => o ? `<div class="og-sec"><span class="og-note">${l}</span><p><b>${esc(o.email_subject)}</b></p><p style="white-space:pre-wrap">${esc(o.email_body)}</p><p class="og-note">Social post: ${esc(o.social_post)}</p></div>` : '';
    const ou = d.outreach ? lang(d.outreach.en, 'English') + lang(d.outreach.bm, 'Bahasa Malaysia') : '';
    const refs = (d.library_refs || []).length ? `<section class="card panel og-sec"><h3>Grounded on past Malaysian hackathons</h3><ul style="margin:0;padding-left:18px;font-size:13px">${d.library_refs.map(r => `<li>${r.source_url ? `<a href="${esc(r.source_url)}" target="_blank" rel="noopener">${esc(r.title)}</a>` : esc(r.title)}${r.organiser ? ' · ' + esc(r.organiser) : ''}${r.prize ? ' · prize ' + esc(r.prize) : ''}</li>`).join('')}</ul></section>` : '';
    const create = p.challenge_id ? '<div class="og-acts"><a class="btn primary" href="#challenges">Back to the problem in My challenges</a></div>' : p.status === 'ready' && !p.program_id ? `<div class="og-acts"><button class="btn primary" id="og-plan-create">Create the draft program</button><span class="og-note">It stays a draft with empty dates and prize until you publish it.</span></div><p class="og-msg" id="og-plan-cmsg"></p>` : '';
    return `<div class="og-sec" style="margin-bottom:12px"><span class="og-note">Your line: “${esc(p.brief || '')}”</span>${top}${warn}${create}</div>
      <div class="og-grid"><div class="og-list">${box('plan', 'Plan', plan)}${box('milestones', 'Milestones', ms)}${box('rubric', 'Judging rubric', rb)}</div>
      <div class="og-list">${box('poster_copy', 'Poster copy', pc)}${box('outreach', 'Outreach', ou)}${refs}</div></div>`;
  }
  function wirePlan(p) {
    if (p.program_id) D.id = p.program_id;             // Design & publish opens on this draft
    const b = $('#og-plan-create'); if (!b) return;
    b.onclick = async () => {
      busy(b, true, 'Creating…');
      try { await q(db().rpc('create_program_from_plan', { p_plan: p.id }), 'Create program'); toast('Draft program created'); await pollPlan(); }
      catch (e) { busy(b, false, 'Create the draft program'); const m = $('#og-plan-cmsg'); m.className = 'og-msg bad'; m.textContent = e.message; }
    };
  }

  /* =====================================================================
     Design & publish: the draft program you host, with your own dates and prize
     ===================================================================== */
  // The page itself draws the poster from `draft`. Here `draft` is filled from the program row, and saving or
  // publishing writes the row back. Without a draft program the page keeps its sample poster and cannot publish.
  const FMT = { online: 'Online', physical: 'In person', hybrid: 'Hybrid' };
  const PROG = 'id,name,theme,description,format,venue,prize_pool_rm,deadline_registration,deadline_submission';
  const D = S.design = { id: null, row: null, list: [], mods: 0, lines: null };
  const SAMPLE = { ...draft };
  const isoDay = iso => iso ? `${+iso.slice(8, 10)} ${MON_S[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '';
  const todayIso = () => { const x = new Date(); return new Date(x - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const drafts = async () => soft(db().from('programs').select(PROG).eq('host_id', meId()).eq('status', 'draft').order('created_at', { ascending: false }).limit(30));
  const deBar = document.createElement('div'); deBar.id = 'og-design'; deBar.style.marginBottom = '16px';
  const deGrid = $('#view-studio-design .design-grid'); if (deGrid) deGrid.before(deBar);

  const brief = t => { t = String(t || ''); return t.length < 220 ? t : t.slice(0, 220).replace(/\s+\S*$/, '') + '…'; };
  function fillDraft(r) {
    Object.assign(draft, { title: r.name, track: r.theme || '', prize: r.prize_pool_rm == null ? '' : rm(r.prize_pool_rm).replace('RM ', 'RM'), format: FMT[r.format] || 'Format not set',
      location: r.venue || (r.format === 'online' ? 'Online' : 'Venue not set'), closes: isoDay(r.deadline_registration), ends: isoDay(r.deadline_submission),
      tag: brief(r.description), posterText: D.tagline, scene: '', posterImg: null });
  }
  async function renderDesignPage() {
    editingDetails = false;
    D.list = await drafts();
    D.row = D.list.find(r => r.id === D.id) || D.list[0] || null;
    D.id = D.row && D.row.id;
    if (D.row) {
      const [mods, plan] = await Promise.all([soft(db().from('modules').select('id').eq('program_id', D.id)), soft(db().from('ai_plans').select('draft').eq('program_id', D.id).limit(1))]);
      D.mods = mods.length; D.tagline = (plan[0] && plan[0].draft && plan[0].draft.poster_copy && plan[0].draft.poster_copy.tagline) || null;
      fillDraft(D.row);
      deBar.innerHTML = D.list.length > 1
        ? `<div class="og-acts"><label for="og-dprog" class="og-note">Your draft program</label><select class="field-select" id="og-dprog" style="max-width:360px">${D.list.map(r => `<option value="${r.id}"${r.id === D.id ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>`
        : `<p class="og-note">Your draft program: <b>${esc(D.row.name)}</b>. Only you can see it until you publish.</p>`;
      const sel = $('#og-dprog'); if (sel) sel.onchange = () => { D.id = sel.value; renderDesignPage(); };
    } else {
      Object.assign(draft, SAMPLE);
      deBar.innerHTML = '<p class="og-note">This is a sample poster. Describe your own program in one line in <a href="#studio-plan">Program plan</a>, create the draft, and it opens here.</p>';
    }
    $('#publish-btn').hidden = $('#save-draft').hidden = !D.row;
    renderDesign();
  }
  const renderDesign0 = renderDesign;
  renderDesign = function () {
    renderDesign0();
    const r = D.row; if (!ME) return;
    if (!r) {   // the poster is a sample: nothing here is ready
      steps('studio-design', 1);
      $('#ready-badge').className = 'og-note'; $('#ready-badge').textContent = 'No draft yet';   // plain text: a badge here looks like a button
      $('#ready-list').innerHTML = '<li><a class="btn primary block" href="#studio-plan">Start with a plan</a></li>';
      return;
    }
    const ready = [['Poster ready', true], ['Registration date set', !!r.deadline_registration], ['Submission date set', !!r.deadline_submission], [`${D.mods} milestone${D.mods === 1 ? '' : 's'} planned`, D.mods > 0]];
    $('#ready-list').innerHTML = ready.map(([t, ok]) => `<li><span class="tick${ok ? '' : ' no'}">${I(ok ? 'check' : 'info')}</span>${t}</li>`).join('');
    const all = ready.every(x => x[1]);
    steps('studio-design', all ? 4 : 3);
    $('#ready-badge').className = 'badge ' + (all ? 'ok' : 'warn'); $('#ready-badge').innerHTML = all ? `${I('check-circle')}All set` : `${I('info')}Needs details`;
    const none = '<span class="muted">Not set yet</span>';
    const F = [['name', 'Title', 'text', esc(r.name)], ['deadline_registration', 'Registration closes', 'date', isoDay(r.deadline_registration)], ['deadline_submission', 'Submissions close', 'date', isoDay(r.deadline_submission)],
      ['prize_pool_rm', 'Prize in RM', 'number', r.prize_pool_rm == null ? '' : rm(r.prize_pool_rm)], null, ['format', 'Format', 'format', FMT[r.format] || ''], ['venue', 'Location', 'text', esc(r.venue || '')]];
    const input = ([k, label, type]) => type === 'format'
      ? `<select id="d-${k}" aria-label="${label}">${Object.entries(FMT).map(([v, t]) => `<option value="${v}"${v === r.format ? ' selected' : ''}>${t}</option>`).join('')}</select>`
      : `<input id="d-${k}" type="${type}" value="${esc(r[k] ?? '')}" aria-label="${label}"${type === 'date' ? ` min="${todayIso()}"` : type === 'number' ? ' min="0" step="100"' : ' maxlength="120"'}>`;
    $('#details').innerHTML = F.map(f => f ? `<dt>${f[1]}</dt><dd>${editingDetails ? input(f) : f[3] || none}</dd>` : '<div class="gap"></div>').join('');
  };
  // what is typed in the details panel, checked
  function readDetails() {
    const v = k => $('#d-' + k).value.trim(), n = v('prize_pool_rm');
    const p = { name: v('name'), deadline_registration: v('deadline_registration') || null, deadline_submission: v('deadline_submission') || null, prize_pool_rm: n === '' ? null : Math.max(0, Math.round(Number(n) || 0)), format: v('format'), venue: v('venue') || null };
    if (p.name.length < 4) throw new Error('Give the program a title.');
    if (p.deadline_registration && p.deadline_submission && p.deadline_submission < p.deadline_registration) throw new Error('Submissions must close after registration closes.');
    return p;
  }
  async function saveDetails(p) {
    await q(db().from('programs').update(p).eq('id', D.id), 'Program');
    Object.assign(D.row, p); fillDraft(D.row); editingDetails = false; renderDesign();
  }
  const missing = () => !D.row.deadline_registration || !D.row.deadline_submission ? 'Add the registration and submission dates first.' : D.row.deadline_registration < todayIso() ? 'The registration date is in the past.' : '';
  // these run before the page's own sample handlers and replace them while a real draft is open
  $('#view-studio-design').addEventListener('click', async e => {
    const b = e.target.closest('#edit-details, #save-draft, #publish-btn'); if (!b || !ME || !D.row) return;
    if (b.id === 'edit-details' && !editingDetails) { e.stopPropagation(); editingDetails = true; renderDesign(); $('#edit-details span').textContent = 'Save'; $('#d-deadline_registration').focus(); return; }
    e.stopPropagation(); e.preventDefault();
    try {
      if (editingDetails) await saveDetails(readDetails());
      if (b.id !== 'publish-btn') { toast(b.id === 'save-draft' ? 'Draft saved' : 'Program details saved'); return; }
      const gap = missing(); if (gap) { editingDetails = true; renderDesign(); $('#edit-details span').textContent = 'Save'; $(D.row.deadline_registration ? '#d-deadline_submission' : '#d-deadline_registration').focus(); toast(gap); return; }
      openModal(`<h2 id="modal-title">Publish ${esc(D.row.name)}?</h2><p class="muted">Students see it on Discover and can register until ${esc(isoDay(D.row.deadline_registration))}. You can still edit it afterwards.</p>
        <div class="modal-actions"><button class="btn ghost" data-close>Not yet</button><button class="btn primary" id="og-publish" autofocus>Publish program ${I('arrow', 'sm')}</button></div>`);
      $('#og-publish').onclick = publish;
    } catch (x) { toast(x.message); }
  }, true);
  async function publish() {
    const b = $('#og-publish'); busy(b, true, 'Publishing…');
    try {
      const org = await soft(db().from('org_members').select('organisations(name)').eq('user_id', meId()).limit(1));
      await q(db().from('programs').update({ status: 'open', host_org: (org[0] && org[0].organisations && org[0].organisations.name) || myName() }).eq('id', D.id), 'Publish');
      const { id, name } = D.row; D.id = D.row = null;
      if (IB.staff) IB.staff.mgCur = id;                 // Manage programs opens on it
      closeModal();
      if (IB.refreshPrograms) await IB.refreshPrograms();
      go('p-' + ((ALL.find(x => x.dbId === id) || {}).id || id)); toast(`${name} is live on Discover`);
    } catch (x) { closeModal(); toast(x.message); }
  }

  /* =====================================================================
     Jury panel
     ===================================================================== */
  const CRIT = ['innovation', 'creativity', 'functionality'], cap = c => words(c).replace(/^./, x => x.toUpperCase());
  const JUDGE = { sponsor: 'Sponsor (business value)', technical: 'Technical', ux: 'UX', social_impact: 'Social impact', local_relevance: 'Local relevance' };
  const tot = s => s ? CRIT.reduce((a, c) => a + (Number(s[c]) || 0), 0) : null;
  const REC = { advance: 'ok', hold: 'warn', reject: 'bad' };
  async function renderJury() {
    const box = $('#og-jury'); if (!ME) { box.innerHTML = signedOut(); return; }
    box.innerHTML = empty('Loading your programs…');
    let progs = await soft(db().from('programs').select('id,name,status,host_id').order('created_at', { ascending: false }).limit(200));
    if (!MY_ROLES.includes('admin')) progs = progs.filter(p => p.host_id === meId());
    if (!progs.length) { box.innerHTML = empty('You do not host a program yet. Create one in <a href="#studio-plan">Program plan</a>.'); return; }
    if (!S.jury.prog || !progs.some(p => p.id === S.jury.prog)) {   // start on a program that has entries to read
      const has = new Set((await soft(db().from('submissions').select('program_id').in('program_id', progs.map(p => p.id)).limit(500))).map(s => s.program_id));
      S.jury.prog = (progs.find(p => has.has(p.id)) || progs.find(p => p.status !== 'draft') || progs[0]).id;
    }
    const subs = await soft(db().from('submissions').select('id,title,description,app_url,video_url,round,status,submitted_at,team_id,teams(team_name)')
      .eq('program_id', S.jury.prog).order('submitted_at', { ascending: false }).limit(100));
    const ids = subs.map(s => s.id);
    const [revs, scores] = ids.length ? await Promise.all([
      soft(db().from('ai_jury_reviews').select('id,submission_id,judges,debate,verdict,created_at').in('submission_id', ids).order('created_at', { ascending: false })),
      soft(db().from('scores').select('id,submission_id,source,judge_id,innovation,creativity,functionality,total,recommendation,comments,judged_at').in('submission_id', ids).order('judged_at', { ascending: false })),
    ]) : [[], []];
    const latest = id => revs.find(r => r.submission_id === id);
    // stop waiting once a new review landed, or after 4 minutes
    Object.entries(S.jury.waiting).forEach(([id, w]) => {
      const r = latest(id);
      if (r && r.created_at !== w.since) delete S.jury.waiting[id];
      else if (Date.now() - w.at > 240000) { delete S.jury.waiting[id]; S.jury.late = id; }
    });
    if (!S.jury.open || !ids.includes(S.jury.open)) S.jury.open = ids[0] || null;
    const cur = subs.find(s => s.id === S.jury.open);
    box.innerHTML = `<div class="og-acts" style="margin-bottom:12px"><label for="og-jprog" class="og-note">Program</label>
        <select class="field-select" id="og-jprog" style="max-width:360px">${progs.map(p => `<option value="${p.id}"${p.id === S.jury.prog ? ' selected' : ''}>${esc(p.name)} (${esc(p.status)})</option>`).join('')}</select></div>
      ${subs.length ? `<div class="og-grid"><div>${cur ? subHtml(cur, latest(cur.id), scores.filter(s => s.submission_id === cur.id)) : ''}</div>
        <div class="og-list"><span class="og-note">${subs.length} submission${subs.length > 1 ? 's' : ''}</span>${subs.map(s => { const r = latest(s.id); return `<button type="button" class="og-row${s.id === S.jury.open ? ' on' : ''}" data-sub="${s.id}"><div><b>${esc(s.title)}</b><small>${esc((s.teams && s.teams.team_name) || 'Team')} · ${esc(s.round)} · ${day(s.submitted_at)}</small></div>${r ? pill(`AI ${tot(r.verdict && r.verdict.scores)}/30`, REC[r.verdict && r.verdict.recommendation]) : S.jury.waiting[s.id] ? '<span class="og-spin"></span>' : pill(s.status)}</button>`; }).join('')}</div></div>`
        : empty('No submissions in this program yet.')}`;
    $('#og-jprog').onchange = e => { S.jury.prog = e.target.value; S.jury.open = null; renderJury(); };
    box.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { S.jury.open = b.dataset.sub; renderJury(); });
    if (cur) wireSub(cur, latest(cur.id));
    if (Object.keys(S.jury.waiting).some(id => ids.includes(id))) later(renderJury, 4000);
  }
  function subHtml(s, r, sc) {
    const waiting = S.jury.waiting[s.id];
    const human = sc.filter(x => x.source === 'human');
    const v = r && r.verdict;
    const judges = r ? (r.judges || []) : [], debate = r ? (r.debate || []) : [];
    const dOf = j => debate.find(x => x.judge === j.judge) || {};
    const scoreCells = o => CRIT.map(c => `<td>${o && o[c] != null ? esc(o[c]) : '–'}</td>`).join('') + `<td><b>${o ? tot(o) : '–'}</b></td>`;
    return `<section class="card panel og-sec">
      <h3>${esc(s.title)} ${pill(s.status)}</h3>
      <p class="og-note">${esc((s.teams && s.teams.team_name) || 'Team')} · ${esc(s.round)} · submitted ${when(s.submitted_at)}</p>
      ${s.description ? `<p style="white-space:pre-wrap">${esc(s.description)}</p>` : ''}
      <div class="og-acts">${s.app_url ? `<a class="btn ghost" href="${esc(s.app_url)}" target="_blank" rel="noopener">Open the app</a>` : ''}${s.video_url ? `<a class="btn ghost" href="${esc(s.video_url)}" target="_blank" rel="noopener">Watch the video</a>` : ''}
        <button class="btn primary" id="og-ask" ${waiting ? 'disabled' : ''}>${waiting ? 'The jury is working…' : r ? 'Ask the AI jury again' : 'Ask the AI jury'}</button></div>
      <p class="og-msg" id="og-ask-msg">${waiting ? '<span class="og-spin"></span> Five judges score alone, then debate one round, then the chair writes the consensus. About a minute.' : ''}</p>
    </section>
    ${v ? `<section class="card panel og-sec" style="margin-top:12px">
      <h3>Consensus ${pill(v.recommendation, REC[v.recommendation])}</h3>
      <p class="og-note">First pass, advisory. The AI read the text and links only; it cannot run the app. ${when(r.created_at)}</p>
      <div class="og-score">${CRIT.map(c => `<span>${esc(cap(c))} <b>${esc(v.scores && v.scores[c])}</b>/10</span>`).join('')}<span>Total <b>${tot(v.scores)}</b>/30</span></div>
      <p>${esc(v.consensus || '')}</p>${v.rationale ? `<p class="og-note">${esc(v.rationale)}</p>` : ''}
      ${(v.dissent || []).length ? `<div class="og-warn"><b>Dissent (kept on purpose)</b><ul style="margin:6px 0 0 18px;padding:0">${v.dissent.map(d => `<li><b>${esc(JUDGE[d.judge] || words(d.judge))}:</b> ${esc(d.view)}</li>`).join('')}</ul></div>` : '<p class="og-note">No judge disagreed with the consensus.</p>'}
      <table class="og-tbl"><tr><th>Judge</th>${CRIT.map(c => `<th>${esc(cap(c))}</th>`).join('')}<th>Total</th><th>After debate</th></tr>
        ${judges.map(j => { const d = dOf(j); return `<tr><td><b>${esc(JUDGE[j.judge] || words(j.judge))}</b><br><span class="og-note">${esc(j.model || '')}${j.substitute ? ' (substitute)' : ''}</span></td>${scoreCells(j.scores)}<td>${d.revised_scores ? `${tot(d.revised_scores)}/30${d.changed ? ' · changed' : ''}` : '–'}</td></tr>`; }).join('')}</table>
      <details><summary class="og-note" style="cursor:pointer">What each judge said</summary>${judges.map(j => { const d = dOf(j); return `<div class="og-sec" style="margin-top:10px"><b>${esc(JUDGE[j.judge] || words(j.judge))}</b>${j.summary ? `<p>${esc(j.summary)}</p>` : ''}${j.strengths ? `<p class="og-note">Strengths: ${esc([].concat(j.strengths).join('; '))}</p>` : ''}${j.concerns ? `<p class="og-note">Concerns: ${esc([].concat(j.concerns).join('; '))}</p>` : ''}${d.response ? `<p class="og-note">In the debate: ${esc(d.response)}</p>` : ''}</div>`; }).join('')}</details>
    </section>` : ''}
    <section class="card panel og-sec" style="margin-top:12px">
      <h3>Your final call</h3>
      ${human.length ? `<div class="og-list">${human.map(h => `<div class="og-row"><div><b>${h.total}/30 ${h.recommendation ? '· ' + esc(h.recommendation) : ''}</b><small>${h.judge_id === meId() ? 'You' : 'Another host'} · ${when(h.judged_at)}${h.comments ? ' · ' + esc(h.comments) : ''}</small></div></div>`).join('')}</div>` : ''}
      <form class="og-form" id="og-final">
        <div class="two">${CRIT.map(c => `<label class="field" style="margin:0">${esc(cap(c))} (0–10)<input class="text-input" type="number" min="0" max="10" step="1" required id="og-f-${c}" value="${v && v.scores && v.scores[c] != null ? esc(v.scores[c]) : ''}"></label>`).join('')}
          <label class="field" style="margin:0">Decision<select class="field-select" id="og-f-rec"><option value="advance">Advance</option><option value="hold">Hold</option><option value="reject">Reject</option></select></label></div>
        <label class="field" style="margin:0">Comments for the team<textarea class="text-input" id="og-f-com" rows="2" maxlength="2000" style="height:auto"></textarea></label>
        <div class="og-acts"><button class="btn primary" type="submit" id="og-f-save">Save my final call</button><span class="og-note">Saves your score and moves the submission to advanced, held or rejected.</span></div>
        <p class="og-msg" id="og-f-msg"></p>
      </form>
    </section>`;
  }
  function wireSub(s, r) {
    const ask = $('#og-ask');
    if (ask) ask.onclick = async () => {
      busy(ask, true, 'Asking…');
      try {
        await q(db().rpc('request_jury', { p_submission: s.id }), 'AI jury');
        S.jury.waiting[s.id] = { since: r ? r.created_at : null, at: Date.now() };
        renderJury();
      } catch (e) { busy(ask, false, 'Ask the AI jury'); const m = $('#og-ask-msg'); m.className = 'og-msg bad'; m.textContent = e.message; }
    };
    if (S.jury.late === s.id) { S.jury.late = null; const m = $('#og-ask-msg'); if (m) { m.className = 'og-msg bad'; m.textContent = 'The jury has not answered yet. It may be busy: try again in a few minutes.'; } }
    if (r && r.verdict && r.verdict.recommendation) { const sel = $('#og-f-rec'); if (sel) sel.value = r.verdict.recommendation; }
    const f = $('#og-final');
    if (f) f.onsubmit = async e => {
      e.preventDefault();
      const b = $('#og-f-save'), m = $('#og-f-msg');
      const val = c => Math.max(0, Math.min(10, Math.round(Number($('#og-f-' + c).value))));
      const rec = $('#og-f-rec').value;
      busy(b, true, 'Saving…'); m.className = 'og-msg'; m.textContent = '';
      try {
        await q(db().from('scores').insert({ submission_id: s.id, judge_id: meId(), source: 'human', innovation: val('innovation'), creativity: val('creativity'),
          functionality: val('functionality'), recommendation: rec, comments: $('#og-f-com').value.trim() || null }), 'Score');
        await q(db().from('submissions').update({ status: { advance: 'advanced', hold: 'held', reject: 'rejected' }[rec] }).eq('id', s.id), 'Submission');
        toast('Final call saved'); renderJury();
      } catch (x) { busy(b, false, 'Save my final call'); m.className = 'og-msg bad'; m.textContent = x.message; }
    };
  }

  /* =====================================================================
     My challenges: the client's Bridge Match flow
     ===================================================================== */
  const BUDGETS = ['Under RM 20k', 'RM 20k - 50k', 'RM 50k - 150k', 'RM 150k - 500k', 'Over RM 500k'];
  const STATES = ['Johor', 'Kedah', 'Kelantan', 'Kuala Lumpur', 'Labuan', 'Melaka', 'Negeri Sembilan', 'Pahang', 'Penang', 'Perak', 'Perlis', 'Putrajaya', 'Sabah', 'Sarawak', 'Selangor', 'Terengganu'];
  // the status flow (PLAN.md 8.1): label, the statuses in that step, and who is working while it runs
  const FLOW = [
    ['Draft', ['draft']], ['Brief', ['briefing', 'briefed']], ['Find solvers', ['scouting', 'shortlisted']], ['Invite', ['inviting', 'invited']],
    ['Bids', ['receiving']], ['Compare', ['comparing', 'selecting']], ['Negotiate', ['negotiating']], ['Solver chosen', ['engaged', 'closed']],
  ];
  const WORKING = { briefing: 'The Scoper and the Router are writing the brief and scoring the three routes…', scouting: 'The Matchmaker is searching experts and companies and writing the evidence…',
    inviting: 'The Guardian is checking opt-outs and the Messenger is writing each invitation…', comparing: 'The Proposal Analyst is comparing the bids…' };
  // where the page shows what happened in a step
  const SEE = { Draft: ['#og-own'], Brief: ['#og-brief', '#og-fold'], 'Find solvers': ['#og-short', '#og-fold'], Invite: ['#og-short'], Bids: ['#og-bids'], Compare: ['#og-bids'], Negotiate: ['#og-bids'], 'Solver chosen': ['#og-eng', '#og-bids'] };
  // the same statuses in plain words, for the badge
  const SAY = { draft: 'draft', briefing: 'writing the brief', briefed: 'brief ready', scouting: 'finding solvers', shortlisted: 'choose who to invite', inviting: 'sending invites', invited: 'invites sent',
    receiving: 'taking bids', comparing: 'comparing bids', selecting: 'choose a winner', negotiating: 'negotiating', engaged: 'solver chosen', closed: 'closed' };
  /** A problem's status as people read it. none: the search is over and nobody is on the list. */
  const say = S.say = (st, none) => st === 'shortlisted' && none ? 'nobody fits yet' : SAY[st] || String(st || '').replace(/_/g, ' ');
  const STEP_AGENTS = ['scoper', 'matchmaker', 'guardian_messenger', 'proposal_analyst'];   // whose last run says if the step went through
  const stepOf = st => Math.max(0, FLOW.findIndex(f => f[1].includes(st)));
  async function renderChallenges() {
    const box = $('#og-ch'); if (!ME) { box.innerHTML = signedOut(); return; }
    try { const x = sessionStorage.getItem('ib-open-ch'); if (x) { if (x !== S.ch.id) S.ch = { id: x, ticks: {} }; sessionStorage.removeItem('ib-open-ch'); }
      if (sessionStorage.getItem('ib-open-show')) { S.ch.show = true; sessionStorage.removeItem('ib-open-show'); } } catch (e) {}   // came from the page behind a Jira comment, or from the trial's bar
    const list = await soft(db().from('challenges').select('id,code,title,status,budget_band,deadline,created_at,selected_track,candidates(id)').order('created_at', { ascending: false }).limit(50));
    if (S.ch.id && S.ch.id !== 'new' && !list.some(c => c.id === S.ch.id)) S.ch.id = null;
    box.innerHTML = `<div class="og-grid"><div id="og-ch-main"></div><div class="og-list">
        <button class="btn primary" id="og-ch-new" type="button">Post a new problem</button>
        ${list.length ? list.map(c => `<button type="button" class="og-row${c.id === S.ch.id ? ' on' : ''}" data-ch="${c.id}"><div><b>${esc(c.title)}</b><small>${esc(c.code || 'new')} · ${esc(c.budget_band || 'budget not set')} · ${day(c.created_at)}</small></div>${c.selected_track === 'open' ? pill('open to students', 'ok') : pill(say(c.status, !(c.candidates || []).length), WORKING[c.status] ? 'warn' : c.status === 'engaged' ? 'ok' : '')}</button>`).join('') : '<p class="og-note">No challenges yet.</p>'}
      </div></div>`;
    $('#og-ch-new').onclick = () => { S.ch.id = 'new'; renderChallenges(); };
    box.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => { Object.assign(S.ch, { id: b.dataset.ch, opening: null, reopen: null, text: '' }); renderChallenges(); });
    if (S.ch.id === 'new' || !list.length) return postForm();
    if (!S.ch.id) S.ch.id = list[0].id;
    $(`[data-ch="${S.ch.id}"]`, box)?.classList.add('on');
    await challengeDetail();
  }
  /** The form for a new problem, or for one that nobody was invited to yet (c). */
  async function postForm(c) {
    const main = $('#og-ch-main'), GO = c ? 'Save and rewrite the brief' : 'Post and write the brief';
    const orgs = await soft(db().from('org_members').select('org_id,organisations(name)').eq('user_id', meId()));
    if (!main.isConnected) return;   // the page was drawn again meanwhile (right after registering): that one has its own form
    main.innerHTML = `<form class="card panel og-form" id="og-post">
      <h2 style="font-size:18px;margin:0">${c ? 'Edit your problem' : 'Post a problem'}</h2>
      <p class="og-note" style="margin:0">${c ? 'Nobody was invited yet. The AI writes a new brief after you save.' : 'Write it like you would tell a colleague. Nothing is sent yet.'}</p>
      <label class="field" style="margin:0">Title<input class="text-input" id="og-p-title" maxlength="140" required placeholder="e.g. Catch cracked chip packages on our line"></label>
      <label class="field" style="margin:0">The problem<textarea class="text-input" id="og-p-text" rows="5" maxlength="4000" required style="height:auto" placeholder="What happens today, what it costs you, what you have tried, what data you have."></textarea></label>
      <div class="two">
        <label class="field" style="margin:0">Budget<select class="field-select" id="og-p-budget">${BUDGETS.map(b => `<option${b === 'RM 50k - 150k' ? ' selected' : ''}>${b}</option>`).join('')}</select></label>
        <label class="field" style="margin:0">State<select class="field-select" id="og-p-state">${STATES.map(s => `<option${s === 'Melaka' ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
        <label class="field" style="margin:0">Needed by<input class="text-input" type="date" id="og-p-deadline"></label>
        <label class="field" style="margin:0">Who may see it<select class="field-select" id="og-p-conf"><option value="invited">Invited solvers only</option><option value="public">Public (company name shown)</option></select></label>
        ${orgs.length ? `<label class="field" style="margin:0">Company<select class="field-select" id="og-p-org"><option value="">Just me</option>${orgs.map(o => `<option value="${o.org_id}">${esc((o.organisations && o.organisations.name) || 'My company')}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="og-acts"><button class="btn primary" type="submit" id="og-p-go">${GO}</button>${c ? '<button class="btn ghost" type="button" id="og-p-back">Cancel</button>' : ''}</div>
      <p class="og-msg" id="og-p-msg"></p></form>`;
    if (c) {
      const put = (id, v) => { const el = $(id); if (!el || v == null) return; el.value = v; if (el.value !== v && el.options) { el.add(new Option(v, v)); el.value = v; } };   // a budget from Jira may not be in the list
      put('#og-p-title', c.title); put('#og-p-text', c.problem_text); put('#og-p-budget', c.budget_band); put('#og-p-state', c.location_state); put('#og-p-deadline', c.deadline); put('#og-p-conf', c.confidentiality); put('#og-p-org', c.org_id || '');
      $('#og-p-back').onclick = () => renderChallenges();
    }
    $('#og-post').onsubmit = async e => {
      e.preventDefault();
      const b = $('#og-p-go'), m = $('#og-p-msg');
      const row = { owner_id: meId(), title: $('#og-p-title').value.trim(), problem_text: $('#og-p-text').value.trim(), budget_band: $('#og-p-budget').value,
        location_state: $('#og-p-state').value, deadline: $('#og-p-deadline').value || null, confidentiality: $('#og-p-conf').value, status: 'draft',
        org_id: ($('#og-p-org') && $('#og-p-org').value) || null };
      if (row.problem_text.length < 40) { m.className = 'og-msg bad'; m.textContent = 'Tell us a bit more about the problem (at least a few sentences).'; return; }
      busy(b, true, 'Posting…'); m.className = 'og-msg'; m.textContent = '';
      try {
        if (c) {
          const { owner_id, ...patch } = row;
          const [done] = await q(db().from('challenges').update(patch).eq('id', c.id).eq('status', c.status).select('id'), 'Save');
          if (!done) throw new Error('Something changed meanwhile. Press Cancel and look again.');
        } else S.ch.id = (await q(db().from('challenges').insert(row).select('id').single(), 'Post')).id;
        await q(db().rpc('challenge_brief', { p_ch: S.ch.id }), 'Brief');
        toast(`${c ? 'Saved' : 'Posted'}: the Scoper is writing the brief`); renderChallenges();
      } catch (x) { busy(b, false, GO); m.className = 'og-msg bad'; m.textContent = x.message; }
    };
  }
  /** The one thing to do now: [what is true now, the button, the part of this page it belongs to, or a link]. A part that is a button is pressed, any other part is scrolled to. */
  function nextStep(c, cands, props, eng, ref, busy) {
    const n = stepNow(c, cands, props, eng, ref);
    return n && busy && ['draft', 'briefed', 'shortlisted', 'receiving'].includes(c.status) ? ['AI is busy, try again', ...n.slice(1)] : n;
  }
  function stepNow(c, cands, props, eng, ref) {
    const bids = props.filter(p => p.status === 'submitted').length, room = 'challenge.html?ch=' + encodeURIComponent(ref);
    switch (c.status) {
      case 'draft': return ['Your problem is saved', 'Write the brief', '[data-step="brief"]'];
      case 'briefed': return ['Your brief is ready', 'Find solvers', '[data-step="scout"]'];
      case 'shortlisted': return cands.length ? [`${cands.length} solver${cands.length === 1 ? '' : 's'} found`, 'Choose solvers', '#og-short'] : ['Nobody fits yet', 'Search again', '[data-step="scout"]'];
      case 'invited': return ['Waiting for bids'];
      case 'receiving': return bids ? [`${bids} bid${bids === 1 ? ' is' : 's are'} in`, 'Compare bids', '[data-step="compare"]'] : ['Waiting for bids'];
      case 'selecting': return ['Bids compared', 'Open Bid Room', null, room];
      case 'negotiating': return ['Counter-offer sent', 'Open Bid Room', null, room];
      case 'engaged': {
        const g = eng[0], ms = g && Array.isArray(g.milestones) ? g.milestones : [], due = ms.filter(m => m.status === 'delivered').length;
        return !g || g.status !== 'active' ? null : due ? [`${due} milestone${due === 1 ? '' : 's'} delivered`, 'Check it', '#og-eng']
          : ms.length && ms.every(m => m.status === 'done') ? ['Every milestone is accepted', 'End the project', '#og-eng'] : ['Solver picked', 'See project plan', '#og-eng'];
      }
    }
    return null;
  }
  /** From the trial's bar: bring the part it talks about into view, once the cards that load later have found their place. */
  async function showPart(sel) {
    const id = S.ch.id;
    let main;   // looked up each time: the page can be drawn again meanwhile
    for (let i = 0, same = 0, h = 0; i < 20 && same < 3; i++) { await new Promise(r => setTimeout(r, 150)); main = $('#og-ch-main'); const now = main ? main.offsetHeight : 0; same = now && now === h ? same + 1 : 0; h = now; }
    if (!main || S.ch.id !== id || document.body.dataset.view !== 'challenges') return;
    const t = sel && main.querySelector(sel) || $('#og-open') || main;
    t.scrollIntoView({ block: t.matches('button') ? 'center' : 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    if (t.matches('button')) t.focus({ preventScroll: true });
  }
  // While an agent works its result would overwrite "closed"; a chosen solver or an open hackathon is past closing here.
  const canClose = (c, open) => !WORKING[c.status] && !['engaged', 'closed'].includes(c.status) && !open.prog && !open.busy;
  // What may still change (chong, 2026-12-25): everything until the first invitation, then only the last day for bids, and nothing once a bid is in.
  const askedOf = cands => cands.filter(k => [].concat(k.invitations || []).some(i => i.sent_at)).length;
  const canEdit = (c, cands, props, open) => ['draft', 'briefed', 'shortlisted'].includes(c.status) && !askedOf(cands) && !props.length && !open.plan && !open.prog && !open.busy;
  const canExtend = (c, props, open) => ['invited', 'receiving'].includes(c.status) && !props.some(p => p.status === 'submitted') && !open.prog;
  const isoIn = n => new Date(Date.now() + 8 * 36e5 + n * 864e5).toISOString().slice(0, 10);   // days from today, in Malaysia
  function extendBids(c) {
    const from = [isoIn(1), c.bid_deadline || ''].sort().pop();   // never earlier than what the solvers were told
    openModal(`<h2 id="modal-title">Last day for bids</h2><p class="muted">Invited solvers see the new date.</p>
      <label class="field">Date<input class="text-input" type="date" id="og-ext-day" min="${from}" value="${from}"></label><p class="og-msg" id="og-ext-msg" role="alert"></p>
      <div class="modal-actions"><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn primary" type="button" id="og-ext-yes">Save</button></div>`);
    $('#og-ext-yes').onclick = async () => {
      const b = $('#og-ext-yes'), v = $('#og-ext-day').value, bad = t => { const m = $('#og-ext-msg'); if (m) { m.className = 'og-msg bad'; m.textContent = t; } };
      if (!v || v < from) return bad(`Choose ${day(from)} or later.`);
      busy(b, true, 'Saving…');
      try {
        const done = await q(db().from('challenges').update({ bid_deadline: v }).eq('id', c.id).eq('status', c.status).select('id'), 'Save');
        if (!done.length) throw new Error('Something changed meanwhile. Close this window and look again.');
        closeModal(); toast('Bids close on ' + day(v)); renderChallenges();
      } catch (e) { busy(b, false, 'Save'); bad(e.message); }
    };
  }
  function deleteProblem(c) {
    openModal(`<h2 id="modal-title">Delete this problem?</h2><p><b>${esc(c.title)}</b></p><p class="muted">Nobody was invited yet. You cannot get it back.</p><p class="og-msg" id="og-del-msg" role="alert"></p>
      <div class="modal-actions"><button class="btn ghost" type="button" data-close>Keep it</button><button class="btn primary" type="button" id="og-del-yes">Delete</button></div>`);
    $('#og-del-yes').onclick = async () => {
      const b = $('#og-del-yes'); busy(b, true, 'Deleting…');
      try {
        const gone = await q(db().from('challenges').delete().eq('id', c.id).eq('status', c.status).select('id'), 'Delete');
        // the server does not allow it (yet), or somebody was invited a moment ago
        if (!gone.length) throw new Error('This problem cannot be deleted. You can close it instead.');
        S.ch.id = null; closeModal(); toast('Problem deleted'); renderChallenges();
      } catch (e) { busy(b, false, 'Delete'); const m = $('#og-del-msg'); if (m) { m.className = 'og-msg bad'; m.textContent = e.message; } }
    };
  }
  function closeProblem(c, cands, props) {
    const asked = askedOf(cands), bids = props.filter(p => p.status === 'submitted').length;
    openModal(`<h2 id="modal-title">Close this problem?</h2><p><b>${esc(c.title)}</b></p>
      <p class="muted">${bids ? `${bids} bid${bids === 1 ? '' : 's'} will not be chosen. ` : asked ? `${asked} invited solver${asked === 1 ? '' : 's'} can no longer bid. ` : ''}You cannot open it again.</p><p class="og-msg" id="og-close-msg" role="alert"></p>
      <div class="modal-actions"><button class="btn ghost" type="button" data-close>Keep it open</button><button class="btn primary" type="button" id="og-close-yes">Close it</button></div>`);
    $('#og-close-yes').onclick = async () => {
      const b = $('#og-close-yes'); busy(b, true, 'Closing…');
      try {
        // yesterday as the last day for bids: every page and the server refuse a bid after it
        const patch = { status: 'closed' }; if (asked) patch.bid_deadline = isoIn(-1);
        const done = await q(db().from('challenges').update(patch).eq('id', c.id).eq('status', c.status).select('id'), 'Close');
        if (!done.length) throw new Error('Something changed meanwhile. Close this window and look again.');
        closeModal(); toast('Problem closed'); renderChallenges();
      } catch (e) { busy(b, false, 'Close it'); const m = $('#og-close-msg'); if (m) { m.className = 'og-msg bad'; m.textContent = e.message; } }
    };
  }
  const nextHtml = n => !n ? '' : `<div class="og-next"><p><b>Next step</b><span${/^AI is busy/.test(n[0]) ? ' class="og-msg bad" role="alert"' : ''}>${n[0]}</span></p>${n[3] ? `<a class="btn primary sm" href="${n[3]}" target="_blank" rel="noopener">${n[1]}</a>` : n[2] ? `<button class="btn primary sm" type="button" id="og-next-go">${n[1]}</button>` : ''}</div>`;
  async function challengeDetail() {
    const main = $('#og-ch-main'); if (!main) return;
    const id = S.ch.id;
    const c = await soft(db().from('challenges').select('*').eq('id', id).maybeSingle(), null);
    if (!c) { if (S.ch.id === id) main.innerHTML = empty('Challenge not found.'); return; }
    const [brief, cands, props, eng, asked, plans, progs, jira, runs] = await Promise.all([
      soft(db().from('challenge_briefs').select('*').eq('challenge_id', id).maybeSingle(), null),
      soft(db().from('candidates').select('id,code,solver_type,rank,score,fit_topic,fit_industry,fit_recent,fit_impact,fit_capacity,evidence,risks,experts(name,title,university,faculty,source,claimed_by),partners(company,state,website,source,claimed_by),invitations(selected,guardian_result,sent_at,response,decline_reason)')
        .eq('challenge_id', id).order('rank', { ascending: true })),
      soft(db().from('proposals').select('id,candidate_id,cost_rm,weeks,status,bid_round,submitted_at,ai_score,ai_strengths,ai_gaps,ai_questions,counter_price,counter_status').eq('challenge_id', id).order('submitted_at', { ascending: true })),
      soft(db().from('engagements').select('solver_name,start_date,end_date,milestones,status,agreement_type').eq('challenge_id', id).order('created_at', { ascending: false }).limit(1), []),
      soft(db().from('qna').select('id,candidate_id,question,answer,asked_at').eq('challenge_id', id).order('asked_at', { ascending: true })),
      soft(db().from('ai_plans').select('id,status,error,draft,program_id').eq('challenge_id', id).order('created_at', { ascending: false }).limit(1)),
      soft(db().from('programs').select('id,name,status,host_org,deadline_registration,deadline_submission,prize_pool_rm').eq('challenge_id', id).eq('host_id', meId()).neq('status', 'draft').order('created_at', { ascending: false }).limit(1)),
      soft(db().from('jira_links').select('issue_key').eq('challenge_id', id)),
      soft(db().from('agent_runs').select('status').eq('challenge_id', id).in('agent', STEP_AGENTS).order('started_at', { ascending: false }).limit(1)),
    ]);
    const open = await openData(c, brief, cands, props, plans[0], progs[0], jira[0]);
    if (S.ch.id !== id) return;   // another challenge, or the form, was opened while this one loaded
    const flow = open.prog ? OPEN_FLOW : FLOW, work = WORKING[c.status];
    const first = open.prog || open.plan || open.weak && open.suits || S.ch.opening === c.id;   // what to do next stands on top
    const now = !open.prog ? stepOf(c.status) : open.subs.some(s => s.final) ? 7 : open.subs.some(s => s.ai) ? 6 : open.subs.length ? 5 : 4;
    const nameOf = k => k.solver_type === 'expert' ? ((k.experts && k.experts.name) || 'Expert') : ((k.partners && k.partners.company) || 'Company');
    const inv = k => [].concat(k.invitations || [])[0] || null;
    const ref = c.code || c.id;
    const next = first || work ? null : nextStep(c, cands, props, eng, ref, (runs[0] || {}).status === 'failed');
    main.innerHTML = `<section class="card panel og-sec">
        <h3>${esc(c.title)} ${open.prog ? pill('open to students', 'ok') : pill(say(c.status, !cands.length), work ? 'warn' : c.status === 'engaged' ? 'ok' : '')}</h3>
        <p class="og-note">${[c.code || 'New challenge', c.budget_band || 'budget not set', c.location_state, c.deadline && 'needed by ' + day(c.deadline), c.confidentiality === 'public' ? 'public' : open.prog ? 'students read only the text you approved' : 'invited solvers only'].filter(Boolean).map(esc).join(' · ')}</p>
        ${c.status === 'closed' ? '' : `<div class="og-bar"><p><b>Step ${now + 1} of ${flow.length}: ${flow[now][0]}</b>${flow[now + 1] ? `<span>Next: ${flow[now + 1][0]}</span>` : ''}</p><div>${flow.map((f, i) => `<button type="button" data-see="${f[0]}" class="${i < now ? 'done' : i === now ? 'now' : ''}"><i></i><span>${i < now ? '✓ ' : ''}${f[0]}</span></button>`).join('')}</div></div>`}
        ${nextHtml(next)}
        ${work ? `<p class="og-msg"><span class="og-spin"></span> ${work} This page updates by itself.</p>` : ''}
        <details id="og-own" style="scroll-margin-top:110px"><summary class="og-note" style="cursor:pointer">Your problem as you wrote it</summary><p style="white-space:pre-wrap;margin-top:8px">${esc(c.problem_text)}</p></details>
        ${c.status === 'closed' ? '<p class="og-note">You closed this problem. Nobody can bid on it any more.</p>' : `<div class="og-acts">${canEdit(c, cands, props, open) ? '<button class="btn ghost sm" type="button" id="og-edit">Edit</button><button class="btn ghost sm" type="button" id="og-del">Delete</button>' : ''}${canExtend(c, props, open) ? '<button class="btn ghost sm" type="button" id="og-extend">Change the last day for bids</button>' : ''}${canClose(c, open) ? '<button class="btn ghost sm" type="button" id="og-close">Close this problem</button>' : ''}</div>`}
        <p class="og-msg" id="og-c-msg"></p>
      </section>
      ${first ? openHtml(c, open, brief) : ''}
      ${open.prog ? foldHtml(c, brief, cands, nameOf) : briefHtml(c, brief) + shortHtml(c, cands, nameOf, inv)}
      ${first ? '' : openHtml(c, open, brief)}
      ${askedHtml(c, cands, asked, nameOf, ref)}
      ${bidsHtml(c, cands, props, nameOf, ref)}
      ${eng.length ? engHtml(eng[0]) : ''}`;
    wireDetail(c, cands, brief);
    if (eng.length) IBProject.draw($('#og-project'), { challenge: id }, 'client', g => {   // the box on top says what to do now
      $('#og-pj-now').innerHTML = pill(g.status, g.status === 'active' ? 'ok' : '');
      const card = main.querySelector('.og-next'), n = nextStep(c, cands, props, [g], ref); if (!card) return;
      card.hidden = !n; if (n) { card.querySelector('span').textContent = n[0]; if ($('#og-next-go')) $('#og-next-go').textContent = n[1]; }
    });
    if (S.ch.show) { S.ch.show = false; showPart(next && next[2]); }
    // a step that has been reached: press its bar to look at what happened there. Nothing changes.
    main.querySelectorAll('.og-bar [data-see]').forEach(b => {
      const t = () => (SEE[b.dataset.see] || ['#og-open']).map(q => main.querySelector(q)).find(Boolean), reached = b.matches('.done,.now');
      if (reached && t()) b.classList.add('go'); else b.setAttribute('aria-disabled', 'true');
      b.onclick = () => {
        main.querySelectorAll('.og-bar .tap').forEach(x => x.classList.remove('tap'));
        b.classList.add('tap'); setTimeout(() => b.classList.remove('tap'), 1500);   // no mouse on a phone: a tap shows the name
        const to = reached && t(); if (!to) return;
        if (to.matches('details')) to.open = true;
        to.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
      };
    });
    if ($('#og-edit')) { $('#og-edit').onclick = () => postForm(c); $('#og-del').onclick = () => deleteProblem(c); }
    if ($('#og-extend')) $('#og-extend').onclick = () => extendBids(c);
    if ($('#og-close')) $('#og-close').onclick = () => closeProblem(c, cands, props);
    const goNext = $('#og-next-go');
    if (goNext) goNext.onclick = () => { const t = main.querySelector(next[2]); if (!t) return;
      if (t.matches('button')) { goNext.disabled = true; t.dataset.next = 1; t.click(); return; }
      t.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
      const f = t.querySelector('input:not(:disabled),button'); if (f) f.focus({ preventScroll: true }); };
    wireOpen(c, open);
    if (document.body.dataset.view !== 'challenges') return;
    if (work) later(async () => { await renderChallenges(); }, 5000);
    else if (open.busy) later(challengeDetail, 4000);
    else if (open.prog && open.prog.status === 'open') {   // new entries appear without a refresh; the page is only drawn again when something changed
      const seen = o => JSON.stringify([o.teams, o.subs]), was = seen(open);
      later(async function again() {
        const o = await openData(c, brief, cands, props, plans[0], progs[0], jira[0]);
        if (S.ch.id !== id || document.body.dataset.view !== 'challenges') return;
        if (seen(o) !== was) await challengeDetail(); else later(again, 6000);
      }, 6000);
    } else if (['invited', 'receiving', 'comparing', 'selecting', 'negotiating'].includes(c.status)) {   // the same for bids and answers
      const news = async () => JSON.stringify(await Promise.all([soft(db().from('challenges').select('status').eq('id', id)), soft(db().from('proposals').select('id,status,cost_rm,counter_status').eq('challenge_id', id).order('id'))]));
      const was = JSON.stringify([[{ status: c.status }], props.map(p => ({ id: p.id, status: p.status, cost_rm: p.cost_rm, counter_status: p.counter_status })).sort((a, b) => a.id < b.id ? -1 : 1)]);
      later(async function again() {
        const is = await news(), here = $('#og-ch-main');
        if (S.ch.id !== id || document.body.dataset.view !== 'challenges') return;
        const typing = here && (here.contains(document.activeElement) && document.activeElement.matches('input,textarea,select') || here.querySelector('input[type=checkbox]:checked:not(:disabled)'));
        if (is !== was && !typing) await renderChallenges(); else later(again, 5000);
      }, 5000);
    }
  }
  function briefHtml(c, b) {
    if (c.status === 'draft' || c.status === 'briefing') return c.status === 'draft' ? `<section class="card panel og-sec" style="margin-top:12px"><h3>Brief</h3><p class="og-note">No brief yet.</p><div class="og-acts"><button class="btn primary" data-step="brief">Write the brief</button></div></section>` : '';
    if (!b) return '';
    const tr = [['research', 'Research (experts)', b.track_research, b.why_research, b.est_research], ['partner', 'Partner (companies)', b.track_partner, b.why_partner, b.est_partner], ['open', 'Open (student hackathon)', b.track_open, b.why_open, b.est_open]];
    const list = a => (a || []).length ? `<div class="og-tags">${a.map(x => pill(x)).join('')}</div>` : '–';
    const canBrief = ['draft', 'briefed'].includes(c.status), canScout = ['briefed', 'shortlisted'].includes(c.status);
    return `<section class="card panel og-sec" id="og-brief" style="margin-top:12px;scroll-margin-top:110px">
      <h3>Brief ${pill('written by AI: Scoper')}</h3>
      <p>${esc(b.brief_summary || '')}</p>
      <dl class="og-kv"><dt>Domain</dt><dd>${esc(b.domain || '–')}</dd><dt>Skills</dt><dd>${list(b.skills)}</dd><dt>Deliverables</dt><dd>${list(b.deliverables)}</dd>
        <dt>Readiness</dt><dd>${esc(b.readiness || '–')}</dd><dt>Success</dt><dd>${esc(b.success_kpi || '–')}</dd><dt>Data needed</dt><dd>${esc(b.data_needed || '–')}</dd>
        <dt>Funding hint</dt><dd>${esc(b.funding_hint || '–')}</dd></dl>
      <table class="og-tbl"><tr><th>Route</th><th>Fit</th><th>Why</th></tr>${tr.map(t => `<tr><td><b>${t[1]}</b>${b.recommended_track === t[0] ? ' ' + pill('recommended', 'ok') : ''}</td><td>${t[2] ?? '–'}/100</td><td>${esc(t[3] || '')}${t[4] ? `<br><span class="og-note">${esc(t[4])}</span>` : ''}</td></tr>`).join('')}</table>
      ${b.recommend_reason ? `<p class="og-note">${esc(b.recommend_reason)}</p>` : ''}
      <div class="og-acts">${canScout ? `<button class="btn primary" data-step="scout">${c.status === 'shortlisted' ? 'Find solvers again' : 'Find solvers'}</button>` : ''}${canBrief ? '<button class="btn ghost" data-step="brief">Rewrite the brief</button>' : ''}
        ${b.recommended_track === 'open' ? '<span class="og-note">The Open route is a student hackathon. You start it on this page.</span>' : ''}</div>
    </section>`;
  }
  /** With the hackathon open, the brief and the shortlist are only there to look back at. */
  function foldHtml(c, b, cands, nameOf) {
    return `<section class="card panel og-sec" style="margin-top:12px"><details id="og-fold" style="scroll-margin-top:110px"><summary class="og-note" style="cursor:pointer">The brief and the shortlist from before</summary>
      <div class="og-sec" style="margin-top:10px"><p>${esc((b && b.brief_summary) || '')}</p>${b && b.success_kpi ? `<p><b>Goal:</b> ${esc(b.success_kpi)}</p>` : ''}
      ${cands.length ? `<p class="og-note">${cands.map(k => `${esc(nameOf(k))} ${k.score ?? '–'}/100`).join(' · ')}</p>` : ''}</div></details></section>`;
  }
  function shortHtml(c, cands, nameOf, inv) {
    if (!cands.length) return c.status === 'shortlisted' ? `<section class="card panel og-sec" id="og-short" style="margin-top:12px;scroll-margin-top:110px"><h3>Shortlist</h3><p class="og-note">The Matchmaker found nobody who fits yet. Rewrite the brief or try again.</p></section>` : '';
    const pickable = ['shortlisted', 'invited', 'receiving'].includes(c.status);
    const track = S.ch.ticks.track || (c.selected_track !== 'open' && c.selected_track) || 'research';
    const group = t => cands.filter(k => k.solver_type === (t === 'research' ? 'expert' : 'partner'));
    const invState = i => !i ? '' : i.guardian_result && i.guardian_result !== 'ok' ? pill({ opted_out: 'opted out: not sent', too_soon: 'invited recently: not sent', no_contact: 'no contact: not sent' }[i.guardian_result] || i.guardian_result, 'bad')
      : i.response ? pill(i.response, i.response === 'interested' ? 'ok' : 'bad') : i.sent_at ? pill('invited', 'ok') : i.selected ? pill('ticked', 'warn') : '';
    // listed from public records (OpenAlex, company sites) and nobody has claimed the profile: shown, never written to
    const notJoined = k => { const s = k.experts || k.partners || {}; return !s.claimed_by && ['OpenAlex', 'public web'].includes(s.source); };
    const row = k => { const i = inv(k), out = notJoined(k) && !i, sent = i && i.sent_at, org = k.solver_type === 'expert' ? [k.experts && k.experts.title, k.experts && k.experts.faculty, k.experts && k.experts.university].filter(Boolean).join(', ') : [k.partners && k.partners.state, k.partners && k.partners.website].filter(Boolean).join(' · ');
      return `<label class="og-row" style="align-items:flex-start;cursor:${pickable && !sent && !out ? 'pointer' : 'default'}">
        ${pickable ? `<input type="checkbox" ${out ? 'disabled title="Has not joined IndustryBridge, so cannot be invited"' : `data-tick="${k.id}"`} ${sent ? 'checked disabled' : S.ch.ticks[k.id] ? 'checked' : ''} style="margin-top:3px">` : ''}
        <div style="flex:1"><b>${esc(nameOf(k))} <span class="og-note">· ${k.score ?? '–'}/100</span></b><small>${esc(org)}</small>
          <small>Topic ${k.fit_topic ?? '–'} · industry ${k.fit_industry ?? '–'} · recent ${k.fit_recent ?? '–'} · impact ${k.fit_impact ?? '–'} · capacity ${k.fit_capacity ?? '–'}</small>
          ${k.evidence ? `<small style="color:inherit">${esc(k.evidence)}</small>` : ''}${k.risks ? `<small>Risk: ${esc(k.risks)}</small>` : ''}</div>${out ? pill('public record · not joined') : invState(i)}</label>`; };
    return `<section class="card panel og-sec" id="og-short" style="margin-top:12px;scroll-margin-top:110px">
      <h3>Shortlist ${pill('found by AI: Matchmaker')}</h3>
      ${pickable ? `<div class="og-acts" role="radiogroup" aria-label="Route"><label><input type="radio" name="og-track" value="research" ${track === 'research' ? 'checked' : ''}> Research: ${group('research').length} experts</label>
        <label><input type="radio" name="og-track" value="partner" ${track === 'partner' ? 'checked' : ''}> Partner: ${group('partner').length} companies</label></div>` : ''}
      <div class="og-list">${(pickable ? group(track) : cands).map(row).join('') || '<p class="og-note">Nobody on this route.</p>'}</div>
      ${pickable ? `<div class="og-acts"><button class="btn primary" data-step="invite">Invite the ticked ${track === 'research' ? 'experts' : 'companies'}</button><div class="og-note">AI writes each email. <details class="og-tip"><summary aria-label="More about this">?</summary>Anyone who opted out, or was invited in the last week, is skipped.</details></div></div>
      ${group(track).some(k => notJoined(k) && !inv(k)) ? '<div class="og-note">“Not joined” people cannot be invited yet. <details class="og-tip"><summary aria-label="More about this">?</summary>Their profile comes from public records. We do not write to them until they claim it.</details></div>' : ''}` : ''}
    </section>`;
  }
  function askedHtml(c, cands, asked, nameOf, ref) {
    if (!asked.length) return '';
    const open = asked.filter(q => !q.answer).length, by = q => { const k = cands.find(x => x.id === q.candidate_id); return k ? nameOf(k) : 'A solver'; };
    return `<section class="card panel og-sec" style="margin-top:12px"><h3>Questions from solvers ${open ? pill(open + ' waiting', 'warn') : pill('all answered', 'ok')}</h3>
      ${asked.map(q => `<p><b>${esc(by(q))}</b> asks: ${esc(q.question)}${q.answer ? `<br><span class="og-note">Your answer: ${esc(q.answer)}</span>` : ''}</p>`).join('')}
      ${open ? `<div class="og-acts"><a class="btn primary" href="challenge.html?ch=${encodeURIComponent(ref)}#cqa" target="_blank" rel="noopener">Answer in the Bid Room</a></div>` : ''}</section>`;
  }
  function bidsHtml(c, cands, props, nameOf, ref) {
    if (stepOf(c.status) < 3) return '';
    const kOf = id => cands.find(k => k.id === id);
    const canCompare = ['receiving', 'selecting', 'negotiating'].includes(c.status) && props.some(p => p.status === 'submitted');
    if (!props.length && !cands.some(k => [].concat(k.invitations || []).some(i => i.sent_at))) return '';
    return `<section class="card panel og-sec" id="og-bids" style="margin-top:12px;scroll-margin-top:110px">
      <h3>Bids ${props.length ? pill(props.length + ' in') : ''}</h3>
      ${props.length ? `<table class="og-tbl og-bids"><tr><th>Solver</th><th>Price</th><th>Weeks</th><th>AI score</th><th>Status</th></tr>${props.map(p => { const k = kOf(p.candidate_id); return `<tr><td><b>${esc(k ? nameOf(k) : 'Solver')}</b>${p.ai_strengths ? `<br><span class="og-note">+ ${esc(p.ai_strengths)}</span>` : ''}${p.ai_gaps ? `<br><span class="og-note">− ${esc(p.ai_gaps)}</span>` : ''}</td><td>${rm(p.cost_rm)}${p.counter_price ? `<br><span class="og-note">counter ${rm(p.counter_price)} · ${esc(words(p.counter_status || 'pending'))}</span>` : ''}</td><td data-k="Weeks">${esc(p.weeks ?? '–')}</td><td data-k="AI score">${p.ai_score ?? '–'}</td><td>${pill(p.status, p.status === 'selected' ? 'ok' : p.status === 'withdrawn' || p.status === 'not_selected' ? 'bad' : '')}</td></tr>`; }).join('')}</table>`
        : '<p class="og-note">No bids yet. Invited solvers bid from the link in their email.</p>'}
      ${c.compare_summary ? `<div class="og-sec"><b>The Proposal Analyst's comparison</b><p style="white-space:pre-wrap">${esc(c.compare_summary)}</p></div>` : ''}
      <div class="og-acts">${canCompare ? '<button class="btn primary" data-step="compare">Compare bids</button>' : ''}
        <a class="btn ghost" href="challenge.html?ch=${encodeURIComponent(ref)}" target="_blank" rel="noopener">Open the Bid Room to counter or select</a>
        <a class="btn ghost" href="live.html?ch=${encodeURIComponent(ref)}" target="_blank" rel="noopener">Live agent view</a></div>
      <div class="og-note">Only you can pick a solver. <details class="og-tip"><summary aria-label="More about this">?</summary>You pick in the Bid Room, with two taps. Then the Project Planner writes the milestones.</details></div>
    </section>`;
  }
  /* ---- the Open route: nobody fits, so students get the problem ---- */
  const WEAK = 60;   // same number as in the Jira comment (jira_notify.ts)
  const OPEN_FLOW = [['Draft'], ['Brief'], ['Find solvers'], ['Plan'], ['Open to students'], ['Entries'], ['AI jury'], ['Your decision']];
  const plus = n => { const x = new Date(Date.now() + n * 864e5); return new Date(x - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  async function openData(c, brief, cands, props, plan, prog, jira) {
    const best = Math.max(0, ...cands.map(k => k.score || 0));
    const o = { plan, prog, jira: jira && jira.issue_key, best, suits: !brief || (brief.track_open ?? 50) >= 50, weak: c.status === 'shortlisted' && best < WEAK, subs: [], teams: 0, busy: !prog && !!plan && plan.status === 'generating',
      can: !!brief && ['briefed', 'shortlisted', 'invited', 'receiving'].includes(c.status) && !props.some(p => p.status === 'submitted') };
    if (!prog) return o;
    const [subs, teams] = await Promise.all([
      soft(db().from('submissions').select('id,title,status,submitted_at,teams(team_name),scores(source,total,recommendation,judged_at)').eq('program_id', prog.id).order('submitted_at', { ascending: true }).limit(200)),
      soft(db().from('teams').select('id').eq('program_id', prog.id).neq('status', 'withdrawn')),
    ]);
    const last = (s, from) => (s.scores || []).filter(x => x.source === from).sort((a, b) => a.judged_at < b.judged_at ? 1 : -1)[0] || null;
    o.teams = teams.length;
    o.subs = subs.map(s => ({ ...s, ai: last(s, 'ai'), final: last(s, 'human') })).sort((a, b) => (b.ai ? b.ai.total : -1) - (a.ai ? a.ai.total : -1));
    Object.entries(S.jury.waiting).forEach(([id, w]) => { const s = o.subs.find(x => x.id === id); if (s && (s.ai && s.ai.judged_at !== w.since || Date.now() - w.at > 240000)) { if (!s.ai) S.jury.late = id; delete S.jury.waiting[id]; } });
    o.busy = o.subs.some(s => S.jury.waiting[s.id]);
    return o;
  }
  function openHtml(c, o, brief) {
    const sec = (title, tag, body) => `<section class="card panel og-sec" id="og-open" style="margin-top:12px;scroll-margin-top:110px"><h3>${title} ${tag}</h3>${body}<p class="og-msg" id="og-o-msg"></p></section>`;
    const back = o.jira ? ` Their results come back here and to ${esc(o.jira)}.` : ' Their results come back here.';
    if (o.prog) {
      const g = o.prog, unread = o.subs.filter(s => !s.ai && !S.jury.waiting[s.id]);
      return sec('Student hackathon', pill(g.status, g.status === 'open' ? 'ok' : ''), `
        <p><b>${esc(g.name)}</b></p>
        <dl class="og-kv"><dt>Shown as</dt><dd>${esc(g.host_org || '–')}</dd><dt>Sign-ups close</dt><dd>${day(g.deadline_registration)}</dd><dt>Entries close</dt><dd>${day(g.deadline_submission)}</dd><dt>Prize</dt><dd>${rm(g.prize_pool_rm)}</dd><dt>Teams</dt><dd>${o.teams}</dd></dl>
        ${o.subs.length ? `<div class="og-list">${o.subs.map(s => `<div class="og-row og-entry"><div><b>${esc(s.title)}</b><small>${esc((s.teams && s.teams.team_name) || 'Team')} · ${when(s.submitted_at)}</small></div>
          <div class="og-acts" style="flex:none">${s.final ? pill(`your decision: ${s.final.recommendation || s.status} ${s.final.total}/30`, REC[s.final.recommendation] || 'ok') : s.ai ? pill(`AI jury ${s.ai.total}/30`, REC[s.ai.recommendation]) : S.jury.waiting[s.id] ? '<span class="og-note"><span class="og-spin"></span> the jury is reading</span>' : pill('not read yet')}
            ${s.ai ? `<button class="btn ghost sm" type="button" data-ojury="${s.id}">${s.final ? 'See why' : 'Read and decide'}</button>` : ''}</div></div>`).join('')}</div>`
          : `<p class="og-note">No entry yet. Teams find the hackathon on Discover, sign up and hand in there. Entries appear here by themselves.</p>`}
        ${unread.length ? `<div class="og-acts"><button class="btn primary" type="button" id="og-o-jury">${unread.length === 1 ? `Ask the AI jury about “${esc(unread[0].title)}”` : `Ask the AI jury about ${unread.length} entries`}</button><span class="og-note">Five AI judges score each entry, debate one round and keep the dissent. The decision stays yours.</span></div>` : ''}
        <div class="og-acts"><button class="btn ghost" type="button" id="og-o-page">See what students see</button><button class="btn ghost" type="button" id="og-o-manage">Manage the hackathon</button></div>`);
    }
    if (!o.can) return '';
    const p = o.plan, pl = p && p.draft && p.draft.plan;
    if (p && p.status === 'generating') return sec('Open it to students', pill('writing', 'warn'), `<p class="og-msg"><span class="og-spin"></span> The Program Designer is writing the plan, the milestones and the judging rubric from the text you approved. This page updates by itself.</p>`);
    if (p && p.status === 'ready' && pl && !S.ch.reopen) {
      const d = p.draft, weeks = Math.max(1, Number(pl.duration_weeks) || 4);
      return sec('Open it to students', pill('ready to publish', 'ok'), `
        <form class="og-form" id="og-o-form">
          <label class="field" style="margin:0">Name<input class="text-input" id="og-o-name" maxlength="120" required value="${esc(pl.program_name || '')}"></label>
          <label class="field" style="margin:0">What students read<textarea class="text-input" id="og-o-desc" rows="6" maxlength="4000" required style="height:auto">${esc(pl.description || '')}</textarea></label>
          <div class="two"><label class="field" style="margin:0">Sign-ups close<input class="text-input" type="date" id="og-o-reg" min="${todayIso()}" required value="${plus(21)}"></label>
            <label class="field" style="margin:0">Entries close<input class="text-input" type="date" id="og-o-sub" min="${todayIso()}" required value="${plus(21 + weeks * 7)}"></label>
            <label class="field" style="margin:0">Prize in RM (optional)<input class="text-input" type="number" id="og-o-prize" min="0" step="100"></label></div>
          <label style="display:flex;gap:8px;align-items:center;font-size:13.5px"><input type="checkbox" id="og-o-show"> Show our company name. Without it, students see “A company in ${esc(c.location_state || 'Malaysia')}”.</label>
          <dl class="og-kv"><dt>Teams</dt><dd>${esc(pl.min_team_size || 1)} to ${esc(pl.max_team_size || 5)} people, ${weeks} week${weeks === 1 ? '' : 's'}, ${esc(FMT[pl.format] || 'format not set').toLowerCase()}</dd>
            <dt>Milestones</dt><dd>${(d.milestones || []).map(m => esc(m.title)).join(' · ') || '–'}</dd>
            <dt>Judged on</dt><dd>${(d.rubric || []).map(r => `${esc(words(r.name))} ${esc(r.weight)}%`).join(' · ') || 'innovation · creativity · functionality'}</dd></dl>
          ${(d.warnings || []).length ? `<div class="og-warn"><b>Check these first:</b> the AI wrote money or dates nobody gave it.<ul style="margin:6px 0 0 18px;padding:0">${d.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
          <div class="og-acts"><button class="btn primary" type="submit" id="og-o-go">Publish the hackathon</button><button class="btn ghost" type="button" id="og-o-plan">See the whole plan</button><button class="btn ghost" type="button" id="og-o-again">Change the text</button></div>
          <p class="og-note">Students see it on Discover at once.${back}</p></form>`);
    }
    if (S.ch.opening === c.id) return sec('Open it to students', '', `
        <form class="og-form" id="og-o-text"><label class="field" style="margin:0">What students may read<textarea class="text-input" id="og-o-pub" rows="6" minlength="40" maxlength="500" required style="height:auto">${esc(S.ch.text || '')}</textarea></label>
        <p class="og-note">Everyone can read this, so check it: no names, no secrets. The rest of your problem stays private. The Program Designer gets only this text.</p>
        <div class="og-acts"><button class="btn primary" type="submit">Write the hackathon</button><button class="btn ghost" type="button" id="og-o-no">Cancel</button></div></form>`);
    return sec('Open it to students', o.weak && o.suits ? pill('suggested', 'ok') : '', `
        <p>${o.weak && !o.suits ? `The Router gives the student route only ${brief.track_open} out of 100 for this problem, so try the other ways first. If you open it anyway:` : o.weak ? (o.best ? `Nobody on the shortlist fits well: the best match is ${o.best} out of 100. ` : 'Nobody on IndustryBridge fits this problem. ') + 'Students can take the problem instead.' : 'Students can take the problem as a hackathon, instead of the experts and companies above.'} The agents write the plan and the judging rubric, teams hand in what they built, and an AI jury reads the entries.${back}</p>
        ${p && p.status === 'failed' ? `<p class="og-msg bad">The last plan failed: ${esc(p.error || 'unknown error')}</p>` : ''}
        <div class="og-acts"><button class="btn ${o.weak && o.suits ? 'primary' : 'ghost'}" type="button" id="og-o-open">Open it to students</button><span class="og-note">You check the text before anyone sees it.</span></div>`);
  }
  function wireOpen(c, o) {
    const on = (id, fn) => { const b = $('#' + id); if (b) b.onclick = fn; }, fail = e => { const m = $('#og-o-msg'); if (m) { m.className = 'og-msg bad'; m.textContent = e.message; } };
    const ask = async b => { const was = b.textContent; busy(b, true, 'One moment…');
      try { S.ch.text = S.ch.opening === c.id && S.ch.text || await q(db().rpc('open_text', { p_ch: c.id }), 'Text'); S.ch.opening = c.id; S.ch.reopen = true; await challengeDetail(); $('#og-o-pub').focus(); }
      catch (e) { busy(b, false, was); fail(e); } };
    on('og-o-open', e => ask(e.currentTarget)); on('og-o-again', e => ask(e.currentTarget));
    on('og-o-no', () => { S.ch.opening = S.ch.reopen = null; S.ch.text = ''; challengeDetail(); });
    const t = $('#og-o-text');
    if (t) { $('#og-o-pub').oninput = e => { S.ch.text = e.target.value; };
      t.onsubmit = async e => { e.preventDefault(); const b = $('button[type=submit]', t); busy(b, true, 'Starting…');
        try { await q(db().rpc('open_to_students', { p_ch: c.id, p_text: $('#og-o-pub').value.trim() }), 'Hackathon'); S.ch.opening = S.ch.reopen = null; S.ch.text = ''; toast('The Program Designer is writing the hackathon'); await renderChallenges(); }
        catch (x) { busy(b, false, 'Write the hackathon'); fail(x); } }; }
    const f = $('#og-o-form');
    if (f) f.onsubmit = async e => { e.preventDefault(); const b = $('#og-o-go'), v = id => $('#' + id).value.trim(); busy(b, true, 'Publishing…');
      try {
        await q(db().rpc('open_hackathon', { p_plan: o.plan.id, p_register: v('og-o-reg') || null, p_submit: v('og-o-sub') || null, p_prize: v('og-o-prize') === '' ? null : Math.max(0, Number(v('og-o-prize')) || 0),
          p_name: v('og-o-name'), p_description: v('og-o-desc'), p_show_company: $('#og-o-show').checked }), 'Publish');
        toast('Students can see it on Discover now'); if (IB.refreshPrograms) IB.refreshPrograms(); await renderChallenges(); scrollTo({ top: 0, behavior: 'smooth' });
      } catch (x) { busy(b, false, 'Publish the hackathon'); fail(x); } };
    on('og-o-plan', () => { S.planId = o.plan.id; S.plan = null; go('studio-plan'); });
    on('og-o-page', async e => { const b = e.currentTarget; busy(b, true); if (IB.refreshPrograms) await IB.refreshPrograms(); go('p-' + ((ALL.find(x => x.dbId === o.prog.id) || {}).id || o.prog.id)); busy(b, false); });
    on('og-o-manage', () => { if (IB.staff) IB.staff.mgCur = o.prog.id; go('studio-manage'); });
    on('og-o-jury', async e => { busy(e.currentTarget, true, 'Asking…');
      try { for (const s of o.subs.filter(x => !x.ai && !S.jury.waiting[x.id])) { await q(db().rpc('request_jury', { p_submission: s.id }), 'AI jury'); S.jury.waiting[s.id] = { since: null, at: Date.now() }; } await challengeDetail(); }
      catch (x) { await challengeDetail(); fail(x); } });
    document.querySelectorAll('[data-ojury]').forEach(b => b.onclick = () => { S.jury.prog = o.prog.id; S.jury.open = b.dataset.ojury; go('jury'); });
    if (o.subs.some(s => s.id === S.jury.late)) { S.jury.late = null; fail(new Error('The jury has not answered yet. It may be busy: try again in a few minutes.')); }
  }
  function engHtml(g) {
    const ms = Array.isArray(g.milestones) ? g.milestones : [];
    return `<section class="card panel og-sec" id="og-eng" style="margin-top:12px;scroll-margin-top:110px">
      <h3>Project <span id="og-pj-now">${pill(g.status, g.status === 'active' ? 'ok' : '')}</span></h3>
      <p><b>${esc(g.solver_name || '')}</b> · ${esc(g.agreement_type || '')} · ${day(g.start_date)} to ${day(g.end_date)}</p>
      <div id="og-project">${ms.length ? `<ol style="margin:0;padding-left:18px;font-size:13.5px">${ms.map(m => `<li>${typeof m === 'string' ? esc(m) : `${m.week ? `<b>Week ${esc(m.week)}</b> · ` : ''}${esc(m.title || m.name || '')}${m.description ? `<br><span class="og-note">${esc(m.description)}</span>` : ''}`}</li>`).join('')}</ol>` : '<p class="og-note">The Project Planner is writing the milestones.</p>'}</div>
    </section>`;
  }
  function wireDetail(c, cands) {
    const main = $('#og-ch-main'), msg = () => $('#og-c-msg');
    if (S.onChallenge) S.onChallenge(c, main, cands);   // the price talks (host-tools.js), the partner hunt (hunt.js)
    const fail = (e, b) => {   // next to the button that was pressed: the top of this long page is out of sight
      const row = b && !b.dataset.next && b.closest('.og-acts'), again = $('#og-next-go');
      if (b) delete b.dataset.next;
      if (again) again.disabled = false;
      let m = row ? row.nextElementSibling : msg();
      if (row && !(m && m.matches('.og-err'))) { m = document.createElement('p'); m.setAttribute('role', 'alert'); row.after(m); }
      if (m) { m.className = 'og-msg bad' + (row ? ' og-err' : ''); m.textContent = e.message; } };
    main.querySelectorAll('input[name="og-track"]').forEach(r => r.onchange = () => { S.ch.ticks = { track: r.value }; challengeDetail(); });
    main.querySelectorAll('[data-tick]').forEach(t => t.onchange = () => { S.ch.ticks[t.dataset.tick] = t.checked; });
    main.querySelectorAll('[data-step]').forEach(b => b.onclick = async () => {
      const step = b.dataset.step, label = b.textContent;
      busy(b, true, 'Starting…');
      try {
        if (step === 'brief') await q(db().rpc('challenge_brief', { p_ch: c.id }), 'Brief');
        if (step === 'scout') await q(db().rpc('challenge_scout', { p_ch: c.id }), 'Find solvers');
        if (step === 'compare') await q(db().rpc('challenge_compare', { p_ch: c.id }), 'Compare');
        if (step === 'invite') {
          const track = (main.querySelector('input[name="og-track"]:checked') || {}).value || 'research';
          const type = track === 'research' ? 'expert' : 'partner';
          const picks = cands.filter(k => k.solver_type === type && S.ch.ticks[k.id] && !([].concat(k.invitations || [])[0] || {}).sent_at).map(k => k.id);
          if (!picks.length) throw new Error('Tick someone first.');
          const n = await q(db().rpc('challenge_invite', { p_ch: c.id, p_track: track, p_candidates: picks }), 'Invite');
          S.ch.ticks = { track };
          toast(`${n} invitation${n === 1 ? '' : 's'} going out after the Guardian check`);
        }
        await renderChallenges();
      } catch (e) { busy(b, false, label); fail(e, b); }
    });
  }

  // first paint if the page opened straight on one of these views
  if (ME && RENDER[document.body.dataset.view]) { if (oldGrid) oldGrid.hidden = true; RENDER[document.body.dataset.view](); }
})();
