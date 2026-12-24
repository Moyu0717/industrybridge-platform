/* IndustryBridge · the "Government funding" card in My challenges (PLAN.md 8.10). Loaded after host-tools.js.
 *   One short form about the company (save_funding_facts), then every Malaysian scheme we know is checked against the problem
 *   and the solver. The rules are code, in supabase/functions/_shared/funding.js: the server's Funding Writer reads the same file.
 *   "Write a draft" asks that agent for a first version of the application (request_funding_draft). The company copies it into
 *   the official form. Nothing here sends anything to an agency, and nothing in this file calls an AI model.
 */
(() => {
  if (typeof MEETUP !== 'undefined' && MEETUP) return;
  if (!window.IB || !IB.organiser || !IB.desk) return;
  const { db, notYet, q, rm, badge, busy, say, day } = IB.desk;
  const SHOWN = ['shortlisted', 'invited', 'receiving', 'comparing', 'selecting', 'negotiating', 'engaged'], WEAK = 60;   // WEAK: as in organiser.js, below it the page offers the student hackathon
  const rules = import('./supabase/functions/_shared/funding.js').catch(e => { console.warn('funding rules', e); return null; });
  const st = { ch: null, pick: null, edit: false, open: new Set(), timer: null };
  const about = n => rm(Math.round(n / 100) * 100);

  const css = document.createElement('style');
  css.textContent = `
.fd-pick{align-items:flex-start}.fd-pick>div:last-child{text-align:right;flex:0 1 52%}.fd-pick.on{border-color:var(--accent);background:var(--accent-soft)}
.fd-s{border:1px solid var(--line);border-radius:10px;background:var(--bg)}.fd-s>summary{list-style:none;cursor:pointer;padding:12px 14px;display:flex;gap:12px;justify-content:space-between;align-items:flex-start}
.fd-s>summary::-webkit-details-marker{display:none}.fd-s>summary>div:first-child{min-width:0}.fd-s>summary b{display:block;font-size:13.5px}.fd-s>summary small{display:block;color:var(--muted);font-size:12px;margin-top:2px}
.fd-s>summary .fd-m{color:var(--fg);font-size:13px;margin-top:4px}.fd-s>summary .badge{flex:none}.fd-s[open]>summary{border-bottom:1px solid var(--line)}
.fd-b{padding:12px 14px;display:grid;gap:10px;font-size:13px}.fd-b p{margin:0}.fd-b h4{margin:0 0 4px;font-size:12.5px}.fd-b ul,.fd-no{list-style:disc;margin:0;padding-left:18px;display:grid;gap:4px}.fd-b li::marker,.fd-no li::marker{color:var(--muted)}#fd-form .two{grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}.fd-b .og-acts{margin-top:2px}
.fd-sub{font-size:12.5px;font-weight:600;margin:6px 0 0}.fd-ticks{display:grid;gap:8px;font-size:13px}.fd-ticks label{display:flex;gap:8px;align-items:flex-start}.fd-ticks input{margin-top:2px}
.fd-change{padding:0;font-size:inherit;display:inline}
@media (max-width:640px){.fd-pick{flex-wrap:wrap}.fd-pick>div:last-child{text-align:left;flex:1 0 100%}.fd-s>summary{flex-wrap:wrap}.fd-s>summary>div:first-child{flex:1 0 100%}}`;
  document.head.appendChild(css);

  const soft = async (p, d) => { try { return (await q(p)) ?? d; } catch (e) { console.warn(e.message); return d; } };
  const before = IB.organiser.onChallenge;
  IB.organiser.onChallenge = async (c, main, cands) => { await Promise.all([before && before(c, main, cands), card(c, main).catch(e => console.warn('funding', e))]); };

  async function card(c, main) {
    clearTimeout(st.timer);
    if (st.ch !== c.id) Object.assign(st, { ch: c.id, pick: null, edit: false, open: new Set() });
    if (!SHOWN.includes(c.status) || c.selected_track === 'open') return;
    const F = await rules; if (!F) return;
    const { data: own, error } = await db().from('funding_facts').select('facts').eq('challenge_id', c.id).maybeSingle();
    if (error) { if (!notYet(error)) console.warn(error.message); return; }   // the site can be newer than the database
    const [brief, bids, list, drafts, last] = await Promise.all([
      soft(db().from('challenge_briefs').select('*').eq('challenge_id', c.id).maybeSingle(), null),
      soft(db().from('proposals').select('id,cost_rm,weeks,status,candidate_id').eq('challenge_id', c.id).in('status', ['submitted', 'selected', 'not_selected']).order('submitted_at', { ascending: true }), []),
      soft(db().from('candidates').select('id,solver_type,score,experts(name),partners(company)').eq('challenge_id', c.id), []),
      soft(db().from('funding_drafts').select('id,proposal_id,scheme,status,error,draft,created_at').eq('challenge_id', c.id).order('created_at', { ascending: false }).limit(20), []),
      own ? null : soft(db().from('funding_facts').select('facts').eq('saved_by', IB.desk.meId()).order('updated_at', { ascending: false }).limit(1), [])]);
    if (IB.organiser.ch.id !== c.id || !main.isConnected || !brief) return;
    if (!bids.length && !(Math.max(0, ...list.map(k => k.score || 0)) >= WEAK)) return;   // nobody fits: students get it, and no scheme pays for that
    const box = document.createElement('section');
    box.className = 'card panel og-sec'; box.id = 'fd-card'; box.style.marginTop = '12px';
    box.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.fd; if (k) st.open[e.target.open ? 'add' : 'delete'](k); }, true);   // what is open stays open when the card is drawn again
    const d = { c, F, brief, drafts, facts: own ? F.cleanFacts(own.facts) : null, prefill: own ? own.facts : (last && last[0] || {}).facts || null, solvers: solvers(c, bids, list) };
    if (!d.solvers.length) return;
    const old = $('#fd-card'), rows = $('.og-bids', main), after = rows && c.status !== 'engaged' && rows.closest('section');
    if (old) old.remove();
    after ? after.after(box) : main.appendChild(box);
    paint(box, d);
  }

  /** Who could do the work: the bids; before any bid, one line for each route at the middle of the usual price. */
  function solvers(c, bids, list) {
    const live = bids.filter(b => c.selected_proposal_id ? b.id === c.selected_proposal_id : b.status === 'submitted');
    if (live.length) return live.map(b => { const k = list.find(x => x.id === b.candidate_id) || {};
      return { id: b.id, bid: true, type: k.solver_type === 'expert' ? 'expert' : 'partner', name: (k.experts && k.experts.name) || (k.partners && k.partners.company) || 'Solver', cost: Number(b.cost_rm), weeks: b.weeks }; });
    const mid = Math.round((Number(c.market_low) + Number(c.market_high)) / 2000) * 1000;
    if (c.status === 'engaged' || !(mid > 0)) return [];
    return [['expert', 'A university expert'], ['partner', 'A solution company']].filter(([t]) => list.some(k => k.solver_type === t)).map(([type, name]) => ({ id: type, bid: false, type, name, cost: mid, weeks: null }));
  }

  const li = a => `<ul>${a.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
  const old = F => (Date.parse(F.todayMY()) - Date.parse(F.CHECKED)) / 864e5 > F.OLD_AFTER;

  function paint(box, d) {
    const { F, c } = d, form = st.edit || !d.facts;
    const intro = '<div class="og-note">A grant may pay part of this. Check before you sign. <details class="og-tip"><summary aria-label="More about this">?</summary>A grant may not pay for work done before its own agreement.</details></div>';
    if (form) {
      box.innerHTML = `<h3>Government funding</h3>${intro}${st.edit ? formHtml(d) : '<div class="og-acts"><button class="btn primary" type="button" id="fd-start">See what you could get</button><span class="og-note">A few questions about your company. Only you and the admins see the answers.</span></div>'}`;
      const b = $('#fd-start', box); if (b) b.onclick = () => { st.edit = true; paint(box, d); $('select', box).focus(); };
      if (st.edit) wireForm(box, d);
      return;
    }
    const all = d.solvers.map(s => ({ s, rows: F.checkFunding({ facts: d.facts, brief: d.brief, challenge: c, solver: s }) }));
    const now = all.find(x => x.s.id === st.pick) || all[0], rows = now.rows, can = rows.filter(r => r.verdict !== 'no'), open = can.filter(r => ['open', 'ask'].includes(r.window.state)), wait = can.filter(r => !open.includes(r) && r.verdict === 'fits'), rest = can.filter(r => !open.includes(r) && !wait.includes(r)), no = rows.filter(r => r.verdict === 'no'), sure = open.filter(r => r.window.state === 'open').length;
    const f = d.facts, L = (list, id) => list.find(x => x.id === id).label;
    box.innerHTML = `<h3>Government funding ${sure ? badge(`${sure} open now`, 'ok') : can.length ? badge(open.length ? 'ask for the dates' : 'none open now') : badge('nothing fits', 'warn')}</h3>${intro}
      <p class="og-note">Your company: ${F.companySize(f)} ${f.sector === 'manufacturing' ? 'manufacturer' : 'service company'}, ${f.staff} people, ${f.years} years. Sales: ${esc(L(F.SALES, f.sales))}. The solution: ${esc(L(F.STAGES, f.stage).toLowerCase())}. <button class="link-btn fd-change" type="button" id="fd-edit">Change</button></p>
      ${all.length > 1 ? `<p class="fd-sub" id="fd-who">Who would do the work? The money changes with the solver.</p><div class="og-list" role="group" aria-labelledby="fd-who">${all.map(x => pickHtml(F, x, x === now)).join('')}</div>`
        : `<p><b>${esc(now.s.name)}</b>, ${now.s.bid ? rm(now.s.cost) : 'usual price about ' + rm(now.s.cost)}${now.s.weeks ? `, ${now.s.weeks} weeks` : ''}</p>`}
      ${open.length ? `<p class="fd-sub">${sure === open.length ? 'Open now' : 'Open now, or ask for the dates'}</p><div class="og-list">${open.map(r => schemeHtml(d, now.s, r)).join('')}</div>` : ''}
      ${wait.length ? `<p class="fd-sub">Not open now</p><div class="og-list">${wait.map(r => schemeHtml(d, now.s, r)).join('')}</div>` : ''}
      ${rest.length ? `<details data-fd="rest" ${st.open.has('rest') ? 'open' : ''}><summary class="og-note" style="cursor:pointer">${rest.length} more to keep in mind: not open, and something to find out first</summary><div class="og-list" style="margin-top:8px">${rest.map(r => schemeHtml(d, now.s, r)).join('')}</div></details>` : ''}
      ${no.length ? `<details data-fd="no" ${st.open.has('no') ? 'open' : ''}><summary class="og-note" style="cursor:pointer">${no.length} more that ${no.length === 1 ? 'does' : 'do'} not fit, and why</summary><ul class="og-note fd-no" style="margin-top:8px">${no.map(r => `<li><b>${esc(r.scheme.name)}</b>: ${esc(r.not[0])}</li>`).join('')}</ul></details>` : ''}
      ${d.drafts.map(x => draftHtml(d, x)).join('')}
      <p class="og-msg" id="fd-msg" role="status"></p>
      <p class="og-note">Rules read on the official pages on ${day(F.CHECKED)}${old(F) ? '. <b>That is a while ago: they may have changed.</b>' : ''}. This is a first check, not a promise: the agency decides. IndustryBridge sends nothing to an agency.</p>`;
    wire(box, d, now.s);
  }

  function pickHtml(F, { s, rows }, on) {
    const best = F.bestGrant(rows), tax = rows.find(r => r.verdict !== 'no' && r.money.deduct);
    const text = best ? `<b>up to ${about(best.money.grant)}</b><small>${esc(best.scheme.name)}${best.window.state === 'open' || best.window.state === 'ask' ? '' : ', when it opens again'}</small>` : tax ? `<b>a tax deduction</b><small>${esc(tax.scheme.name)}</small>` : '<small>no grant found</small>';
    return `<button type="button" class="og-row fd-pick ${on ? 'on' : ''}" data-pick="${esc(s.id)}" aria-pressed="${on}"><div><b>${esc(s.name)}</b><small>${s.bid ? '' : 'usual price about '}${rm(s.cost)}${s.weeks ? ` · ${s.weeks} weeks` : ''}</small></div><div>${text}</div></button>`;
  }

  function moneyLine(r) {
    const m = r.money;
    return m.grant != null ? `${m.guess ? 'Up to' : 'About'} ${about(m.grant)} from the scheme, ${m.guess ? 'at least ' : ''}${about(m.own)} from you.` : m.note.split('. ')[0].replace(/\.?$/, '.');
  }
  function schemeHtml(d, s, r) {
    const x = r.scheme, id = `${x.id}`, busyNow = d.drafts.some(y => y.status === 'writing'), has = d.drafts.some(y => y.scheme === x.id && y.proposal_id === s.id && y.status !== 'failed');
    return `<details class="fd-s" data-fd="${id}" ${st.open.has(id) ? 'open' : ''}><summary><div><b>${esc(x.name)}</b><small>${esc(x.agency)} · ${esc(r.window.text)}</small><small class="fd-m">${esc(moneyLine(r))}</small></div>${r.verdict === 'fits' ? badge('looks like a fit', 'ok') : badge('check first', 'warn')}</summary>
      <div class="fd-b"><p>${esc(x.pays)} ${esc(r.money.grant != null ? r.money.note : r.money.note.split('. ').slice(1).join('. '))}${r.window.note ? ' ' + esc(r.window.note) : ''}</p>
        ${r.ask.length ? `<div><h4>Find out first</h4>${li(r.ask)}</div>` : ''}
        ${r.why.length ? `<div><h4>What speaks for it</h4>${li(r.why)}</div>` : ''}
        ${x.todo.length ? `<div><h4>Before you apply</h4>${li(x.todo)}</div>` : ''}
        <div class="og-acts">${x.draft && s.bid ? `<button class="btn ${has ? 'ghost' : 'primary'}" type="button" data-draft="${x.id}" ${busyNow ? 'disabled' : ''}>${has ? 'Write a new draft' : 'Write a draft application'}</button>` : ''}
          <a class="btn ghost" href="${esc(x.apply)}" target="_blank" rel="noopener">Open ${esc(x.applyText)}</a>${x.url !== x.apply ? `<a class="og-note" href="${esc(x.url)}" target="_blank" rel="noopener">Read the rules</a>` : ''}
          ${x.draft && !s.bid ? '<span class="og-note">A draft can be written once a bid is in.</span>' : ''}</div></div></details>`;
  }

  function draftHtml(d, x) {
    const s = d.solvers.find(y => y.id === x.proposal_id), scheme = d.F.schemeOf(x.scheme), name = scheme ? scheme.name : x.scheme;
    if (x.status === 'writing') return `<p class="og-msg"><span class="og-spin"></span> The Funding Writer is writing the draft for ${esc(name)}.</p>`;
    if (x.status === 'failed') return x === d.drafts[0] ? `<p class="og-msg bad">No draft for ${esc(name)}. ${esc(x.error || 'Please try again.')}</p>` : '';
    if (!s || d.drafts.find(y => y.scheme === x.scheme && y.proposal_id === x.proposal_id && y.status === 'ready') !== x) return '';   // only the newest for each scheme and bid
    const a = x.draft, id = 'd-' + x.id;
    return `<details class="fd-s" data-fd="${id}" ${st.open.has(id) ? 'open' : ''}><summary><div><b>Draft: ${esc(a.title)}</b><small>${esc(a.scheme)} · with ${esc(a.solver)} · ${day(x.created_at)}</small></div>${badge('draft', 'accent')}</summary>
      <div class="fd-b">
        ${a.sections.map(p => `<div><h4>${esc(p.heading)}</h4><p>${esc(p.text)}</p></div>`).join('')}
        ${a.outputs.length ? `<div><h4>What exists at the end</h4>${li(a.outputs)}</div>` : ''}
        <div><h4>Cost and time</h4><p>${esc(costLine(a))}</p>${a.steps.length ? li(a.steps.map(stepLine)) : ''}</div>
        ${a.questions.length ? `<div class="og-warn"><h4>Still missing</h4>${li(a.questions)}</div>` : ''}
        <div class="og-acts"><button class="btn primary" type="button" data-copy="${x.id}">Copy the draft</button><span class="og-note">Written by the Funding Writer from your brief and this bid. The money and the weeks are not from the AI. Read it before you use it.</span></div>
      </div></details>`;
  }
  const stepLine = m => `${m.week != null ? `Week ${m.week}: ` : ''}${m.title}`;
  const costLine = a => `${rm(a.cost_rm)} in all${a.grant_rm != null ? `. From the scheme: ${a.guess ? 'up to ' : ''}${rm(a.grant_rm)}. From the company: ${a.guess ? 'at least ' : ''}${rm(a.own_rm)}` : ''}${a.weeks ? `. ${a.weeks} weeks` : ''}.`;
  const plainText = a => [a.title, `${a.scheme}, ${a.agency}`, '', ...a.sections.flatMap(p => [p.heading, p.text, '']), ...(a.outputs.length ? ['What exists at the end', ...a.outputs.map(t => '- ' + t), ''] : []), 'Cost and time', costLine(a), ...a.steps.map(m => '- ' + stepLine(m)), '',
    ...(a.questions.length ? ['Still missing', ...a.questions.map(t => '- ' + t), ''] : []), 'Before you apply', ...a.confirm.map(t => '- ' + t), '', `Rules: ${a.url} (read ${day(a.checked)})`].join('\n');

  function wire(box, d, s) {
    $('#fd-edit', box).onclick = () => { st.edit = true; paint(box, d); $('select', box).focus(); };
    $$('[data-pick]', box).forEach(b => b.onclick = () => { st.pick = b.dataset.pick; paint(box, d); $(`[data-pick="${st.pick}"]`, box).focus(); });
    $$('[data-copy]', box).forEach(b => b.onclick = async () => { const a = d.drafts.find(x => x.id === b.dataset.copy).draft;
      try { await navigator.clipboard.writeText(plainText(a)); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy the draft'; }, 2000); } catch (e) { say('#fd-msg', 'Your browser did not allow copying. Select the text by hand.', 'bad'); } });
    $$('[data-draft]', box).forEach(b => b.onclick = async () => {
      busy(b, true, 'Asking…');
      try {
        const id = await q(db().rpc('request_funding_draft', { p_ch: d.c.id, p_scheme: b.dataset.draft, p_proposal: s.id }));
        st.open.delete(b.dataset.draft); st.open.add('d-' + id); await refresh(box, d);
      } catch (x) { busy(b, false, 'Write a draft application'); say('#fd-msg', x.message, 'bad'); }
    });
    if (d.drafts.some(x => x.status === 'writing')) later(box, d);
  }
  const later = (box, d) => { clearTimeout(st.timer); st.timer = setTimeout(() => refresh(box, d), 2500); };
  /** Only this card is drawn again, so the rest of the page keeps its place. */
  async function refresh(box, d) {
    if (!box.isConnected || document.body.dataset.view !== 'challenges') return;
    const was = JSON.stringify(d.drafts.map(x => x.status + x.id));
    d.drafts = await soft(db().from('funding_drafts').select('id,proposal_id,scheme,status,error,draft,created_at').eq('challenge_id', d.c.id).order('created_at', { ascending: false }).limit(20), d.drafts);
    if (!box.isConnected || st.edit) return;
    if (JSON.stringify(d.drafts.map(x => x.status + x.id)) !== was) paint(box, d); else if (d.drafts.some(x => x.status === 'writing')) later(box, d);
  }

  /* ---- the form ---- */
  function formHtml({ F, prefill, brief, c }) {
    const f = prefill || {}, energy = F.topicsOf(brief, c).energy, opts = (list, v) => '<option value="">Choose</option>' + list.map(o => `<option value="${o.id}" ${o.id === v ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
    const tick = (id, text) => `<label><input type="checkbox" id="fd-${id}" ${f[id] ? 'checked' : ''}> <span>${text}</span></label>`;
    return `<form id="fd-form" class="st-form" novalidate>
      <div class="two"><div class="field"><label for="fd-sector">What your company does</label><select class="field-select" id="fd-sector">${opts(F.SECTORS, f.sector)}</select></div>
        <div class="field"><label for="fd-sales">Yearly sales</label><select class="field-select" id="fd-sales">${opts(F.SALES, f.sales)}</select></div>
        <div class="field"><label for="fd-staff">Full-time people</label><input class="text-input" id="fd-staff" type="number" min="0" step="1" inputmode="numeric" value="${f.staff ?? ''}"></div>
        <div class="field"><label for="fd-years">Years in business</label><input class="text-input" id="fd-years" type="number" min="0" step="1" inputmode="numeric" value="${f.years ?? ''}"></div>
        <div class="field"><label for="fd-stage">How far is the solution today?</label><select class="field-select" id="fd-stage">${opts(F.STAGES, prefill && prefill.stage)}</select></div>
        ${energy ? `<div class="field"><label for="fd-kwh">Electricity a month (kWh)</label><input class="text-input" id="fd-kwh" type="number" min="0" step="1000" inputmode="numeric" value="${f.kwh ?? ''}" placeholder="From your bill"></div>` : ''}</div>
      <div class="fd-ticks" role="group" aria-label="Tick what is true">${tick('malaysian', 'At least 51% of the company is Malaysian-owned')}${tick('product', 'The product or service has been on sale for more than a year')}${tick('big_group', 'The company belongs to a listed, foreign or other large group')}${tick('other_grant', 'Another government grant already pays for this project')}</div>
      <p class="st-msg" id="fd-form-msg" role="status"></p>
      <div class="og-acts"><button class="btn primary" type="submit">Check the schemes</button><button class="btn ghost" type="button" id="fd-cancel">Cancel</button></div></form>`;
  }
  function wireForm(box, d) {
    const v = id => { const e = $('#fd-' + id, box); return !e ? null : e.type === 'checkbox' ? e.checked : e.value.trim() === '' ? null : e.value.trim(); };
    $('#fd-cancel', box).onclick = () => { st.edit = false; paint(box, d); };
    $('#fd-form', box).onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(['sector', 'sales', 'staff', 'years', 'stage', 'kwh', 'malaysian', 'product', 'big_group', 'other_grant'].map(k => [k, v(k)])), b = $('[type=submit]', box);
      const missing = ['sector', 'sales', 'staff', 'years', 'stage'].find(k => f[k] == null);
      if (missing) { say('#fd-form-msg', 'Please answer all five questions. “I don\'t know” is fine for the solution.', 'bad'); $('#fd-' + missing, box).focus(); return; }
      if (!d.F.cleanFacts(f)) { say('#fd-form-msg', 'Enter the people and the years as whole numbers.', 'bad'); return; }
      busy(b, true, 'Checking…');
      try { const kept = await q(db().rpc('save_funding_facts', { p_ch: d.c.id, p_facts: { ...f, staff: Number(f.staff), years: Number(f.years), kwh: f.kwh == null ? null : Number(f.kwh) } })); d.facts = d.F.cleanFacts(kept); d.prefill = kept; st.edit = false; paint(box, d); box.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
      catch (x) { busy(b, false, 'Check the schemes'); say('#fd-form-msg', x.message, 'bad'); }
    };
  }
})();
