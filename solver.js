/* IndustryBridge · the pages of experts and solution companies, on the database.
 *   Invitations (#bridge-inbox)  every problem a company invited this person to, with what is waiting for a reply.
 *                                my_invitations() returns only the invitations of the profile linked to this account.
 *                                Reading the brief, bidding and answering a counter-offer happen in challenge.html?inv=…
 *   Price talks (#offers)        offers-room.js: the rounds between the agents; only a person can accept.
 *   My agent (#my-agent)         offers-room.js: lowest price, topics, pause. Every role can open it.
 */
(() => {
  if (!window.IB || !IB.desk) return;
  const { db, q, soft, day, rm, empty, badge, stat, head, page, leave, meId } = IB.desk;
  const V = { list: null };
  IB.solver = V;

  // ---------- where one invitation stands ----------
  // turn: 'you' (something to do), 'them' (the company's turn), 'end'
  function state(x) {
    const p = x.proposal;
    if (x.decision === 'selected') return ['You were chosen', 'ok', 'end', 'Open the project'];
    if (x.decision === 'not_selected') return ['Another bid was chosen', '', 'end', 'Open'];
    if (x.decision === 'withdrawn') return ['You withdrew your bid', '', 'end', 'Open'];
    if (x.counterOpen) return ['Counter-offer to answer', 'warn', 'you', 'Answer the counter-offer'];
    if (p) return ['Bid sent, waiting for the company', 'accent', 'them', 'Open my bid'];
    if (x.response === 'declined') return ['You said no', '', 'end', 'Open'];
    if (x.deadlinePassed) return ['Bidding has closed', '', 'end', 'Open'];
    if (x.response === 'interested') return ['Interested, no bid yet', 'warn', 'you', 'Write my bid'];
    return ['New', 'warn', 'you', 'Open and reply'];
  }
  const TURN = { you: 0, them: 1, end: 2 };

  function row(x) {
    const c = x.challenge || {}, [label, kind, turn, action] = state(x), p = x.proposal;
    const facts = [c.owner, c.budget_band && 'Budget ' + c.budget_band, c.bid_deadline && !x.decision && 'Bids close ' + day(c.bid_deadline)].filter(Boolean).map(esc).join(' · ');
    return `<div class="card panel inv" data-inv="${x.cand_id}">
      <div class="inv-top"><div><span class="muted inv-from">${x.sent_at ? 'Invited ' + day(x.sent_at) : 'Invited'}${c.code ? ' · ' + esc(c.code) : ''}</span>
        <h3 class="panel-title">${esc(c.title || 'A company problem')}</h3><p class="muted inv-facts">${facts}</p></div>${badge(label, kind)}</div>
      ${c.brief_summary ? `<p class="inv-brief">${esc(c.brief_summary)}</p>` : ''}
      ${x.evidence ? `<p class="inv-why"><b>Why you${x.score != null ? ` · match ${x.score} of 100` : ''}</b> ${esc(x.evidence)}</p>` : ''}
      ${p ? `<p class="inv-why"><b>Your bid</b> ${rm(p.cost_rm)}${p.weeks ? ` in ${p.weeks} weeks` : ''}${x.counterOpen ? `. The company asks for ${p.counter_price ? rm(p.counter_price) : 'other terms'}${p.counter_note ? `: “${esc(p.counter_note)}”` : ''}` : ''}</p>` : ''}
      <div class="bm-actions"><a class="btn ${turn === 'you' ? 'primary' : 'ghost'} sm" href="challenge.html?inv=${x.cand_id}">${action}</a>
        ${x.answers ? `<span class="muted" style="font-size:12.5px">${x.answers} answer${x.answers === 1 ? '' : 's'} from the company</span>` : ''}</div></div>`;
  }

  // ---------- the profile this account is linked to ----------
  async function myProfiles() {
    const me = meId(); if (!me) return [];
    const [ex, pa] = await Promise.all([
      soft(db().from('experts').select('id,name,title,university,fields,open_to_industry,hidden').eq('claimed_by', me)),
      soft(db().from('partners').select('id,company,state,services,hidden').eq('claimed_by', me))]);
    return [...ex.map(e => ({ kind: 'expert', id: e.id, name: e.name, sub: [e.title, e.university].filter(Boolean).join(' · '), text: (e.fields || []).join(', '), tags: e.fields || [], hidden: e.hidden, closed: !e.open_to_industry })),
      ...pa.map(p => ({ kind: 'partner', id: p.id, name: p.company, sub: p.state || '', text: p.services, tags: String(p.services || '').split(/[,;]/).map(t => t.trim()).filter(Boolean), hidden: p.hidden }))];
  }
  V.profiles = myProfiles;
  const profileCard = p => `<div class="card panel"><h3 class="panel-title">${esc(p.name)}</h3><p class="muted" style="font-size:13px;margin:2px 0 10px">${esc(p.sub)}</p>
      ${p.tags.some(t => t.length > 45) ? `<p style="font-size:13.5px;margin:0">${esc(p.text)}</p>` : `<div class="inv-tags">${p.tags.slice(0, 6).map(t => `<span class="mtag">${esc(t)}</span>`).join('')}</div>`}
      <p class="bm-note" style="margin:12px 0">${p.hidden ? 'Your profile is hidden, so no company can find you.' : p.closed ? 'You have not marked yourself open to industry work.' : 'Companies are matched with you from this public profile.'}</p>
      <a class="btn ghost sm" href="profile.html?${p.kind === 'expert' ? 'e' : 'p'}=${encodeURIComponent(p.id)}">See or edit my profile</a></div>`;

  async function drawInbox() {
    const box = $('#inv-body');
    if (!V.list) box.innerHTML = empty('Loading your invitations…');
    let profiles;
    try { [V.list, profiles] = await Promise.all([q(db().rpc('my_invitations')), myProfiles()]); }
    catch (e) { box.innerHTML = empty(esc(e.message)); return; }
    const list = (V.list || []).map(x => ({ x, turn: state(x)[2] })).sort((a, b) => TURN[a.turn] - TURN[b.turn] || !!b.x.counterOpen - !!a.x.counterOpen);
    const n = t => list.filter(i => i.turn === t).length;
    const side = profiles.length ? profiles.map(profileCard).join('')
      : `<div class="card panel"><h3 class="panel-title">Link your profile</h3><p class="muted" style="font-size:13px;margin:4px 0 12px">Invitations go to a public profile. Your account is not linked to one yet, so none can reach you here.</p>
          <button class="btn primary sm" type="button" data-ask-role="${role === 'partner' ? 'partner' : 'expert'}">Find my profile</button></div>`;
    box.innerHTML = `<div class="statrow">${stat(n('you'), 'Waiting for you')}${stat(n('them'), 'With the company')}${stat(list.filter(i => i.x.decision === 'selected').length, 'Projects won')}</div>
      <div class="st-grid" style="margin-top:16px"><div class="st-list">${list.length ? list.map(i => row(i.x)).join('')
        : empty(profiles.length ? 'No invitations yet. When a company picks you for a problem, it shows here and in your email.' : 'Nothing here yet.')}</div>
      <div class="st-list">${side}
        <div class="card panel"><h3 class="panel-title">My agent</h3><p class="muted" style="font-size:13px;margin:4px 0 12px">Set your lowest price once. Your agent can then make offers for you, never under it. Only you can accept a deal.</p>
          <div class="bm-actions"><a class="btn ghost sm" href="#my-agent">Set up my agent</a><a class="btn ghost sm" href="#offers">Price talks</a></div></div></div></div>`;
  }

  // ---------- pages ----------
  const css = document.createElement('style');
  css.textContent = `
.inv{display:grid;gap:10px}.inv .panel-title{margin:2px 0 0}.inv-top{display:flex;gap:12px;justify-content:space-between;align-items:flex-start}
.inv-top>div{min-width:0}.inv-top .badge{flex-shrink:0}
.inv-from,.inv-facts{font-size:12.5px}.inv-facts{margin:4px 0 0}.inv-brief,.inv-why{margin:0;font-size:13.5px}.inv-why{color:var(--muted)}.inv-why b{color:var(--fg);margin-right:4px}
.inv-tags{display:flex;gap:6px;flex-wrap:wrap}
@media (max-width:560px){.inv-top{flex-direction:column}}`;
  document.head.appendChild(css);

  IB.desk.draw['bridge-inbox'] = drawInbox;

  page({ id: 'offers', roles: ['expert', 'partner', 'client'], menuRoles: 'expert partner', label: 'Price talks',
    html: head('Bridge Match / Price talks', 'Price', 'talks', 'Every offer and counter-offer, round by round. Agents can offer and counter. A deal only exists when a person accepts.') + '<div id="of-body" style="margin-top:20px"></div>',
    async draw() {
      const box = $('#of-body'), open = V.challenge; V.challenge = null;
      if (leave.offers) { if (!open) return; leave.offers(); }
      const el = document.createElement('div'); box.replaceChildren(el);
      if (open) { const a = document.createElement('p'); a.innerHTML = '<a href="#challenges">← My challenges</a>'; a.className = 'muted'; a.style.fontSize = '13px'; box.prepend(a); }
      let room; leave.offers = () => { room ? room.stop() : (room = false); };
      try { const r = await IB.offers.mountRoom(el, { challenge: open || undefined }); if (room === false) r.stop(); else room = r; }
      catch (e) { box.innerHTML = empty(esc(e.message)); }
    } });
  page({ id: 'my-agent', roles: ['student', 'client', 'mentor', 'expert', 'partner', 'admin'], menuRoles: 'expert partner', label: 'My agent',
    html: head('IB / Your account', 'My', 'agent', 'What the agent that speaks for you may do. It can answer and make offers. It can never accept a deal.') + '<div id="ma-body" style="max-width:720px;margin-top:20px"></div>',
    draw() { IB.offers.mountMyAgent($('#ma-body')).catch(e => { $('#ma-body').innerHTML = empty(esc(e.message)); }); } });
})();
