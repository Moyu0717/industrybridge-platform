/* IndustryBridge · the project after a bid was chosen: its milestones, how it ends, and the stars both sides give.
 *   IBProject.draw(box, { challenge } or { proposal }, side)   fills box, side is 'client' or 'solver'; changed(row) runs after each new picture. Without a sign-in, or before there
 *                                                             is a plan, box stays as the page wrote it.
 *   The solver reports a milestone as delivered; the company accepts it or sends it back, then ends the project; then each side rates.
 * The steps are database functions (engagement_milestone, engagement_close, engagement_rate). Where the server does not have them yet,
 * the plan is shown without buttons.
 */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = v => v ? new Date(v + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const db = () => IB.api.client();
  const SAY = { pending: '', delivered: 'Delivered', done: 'Accepted' }, END = { done: 'Finished', cancelled: 'Cancelled' };
  const css = document.createElement('style');
  css.textContent = `.pj-list{list-style:none;margin:0;padding:0}.pj-list li{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--line);font-size:14px}
.pj-list li>div:first-child{flex:1 1 220px;min-width:0}.pj-list small{display:block;color:var(--muted);font-size:12.5px;margin-top:2px}.pj-tag{font-size:12.5px;font-weight:600}
.pj-acts{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.pj-end{margin-top:12px}.pj-stars button{background:none;border:0;padding:4px;min-width:36px;min-height:36px;font-size:24px;line-height:1;color:var(--muted);cursor:pointer}.pj-stars button.on{color:#b07d1a}.pj-msg{font-size:13px;margin:8px 0 0}`;
  document.head.append(css);

  let has = null;   // asked once: a project that does not exist is "not found" where the function is there
  const steps = () => has ||= db().rpc('engagement_rate', { p_id: '00000000-0000-0000-0000-000000000000', p_stars: 1 }).then(r => !!r.error && r.error.code === 'P0002', () => false);

  async function read(of) {
    const [col, id] = of.proposal ? ['proposal_id', of.proposal] : ['challenge_id', of.challenge];
    const { data } = await db().from('engagements').select('id,status,start_date,end_date,milestones,client_rating,solver_rating').eq(col, id).order('created_at', { ascending: false }).limit(1);
    return data && data[0];
  }
  const list = g => Array.isArray(g.milestones) ? g.milestones.filter(m => m && typeof m === 'object') : [];

  function html(g, side, can) {
    const ms = list(g), live = g.status === 'active', client = side === 'client', open = ms.filter(m => m.status !== 'done').length, mine = client ? g.client_rating : g.solver_rating;
    const acts = m => !can || !live ? '' : !client && m.status === 'pending' ? `<button class="btn primary sm" type="button" data-pj="delivered" data-n="${m.n}">Mark as delivered</button>`
      : client && m.status === 'delivered' ? `<button class="btn primary sm" type="button" data-pj="done" data-n="${m.n}">Accept</button><button class="btn ghost sm" type="button" data-pj="pending" data-n="${m.n}">Send back</button>` : '';
    return `<ol class="pj-list">${ms.map(m => `<li><div><b>${m.week ? `Week ${esc(m.week)} · ` : ''}${esc(m.title)}</b>${m.deliverable || m.due ? `<small>${esc([m.deliverable, m.due && 'due ' + day(m.due)].filter(Boolean).join(' · '))}</small>` : ''}</div>
        <div class="pj-acts">${SAY[m.status] ? `<span class="pj-tag">${SAY[m.status]}</span>` : ''}${acts(m)}</div></li>`).join('')}</ol>
      ${!live ? `<p class="pj-msg"><b>${END[g.status]}${g.end_date ? ' on ' + day(g.end_date) : ''}</b></p>` : !can || !client ? '' : `<div class="pj-acts pj-end">${open ? '' : '<button class="btn primary sm" type="button" data-pj="end">End the project</button>'}<button class="btn ghost sm" type="button" data-pj="cancel">Cancel the project</button></div>`}
      ${!live && can ? `<div class="pj-acts"><span>${mine ? 'Your rating' : `Rate the ${client ? 'solver' : 'company'}`}</span><span class="pj-stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" class="${n <= (mine || 0) ? 'on' : ''}" aria-label="${n} star${n === 1 ? '' : 's'}" aria-pressed="${n === mine}">${n <= (mine || 0) ? '★' : '☆'}</button>`).join('')}</span></div>` : ''}
      <p class="pj-msg" role="alert"></p>`;
  }

  async function draw(box, of, side, changed) {
    if (!box) return;
    let shown = '';
    const paint = async () => {
      const g = await read(of).catch(() => null);
      if (!g || !list(g).length || !box.isConnected) return;
      const next = html(g, side, await steps());
      if (next === shown) return;
      box.innerHTML = next; shown = next;
      if (changed) changed(g);
      const act = (b, fn, args) => async () => {
        if (b.dataset.pj === 'cancel' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to cancel it'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Cancel the project'; } }, 4000); return; }
        box.querySelectorAll('button').forEach(x => { x.disabled = true; });
        const { error } = await db().rpc(fn, { p_id: g.id, ...args }).then(r => r, e => ({ error: e }));
        shown = ''; await paint();
        const m = box.querySelector('[role=alert]'); if (error && m) m.textContent = error.message;
        box.querySelectorAll('button').forEach(x => { x.disabled = false; });
      };
      box.querySelectorAll('[data-pj]').forEach(b => { const s = b.dataset.pj;
        b.onclick = s === 'end' || s === 'cancel' ? act(b, 'engagement_close', { p_status: s === 'end' ? 'done' : 'cancelled' }) : act(b, 'engagement_milestone', { p_n: Number(b.dataset.n), p_status: s }); });
      box.querySelectorAll('[data-star]').forEach(b => { b.onclick = act(b, 'engagement_rate', { p_stars: Number(b.dataset.star) }); });
    };
    await paint();
    // the other side's step shows without a refresh
    const t = setInterval(() => { if (!box.isConnected) return clearInterval(t); if (!document.hidden && !box.querySelector('[data-sure],button:disabled')) paint(); }, 6000);
  }
  window.IBProject = { draw };
})();
