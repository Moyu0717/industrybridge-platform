/* IndustryBridge · two more tools for the company and organiser pages.
 *   Design & publish   the AI poster: five agents write the words and choose the backgrounds (posters, request_poster). Dates and
 *                      prize come from the program, never from a model. The organiser chooses and approves in poster/preview.html.
 *   My challenges      let the agents talk price (start_negotiation). The company's target and ceiling stay in procurement_limits,
 *                      which only the owner can read; the rounds show on the Price talks page.
 */
(() => {
  if (!window.IB || !IB.desk || !IB.organiser) return;
  const { db, q, soft, rm, empty, badge, busy, say, leave } = IB.desk;
  const D = IB.organiser.design;

  // ---------- draw a poster from its row ----------
  let kit = null;   // the templates are only loaded when a poster is on the page
  const tools = () => (kit ??= Promise.all([import('./poster/templates.js'), import('./poster/backgrounds.js')]).then(([t, b]) => {
    document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${t.POSTER_FONTS_URL}"><style>${t.POSTER_CSS}</style>`);
    return { render: t.renderPoster, background: b.background };
  }));
  const usable = p => (p.drafts || []).filter(d => d.qa && d.qa.ok && (d.kind === 'code' || d.plain !== false));
  async function draw(el, p, format) {
    const { render, background } = await tools(), b = p.brief || {}, d = (p.drafts || [])[p.chosen] || usable(p)[0];
    const image = !d ? null : d.kind === 'code' ? background(d.style, b.palette, d.seed) : p.image_url || d.url;
    el.innerHTML = render({ ...b, image, drawn: !!d && d.kind === 'code', facts: (p.layers || {}).facts || {} }, { template: p.template || b.template || 'editorial', format });
  }
  IB.poster = { draw };

  // ---------- Design & publish: the poster card ----------
  const css = document.createElement('style');
  css.textContent = `
#ai-poster{margin-top:16px}.ap-grid{display:grid;grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:20px;align-items:start}
.ap-grid .ibp{border-radius:10px;border:1px solid var(--line)}.ap-side{display:grid;gap:12px;align-content:start}.ap-side p{margin:0;font-size:13.5px}
@media (max-width:640px){.ap-grid{grid-template-columns:minmax(0,1fr)}}
.pt-row{display:flex;gap:12px;flex-wrap:wrap;align-items:end}.pt-row .field{flex:1 1 150px}`;
  document.head.appendChild(css);
  const card = document.createElement('div'); card.className = 'card panel'; card.id = 'ai-poster'; card.hidden = true;
  $('#view-studio-design .design-grid').after(card);
  let timer = null, seen = 0;
  const rest = () => { clearTimeout(timer); timer = null; };

  async function posterCard() {
    rest();
    const id = D.id, n = ++seen;
    if (!id) { card.hidden = true; return; }
    const rows = await soft(db().from('posters').select('*').eq('program_id', id).order('created_at', { ascending: false }).limit(1), null);
    if (n !== seen || D.id !== id) return;
    const p = rows && rows[0];
    card.hidden = false;
    const ask = label => `<form class="st-form" id="ap-form" novalidate><div class="field"><label for="ap-wish">What should it look like? <small class="muted">(optional)</small></label>
        <input class="text-input" id="ap-wish" maxlength="300" placeholder="e.g. batik colours, calm, for first-year students"></div>
        <p class="st-msg" id="ap-msg" role="status"></p><div class="bm-actions"><button class="btn ${p && p.status !== 'failed' ? 'ghost' : 'primary'}" type="submit">${label}</button></div></form>`;
    const top = (t, b) => `<div class="panel-title" style="justify-content:space-between;margin-bottom:10px"><span>Poster by the agents</span>${t ? badge(t, b) : ''}</div>`;
    if (!p || p.status === 'failed') {
      card.innerHTML = top() + `<p class="muted" style="margin:0 0 12px;font-size:13.5px">${p ? 'The last poster could not be made. Try again.' : 'The agents write the headline and draw backgrounds. The dates and the prize come from your details on this page. You choose the design and approve it.'}</p>${ask('Make a poster')}`;
    } else if (p.status === 'generating') {
      card.innerHTML = top('Working', 'warn') + `<p class="og-msg"><span class="og-spin"></span> ${p.step === 'brief' ? 'The art director is writing the headline.' : p.step === 'final' ? 'Drawing your background in full quality.' : 'Drawing backgrounds and checking them for stray text.'} This card updates by itself.</p>`;
      timer = setTimeout(() => { if (document.body.dataset.view === 'studio-design') posterCard(); }, 4000);
    } else {
      const ok = p.status === 'approved', look = `poster/preview.html?poster=${p.id}`;
      const text = ok ? 'This poster is on your competition page. A new one takes its place after you approve it.' : p.chosen == null ? `${usable(p).length} backgrounds and 5 layouts are ready. Choose one, then approve it. Nobody else sees it before that.` : 'You chose this design. Approve it to put it on your competition page.';
      card.innerHTML = top(ok ? 'Approved' : 'Ready to choose', ok ? 'ok' : 'accent') + `<div class="ap-grid"><div id="ap-show"></div><div class="ap-side"><p>${text}</p>
        <div class="bm-actions"><a class="btn primary" href="${look}">${ok ? 'Open the poster' : 'Choose and approve'}</a></div>
        <p class="bm-note">Changed the dates or the prize since? Make a new poster, so it shows the new ones.</p>${ask('Make a new one')}</div></div>`;
      draw($('#ap-show'), p).catch(e => { $('#ap-show').innerHTML = empty('The preview could not be drawn.'); console.warn(e); });
    }
    const f = $('#ap-form'); if (!f) return;
    f.addEventListener('submit', async e => {
      e.preventDefault(); const b = e.submitter || $('[type=submit]', f); busy(b, true);
      try { await q(db().rpc('request_poster', { p_program: id, p_wishes: $('#ap-wish').value.trim() || null })); posterCard(); }
      catch (x) { say('#ap-msg', x.message, 'bad'); busy(b, false); }
    });
  }
  const design0 = renderDesign;
  let shown = null;
  renderDesign = function () { design0(); if (document.body.dataset.view === 'studio-design' && ME && (D.id !== shown || card.hidden)) { shown = D.id; posterCard(); } };
  IB.desk.draw['studio-design'] = () => { shown = null; leave['studio-design'] = () => { rest(); shown = null; }; };

  // ---------- My challenges: let the agents talk price ----------
  const OPEN = ['invited', 'receiving', 'comparing', 'selecting', 'negotiating'];
  IB.organiser.onChallenge = async function (c, main) {
    if (!OPEN.includes(c.status)) return;
    const [lim, off] = await Promise.all([
      soft(db().from('procurement_limits').select('target_rm,max_rm').eq('challenge_id', c.id).maybeSingle(), null),
      soft(db().from('offers').select('id,status,price_rm').eq('challenge_id', c.id).limit(200))]);
    if (IB.organiser.ch.id !== c.id || $('#pt-card')) return;
    const l = lim || {}, deal = off.find(o => o.status === 'accepted'), box = document.createElement('section');
    box.className = 'card panel og-sec'; box.id = 'pt-card'; box.style.marginTop = '12px';
    const go1 = '<button class="btn ghost" type="button" id="pt-open">Open the price talks</button>';
    box.innerHTML = `<h3>Let the agents talk price ${deal ? badge('deal at ' + rm(deal.price_rm), 'ok') : off.length ? badge(`${off.length} offer${off.length === 1 ? '' : 's'}`, 'accent') : ''}</h3>
      <p class="og-note">Your agent bargains with the agents of the solvers on this list, up to 3 rounds each. Solvers without an agent keep bidding by hand. No agent can accept: a person does that.</p>
      ${deal ? `<div class="og-acts">${go1}</div>` : `<form id="pt-form" class="st-form" novalidate><div class="pt-row"><div class="field"><label for="pt-want">Price you want (RM)</label><input class="text-input" id="pt-want" type="number" min="1" step="500" value="${l.target_rm ? Number(l.target_rm) : ''}" placeholder="${c.market_low ? Number(c.market_low) : ''}"></div>
        <div class="field"><label for="pt-max">Most you would pay (RM)</label><input class="text-input" id="pt-max" type="number" min="1" step="500" value="${l.max_rm ? Number(l.max_rm) : ''}" placeholder="${c.market_high ? Number(c.market_high) : ''}"></div></div>
        <p class="og-note">Only you can read these two numbers. The solvers never see them.</p><p class="st-msg" id="pt-msg" role="status"></p>
        <div class="og-acts"><button class="btn primary" type="submit">${off.length ? 'Start another round of talks' : 'Start the price talks'}</button>${off.length ? go1 : ''}</div></form>`}`;
    const bids = $('.og-bids', main), after = bids && bids.closest('section');
    after ? after.before(box) : main.appendChild(box);
    const open = () => { IB.solver.challenge = c.id; go('offers'); };
    const o = $('#pt-open'); if (o) o.onclick = open;
    const f = $('#pt-form'); if (!f) return;
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const num = id => { const v = $('#' + id).value.trim(); return v === '' ? null : Number(v); }, want = num('pt-want'), max = num('pt-max'), b = e.submitter || $('[type=submit]', f);
      if ([want, max].some(v => v !== null && !(v > 0))) { say('#pt-msg', 'Enter prices above zero, or leave them empty.', 'bad'); return; }
      if (want && max && max < want) { say('#pt-msg', 'The most you would pay cannot be below the price you want.', 'bad'); return; }
      busy(b, true);
      try { await q(db().rpc('start_negotiation', { p_ch: c.id, p_target_rm: want, p_max_rm: max })); toast('The agents are talking. Offers show as they come in.'); open(); }
      catch (x) { say('#pt-msg', x.message, 'bad'); busy(b, false); }
    });
  };
})();
