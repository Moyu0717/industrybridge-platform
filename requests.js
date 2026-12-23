/* IndustryBridge · what a person can ask an admin for, and the admin's answers.
 *   Account menu    Ask for a role (company or organiser, expert, solution company, mentor), My agent, Competition emails.
 *   Event page      "Do you run this competition? Claim it", and the approved poster of the competition.
 *   Admin           role requests, drawn into the Review queue and the Roles page of staff.js.
 * Database: role_requests is written only through request_role() and decide_role_request(); mentor applications and claims are
 * rows of the person's own; the email settings are the person's own user_prefs row (notify sends what is due every morning).
 */
(() => {
  if (!window.IB || !IB.desk) return;
  const { db, nice, q, soft, day, empty, badge, busy, say, people, meId, has } = IB.desk;
  const R = {};
  IB.requests = R;

  const css = document.createElement('style');
  css.textContent = `
.rq-pick{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
.rq-pick label{display:block;border:1px solid var(--line-2);border-radius:10px;padding:12px 14px;cursor:pointer;font-size:13px}
.rq-pick label:hover{border-color:var(--accent)}.rq-pick label:has(input:checked){border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.rq-pick label:has(input:focus-visible){outline:2px solid var(--accent);outline-offset:2px}
.rq-pick label:has(input:disabled){opacity:.6;cursor:default}
.rq-pick input{position:absolute;opacity:0;pointer-events:none}.rq-pick b{display:block;font-size:14px}.rq-pick small{color:var(--muted)}
.rq-found{display:grid;gap:6px}.rq-found button{text-align:left;border:1px solid var(--line);border-radius:8px;padding:9px 12px;background:var(--surface);font:inherit;font-size:13.5px;cursor:pointer}
.rq-found button:hover{border-color:var(--accent)}.rq-found button.on{border-color:var(--accent);background:var(--accent-soft)}.rq-found button[disabled]{opacity:.55;cursor:default}
.rq-found small{display:block;color:var(--muted)}
.rq-check{display:flex;gap:10px;align-items:flex-start;font-size:14px;cursor:pointer}.rq-check input{margin-top:3px}
.ev-claim{margin:10px 0 0;font-size:12.5px;color:var(--muted)}`;
  document.head.appendChild(css);

  // ---------- find a public profile (an expert or a company) ----------
  /** Draws a search box into el. chosen(id, row) is called when one is picked, or with null when it is let go. */
  function finder(el, kind, chosen, start, none = 'You can still send the request.') {
    const ex = kind === 'expert';
    el.innerHTML = `<div class="field"><label for="rq-find">${ex ? 'Your public profile' : 'Your company in the directory'} <small class="muted">(optional)</small></label>
      <input class="text-input" id="rq-find" type="search" autocomplete="off" placeholder="${ex ? 'Search your name' : 'Search the company name'}"></div><div class="rq-found" id="rq-found" aria-live="polite"></div>`;
    const box = $('#rq-found', el), input = $('#rq-find', el); let timer, rows = [], on = null;
    const paint = () => { box.innerHTML = rows.map(r => `<button type="button" data-find="${r.id}" class="${on === r.id ? 'on' : ''}" aria-pressed="${on === r.id}" ${r.claimed_by ? 'disabled' : ''}>${esc(ex ? r.name : r.company)}<small>${esc(ex ? [r.title, r.university].filter(Boolean).join(' · ') : r.state || '')}${r.claimed_by ? ' · already linked to an account' : ''}</small></button>`).join('')
      || (input.value.trim().length > 1 ? '<span class="muted" style="font-size:13px">Nobody found with this name. ' + none + '</span>' : ''); };
    const cols = ex ? 'id,name,title,university,claimed_by' : 'id,company,state,claimed_by';
    const look = async () => {
      const v = input.value.trim().replace(/[%*,()]/g, ' ');
      if (v.length < 2) { rows = []; paint(); return; }
      rows = await soft(db().from(ex ? 'experts' : 'partners').select(cols).eq('hidden', false).ilike(ex ? 'name' : 'company', `%${v}%`).limit(6)); paint();
    };
    input.oninput = () => { clearTimeout(timer); on = null; chosen(null); timer = setTimeout(look, 250); };
    box.onclick = e => { const b = e.target.closest('[data-find]'); if (!b) return; on = on === b.dataset.find ? null : b.dataset.find; paint(); chosen(on, rows.find(r => r.id === on)); };
    if (start) (async () => {
      const col = /^[0-9a-f]{8}-/i.test(start) ? 'id' : 'code';
      rows = await soft(db().from(ex ? 'experts' : 'partners').select(cols).eq(col, start).limit(1));
      if (rows[0]) { input.value = ex ? rows[0].name : rows[0].company; on = rows[0].claimed_by ? null : rows[0].id; paint(); chosen(on, rows[0]); }
    })();
  }

  // ---------- ask for a role ----------
  const ROLES = {
    client: ['Company or organiser', 'Post a problem, or run a competition'],
    expert: ['Expert', 'Get invited to company problems as a researcher'],
    partner: ['Solution company', 'Get invited to company problems as a supplier'],
    mentor: ['Mentor', 'Guide teams in a competition'],
  };
  async function askRole(want, profile) {
    if (!ME) return;
    openModal(`<h2 id="modal-title">Ask for a role</h2>${empty('Loading…')}`, true);
    const me = meId();
    const [asked, apps, ex, pa] = await Promise.all([
      soft(db().from('role_requests').select('role,status,review_note,created_at,reviewed_at').eq('user_id', me).order('created_at', { ascending: false })),
      soft(db().from('mentor_applications').select('status,review_note,created_at,reviewed_at').eq('user_id', me).order('created_at', { ascending: false })),
      soft(db().from('experts').select('id').eq('claimed_by', me)), soft(db().from('partners').select('id').eq('claimed_by', me))]);
    const mine = { expert: ex.length, partner: pa.length };
    const last = k => k === 'mentor' ? apps[0] : asked.find(a => a.role === k);
    // what stands in the way of asking: it is there already, or an admin has not answered yet
    const block = k => { const l = last(k); return l && l.status === 'pending' ? `Asked ${day(l.created_at)}, waiting for an admin` : has(k) && (!(k in mine) || mine[k]) ? 'You have this role' : ''; };
    const free = Object.keys(ROLES).filter(k => !block(k));
    if (!free.includes(want)) want = free[0];
    const refused = Object.keys(ROLES).filter(k => last(k) && last(k).status === 'rejected' && !block(k));
    openModal(`<h2 id="modal-title">Ask for a role</h2><p class="muted" style="margin:0;font-size:13.5px">Your account keeps the roles it has. An admin checks a request for another one and answers it.</p>
      ${refused.map(k => `<p class="og-warn" style="margin:0">Your last request (${ROLES[k][0].toLowerCase()}) was turned down${last(k).review_note ? `: ${esc(last(k).review_note)}` : ''}. You can ask again.</p>`).join('')}
      <form class="st-form" id="rq-form" novalidate>
        <div class="rq-pick" role="radiogroup" aria-label="Role">${Object.entries(ROLES).map(([k, [name, line]]) => `<label><input type="radio" name="rq-role" value="${k}" ${k === want ? 'checked' : ''} ${block(k) ? 'disabled' : ''}><b>${name}</b><small>${block(k) || line}</small></label>`).join('')}</div>
        <div id="rq-fields" class="st-form"></div>
        <p class="st-msg" id="rq-msg" role="status"></p>
        <div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary" type="submit" ${want ? '' : 'hidden'}>Send the request</button></div></form>`, true);
    let pick = null;
    const v = id => ($('#' + id) ? $('#' + id).value.trim() : '');
    function fields(k) {
      pick = null; say('#rq-msg', '');
      const box = $('#rq-fields'); if (!k) { box.innerHTML = ''; return; }
      const f = (id, label, ph, type = 'text') => `<div class="field"><label for="${id}">${label}</label><input class="text-input" id="${id}" type="${type}" maxlength="160" placeholder="${ph}"></div>`;
      const note = '<div class="field"><label for="rq-note">What do you want to do here? <small class="muted">(optional)</small></label><textarea class="text-input" id="rq-note" rows="3" maxlength="600" style="height:auto"></textarea></div>';
      box.innerHTML = k === 'mentor'
        ? f('rq-org', 'Company or university', 'e.g. Intel Penang') + f('rq-pos', 'Your position', 'e.g. Senior engineer') + f('rq-in', 'LinkedIn page <small class="muted">(optional)</small>', 'https://www.linkedin.com/in/…', 'url')
        : k === 'client' ? f('rq-org', 'Company or university', 'e.g. Melaka Factory Futures Network') + note
        : '<div id="rq-finder"></div>' + f('rq-org', k === 'expert' ? 'University or lab' : 'Company', '') + note;
      if (k === 'expert' || k === 'partner') finder($('#rq-finder'), k, (id, r) => { pick = id; if (r && id) $('#rq-org').value = k === 'expert' ? (r.university || '') : r.company; }, profile && profile.kind === k ? profile.id : null);
    }
    $('#rq-form').addEventListener('change', e => { if (e.target.name === 'rq-role') fields(e.target.value); });
    fields(want);
    $('#rq-form').addEventListener('submit', async e => {
      e.preventDefault();
      const k = (new FormData(e.target)).get('rq-role'), b = e.submitter || $('#rq-form [type=submit]'), org = v('rq-org');
      if (org.length < 2) { say('#rq-msg', 'Add your organisation.', 'bad'); $('#rq-org').focus(); return; }
      if (k === 'mentor' && v('rq-pos').length < 2) { say('#rq-msg', 'Add your position.', 'bad'); $('#rq-pos').focus(); return; }
      const li = v('rq-in'); if (li && !/^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(li)) { say('#rq-msg', 'The LinkedIn link should start with https://www.linkedin.com/', 'bad'); return; }
      busy(b, true, 'Sending…');
      try {
        if (k === 'mentor') await q(db().from('mentor_applications').insert({ user_id: me, company: org, position: v('rq-pos'), linkedin_url: li || null }));
        else await q(db().rpc('request_role', { p_role: k, p_organisation: org, p_message: v('rq-note') || null, p_expert: k === 'expert' ? pick : null, p_partner: k === 'partner' ? pick : null }));
        closeModal(); toast('Request sent. An admin will answer it.');
      } catch (x) { say('#rq-msg', x.message, 'bad'); busy(b, false, 'Send the request'); }
    });
  }
  R.askRole = askRole; R.finder = finder;

  // ---------- competition emails ----------
  async function emails() {
    if (!ME) return;
    openModal(`<h2 id="modal-title">Competition emails</h2>${empty('Loading…')}`);
    let p;
    try { p = await q(db().from('user_prefs').select('alerts_on,alert_topics,alert_format,alert_frequency').eq('user_id', meId()).maybeSingle()) || {}; }
    catch (x) { openModal(`<h2 id="modal-title">Competition emails</h2>${empty(esc(x.message))}`); return; }
    const opt = (list, cur) => list.map(([val, t]) => `<option value="${val}"${val === cur ? ' selected' : ''}>${t}</option>`).join('');
    openModal(`<h2 id="modal-title">Competition emails</h2><p class="muted" style="margin:0;font-size:13.5px">An email when a new competition opens for registration, sent at 9 in the morning. You get no email on days without one.</p>
      <form class="st-form" id="al-form" novalidate>
        <label class="rq-check"><input type="checkbox" id="al-on" ${p.alerts_on ? 'checked' : ''}><span>Email me about new competitions</span></label>
        <div class="field"><label for="al-topics">Topics</label><input class="text-input" id="al-topics" maxlength="200" value="${esc((p.alert_topics || []).join(', '))}" placeholder="Every topic"><small class="muted">Separate topics with a comma, for example: AI, retail, sustainability.</small></div>
        <div class="two"><div class="field"><label for="al-format">Where</label><select class="field-select" id="al-format">${opt([['any', 'Anywhere'], ['online', 'Online'], ['physical', 'In person'], ['hybrid', 'Hybrid']], p.alert_format || 'any')}</select></div>
          <div class="field"><label for="al-freq">How often</label><select class="field-select" id="al-freq">${opt([['daily', 'At most once a day'], ['weekly', 'At most once a week']], p.alert_frequency || 'daily')}</select></div></div>
        <p class="st-msg" id="al-msg" role="status"></p>
        <div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`);
    $('#al-form').addEventListener('submit', async e => {
      e.preventDefault();
      const b = e.submitter || $('#al-form [type=submit]'), on = $('#al-on').checked;
      const topics = [...new Set($('#al-topics').value.split(',').map(t => t.trim()).filter(Boolean))].slice(0, 12);
      if (topics.some(t => t.length < 2)) { say('#al-msg', 'A topic needs at least 2 letters.', 'bad'); return; }
      busy(b, true, 'Saving…');
      try {
        await q(db().from('user_prefs').upsert({ user_id: meId(), alerts_on: on, alert_topics: topics, alert_format: $('#al-format').value, alert_frequency: $('#al-freq').value }, { onConflict: 'user_id' }));
        closeModal(); toast(on ? 'Saved. We will email you when a new competition opens.' : 'Saved. No competition emails.');
      } catch (x) { say('#al-msg', x.message, 'bad'); busy(b, false, 'Save'); }
    });
  }
  R.emails = emails;

  // ---------- account menu ----------
  const item = (id, text, small) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'dd-item'; b.id = id; b.innerHTML = `${text}<small>${small}</small>`; $('#role-note').before(b); return b; };
  $('#role-note').hidden = true;   // it said "ask an admin": there is a button for that now
  item('ask-role', 'Ask for a role', 'Company, expert, solution company, mentor').onclick = () => { closeDD(); askRole(); };
  item('open-agent', 'My agent', 'Lowest price, topics, pause').onclick = () => { closeDD(); go('my-agent'); };
  item('open-emails', 'Competition emails', 'Hear when a new one opens').onclick = () => { closeDD(); emails(); };
  document.addEventListener('click', e => { const b = e.target.closest('[data-ask-role]'); if (b && ME) askRole(b.dataset.askRole); });
  // index.html#ask-role: a link from another page, for example from a public profile ("Is this you?")
  const route1 = route;
  route = function (v) {
    const ask = (v || location.hash.slice(1)) === 'ask-role' && !!ME;
    route1(ask ? HOME[role] : v);
    if (!ask) return;
    try { history.replaceState(null, '', '#' + HOME[role]); } catch (e) {}
    let p = null; try { p = JSON.parse(localStorage.getItem('ib-claim') || 'null'); localStorage.removeItem('ib-claim'); } catch (e) {}
    askRole(p ? p.kind : undefined, p);
  };

  // ---------- event page: claim it, and its poster ----------
  let evSeen = 0;
  async function eventExtras() {
    const p = ALL.find(x => x.id === curEvent), n = ++evSeen;
    $('#ev-poster')?.remove();
    if (!ME || !p || !p.dbId || isWS(p)) return;
    const [rows, mine, posters] = await Promise.all([
      soft(db().from('programs').select('id,host_id,claimed_by,review_status').eq('id', p.dbId)),
      soft(db().from('claim_requests').select('status').eq('program_id', p.dbId).eq('user_id', meId()).order('created_at', { ascending: false }).limit(1)),
      soft(db().from('posters').select('*').eq('program_id', p.dbId).eq('status', 'approved').order('created_at', { ascending: false }).limit(1))]);
    if (n !== evSeen || curEvent !== p.id) return;
    const r = rows[0], note = $('#ev-xp .ev-note');
    if (r && !r.host_id && !r.claimed_by && note && !$('#ev-xp .ev-claim')) {
      const waiting = mine[0] && mine[0].status === 'pending';
      note.insertAdjacentHTML('afterend', `<p class="ev-claim">${waiting ? 'You claimed this competition. An admin is checking it.' : `Do you run this competition? <button class="link-btn" type="button" data-claim="${esc(p.id)}">Claim it</button>`}</p>`);
    }
    if (posters[0] && IB.poster) {
      const card = document.createElement('div'); card.className = 'card panel'; card.id = 'ev-poster'; card.innerHTML = '<h3 class="panel-title" style="font-size:15px;margin-bottom:10px">Poster</h3><div></div>';
      $('#ev-dates').after(card); IB.poster.draw(card.lastElementChild, posters[0]);
    }
  }
  const event0 = renderEvent;
  renderEvent = function () { event0(); eventExtras(); };

  function claim(id) {
    const p = ALL.find(x => x.id === id); if (!p) return;
    openModal(`<h2 id="modal-title">Claim ${esc(p.title)}</h2><p class="muted" style="margin:0;font-size:13.5px">This competition was found online. If you run it, an admin checks your request and hands it to you. You can then edit it, see its teams and score the entries.</p>
      <form class="st-form" id="cl-form" novalidate>
        <div class="field"><label for="cl-org">Your organisation</label><input class="text-input" id="cl-org" maxlength="160"></div>
        <div class="field"><label for="cl-mail">Your email there</label><input class="text-input" id="cl-mail" type="email" autocomplete="email" placeholder="name@organisation.org"></div>
        <div class="field"><label for="cl-url">A page that shows it <small class="muted">(optional)</small></label><input class="text-input" id="cl-url" type="url" placeholder="https://"></div>
        <div class="field"><label for="cl-note">Anything the admin should know <small class="muted">(optional)</small></label><textarea class="text-input" id="cl-note" rows="3" maxlength="600" style="height:auto"></textarea></div>
        <p class="st-msg" id="cl-msg" role="status"></p>
        <div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary" type="submit">Send the claim</button></div></form>`);
    $('#cl-form').addEventListener('submit', async e => {
      e.preventDefault();
      const v = i => $('#' + i).value.trim(), b = e.submitter || $('#cl-form [type=submit]');
      if (v('cl-org').length < 2) { say('#cl-msg', 'Add your organisation.', 'bad'); return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('cl-mail'))) { say('#cl-msg', 'Add your email at the organisation.', 'bad'); return; }
      if (v('cl-url') && !/^https?:\/\/\S+$/i.test(v('cl-url'))) { say('#cl-msg', 'The page link should start with https://', 'bad'); return; }
      busy(b, true, 'Sending…');
      try {
        await q(db().from('claim_requests').insert({ program_id: p.dbId, user_id: meId(), organisation: v('cl-org'), official_email: v('cl-mail'), proof_url: v('cl-url') || null, message: v('cl-note') || null }));
        closeModal(); toast('Claim sent. An admin will check it.'); renderEvent();
      } catch (x) { say('#cl-msg', x.message, 'bad'); busy(b, false, 'Send the claim'); }
    });
  }
  $('#view-event').addEventListener('click', e => { const b = e.target.closest('[data-claim]'); if (b) claim(b.dataset.claim); });

  // ---------- admin: answer role requests ----------
  /** Draws the waiting role requests into el (the Review queue and the Roles page share it). */
  R.admin = async function (el) {
    if (!el) return;
    el.innerHTML = empty('Loading requests…');
    let rows;
    try { rows = await q(db().from('role_requests').select('id,user_id,role,organisation,message,expert_id,partner_id,created_at,experts(name,university),partners(company,state)').eq('status', 'pending').order('created_at')); }
    catch (x) { el.innerHTML = empty(esc(x.message)); return; }
    const name = await people(rows.map(r => r.user_id));
    const prof = r => r.experts ? `Says this profile is theirs: ${r.experts.name}${r.experts.university ? ', ' + r.experts.university : ''}` : r.partners ? `Says this company is theirs: ${r.partners.company}` : r.role === 'client' ? '' : 'No public profile chosen';
    el.innerHTML = `<div class="st-list">${rows.length ? rows.map(r => `<div class="st-row"><div><b>${esc(name(r.user_id))} asks to be ${r.role === 'expert' ? 'an expert' : r.role === 'partner' ? 'a solution company' : 'a company or organiser'}</b>
        <small>${esc(r.organisation || 'No organisation given')} · ${day(r.created_at)}</small>${prof(r) ? `<small>${esc(prof(r))}</small>` : ''}${r.message ? `<small>“${esc(r.message)}”</small>` : ''}</div>
        <div class="st-acts"><button class="btn primary sm" type="button" data-ra="${r.id}">Answer</button></div></div>`).join('') : empty('Nobody is waiting for a role.')}</div>`;
    el.onclick = e => { const b = e.target.closest('[data-ra]'); if (b) answer(rows.find(r => r.id === b.dataset.ra), name, prof, () => R.admin(el)); };
  };
  function answer(r, name, prof, again) {
    let pick = r.expert_id || r.partner_id || null;
    const solver = r.role !== 'client', what = ROLES[r.role][0].toLowerCase();
    openModal(`<h2 id="modal-title">${esc(name(r.user_id))}: ${what}</h2>
      <p style="margin:0;font-size:13.5px">${esc(r.organisation || 'No organisation given')}${r.message ? ` · “${esc(r.message)}”` : ''}</p>
      ${solver ? `<p class="${pick ? 'muted' : 'og-warn'}" style="margin:0;font-size:13.5px">${pick ? esc(prof(r)) + '. Check it before you approve: the account then receives the invitations of this profile.' : 'No public profile is chosen. Without one no invitation can reach this person. Find it here:'}</p>${pick ? '' : '<div id="rq-finder"></div>'}` : '<p class="muted" style="margin:0;font-size:13.5px">This role can post company problems and run competitions.</p>'}
      <form class="st-form" id="ra-form" novalidate><div class="field"><label for="ra-note">Note to the person <small class="muted">(they see it when you decline)</small></label><input class="text-input" id="ra-note" maxlength="300"></div>
        <p class="st-msg" id="ra-msg" role="status"></p>
        <div class="modal-actions"><button type="button" class="btn ghost" data-to="no">Decline</button><button type="button" class="btn primary" data-to="yes">Approve</button></div></form>`);
    if (solver && !pick) finder($('#rq-finder'), r.role, id => { pick = id; });
    $('#ra-form').addEventListener('submit', e => e.preventDefault());
    $('#ra-form').addEventListener('click', async e => {
      const b = e.target.closest('[data-to]'); if (!b) return;
      const yes = b.dataset.to === 'yes', note = $('#ra-note').value.trim();
      if (!yes && !note) { say('#ra-msg', 'Add a short reason, so the person knows what to change.', 'bad'); $('#ra-note').focus(); return; }
      busy(b, true);
      try {
        await q(db().rpc('decide_role_request', { p_request: r.id, p_approve: yes, p_note: note || null, p_expert: r.role === 'expert' ? pick : null, p_partner: r.role === 'partner' ? pick : null }));
        closeModal(); toast(yes ? `${name(r.user_id)} has the role now` : 'Request declined'); again();
      } catch (x) { say('#ra-msg', nice(x), 'bad'); busy(b, false); }
    });
  }
})();
