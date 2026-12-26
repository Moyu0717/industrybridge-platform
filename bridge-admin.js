/* IndustryBridge · Bridge admin (#bridge-admin): the whole platform on one page, read from the database.
 *   What waits for an admin, every company problem with where it stands, the invitations the Guardian held back, the people who
 *   opted out, and the latest agent runs. Read only: answers are given in the Review queue, roles on the Roles page. The one
 *   button is for a company that the partner hunt found on the web: an admin can add it to the directory, without a contact.
 */
(() => {
  if (!window.IB || !IB.desk) return;
  const { db, q, soft, day, when, rm, empty, badge, stat, busy } = IB.desk;
  const HELD = { opted_out: 'Opted out of invitations', too_soon: 'Invited in the last 7 days', no_contact: 'No email address' };
  const KIND = { draft: '', briefing: 'warn', scouting: 'warn', engaged: 'ok', completed: 'ok', closed: '', cancelled: '' };
  const words = s => String(s || '').replace(/_/g, ' ');
  const solver = k => (k.experts && k.experts.name) || (k.partners && k.partners.company) || 'Solver';
  const mask = m => String(m).replace(/^(.{1,2})[^@]*(@.*)$/, '$1…$2');   // enough to recognise, not enough to copy
  let seen = 0;

  async function draw() {
    const box = $('#ba-body'), n = ++seen;
    if (!box.children.length) box.innerHTML = empty('Loading…');
    const count = (t, f) => { let p = db().from(t).select('id'); return soft(f(p).limit(200)); };
    const [chs, cands, bids, outs, runs, finds, roles, apps, claims, progs] = await Promise.all([
      soft(db().from('challenges').select('id,code,title,status,budget_band,location_state,created_at,organisations(name)').order('created_at', { ascending: false }).limit(200)),
      soft(db().from('candidates').select('id,challenge_id,score,solver_type,experts(name),partners(company),invitations(sent_at,guardian_result,response)').limit(1000)),
      soft(db().from('proposals').select('id,challenge_id,candidate_id,cost_rm,weeks,status,ai_score,submitted_at').limit(500)),
      soft(db().from('optouts').select('id,email,scope,topic,reason,created_at').order('created_at', { ascending: false }).limit(50)),
      soft(db().from('agent_runs').select('id,agent,status,note,challenge_id,started_at').not('challenge_id', 'is', null).order('started_at', { ascending: false }).limit(12)),
      soft(db().from('hunt_finds').select('id,challenge_id,company,website,site,state,what,score,checked_at').eq('review', 'found').neq('verdict', 'rejected').order('score', { ascending: false }).limit(60)),
      count('role_requests', p => p.eq('status', 'pending')), count('mentor_applications', p => p.eq('status', 'pending')),
      count('claim_requests', p => p.eq('status', 'pending')), count('programs', p => p.eq('review_status', 'pending'))]);
    if (n !== seen) return;
    const inv = k => [].concat(k.invitations || [])[0] || {};
    const of = (list, c) => list.filter(x => x.challenge_id === c.id), title = id => (chs.find(c => c.id === id) || {}).title || 'A problem';
    const sent = cands.filter(k => inv(k).sent_at), held = cands.filter(k => HELD[inv(k).guardian_result]);
    const wait = [['roles', 'Role request', roles], ['mentors', 'Mentor application', apps], ['claims', 'Competition claim', claims], ['events', 'Competition found online', progs]].filter(w => w[2].length);
    const web = finds.filter((f, i) => finds.findIndex(x => x.site === f.site) === i).slice(0, 12);   // one company can be found for several problems
    box.innerHTML = `<div class="statrow">${stat(chs.length, 'Company problems')}${stat(sent.length, 'Invitations sent')}${stat(bids.filter(b => b.status !== 'withdrawn').length, 'Bids')}${stat(chs.filter(c => ['engaged', 'completed'].includes(c.status)).length, 'Projects')}</div>
      <div class="card panel" style="margin-top:16px"><h3 class="panel-title" style="margin-bottom:10px">Waiting for you</h3>${wait.length ? `<div class="bm-actions">${wait.map(([tab, name, rows]) => `<button class="btn primary sm" type="button" data-ba-tab="${tab}">${rows.length} ${name.toLowerCase()}${rows.length === 1 ? '' : 's'}</button>`).join('')}</div>` : '<p class="muted" style="margin:0;font-size:13.5px">Nothing. New role requests, mentor applications and claims show here.</p>'}</div>
      <div class="card panel" style="margin-top:16px"><h3 class="panel-title" style="margin-bottom:10px">Company problems</h3>
        ${chs.length ? `<div class="table-scroll"><table class="stable"><thead><tr><th>Problem</th><th>Company</th><th>Status</th><th>Solvers</th><th>Invited</th><th>Bids</th><th aria-label="Open"></th></tr></thead><tbody>
          ${chs.map(c => { const k = of(cands, c), b = of(bids, c).filter(x => x.status !== 'withdrawn'); return `<tr><td><b>${esc(c.title)}</b><br><small class="muted">${esc(c.code || '')}${c.code ? ' · ' : ''}${day(c.created_at)}</small></td><td>${esc((c.organisations && c.organisations.name) || '–')}</td><td>${badge(IB.organiser.say(c.status, !k.length), KIND[c.status] ?? 'accent')}</td><td>${k.length}</td><td>${k.filter(x => inv(x).sent_at).length}</td><td>${b.length}</td><td><button class="btn ghost sm" type="button" data-ba-open="${c.id}">Open</button></td></tr>`; }).join('')}</tbody></table></div>` : empty('No company has posted a problem yet.')}</div>
      ${web.length ? `<div class="card panel" id="ba-web" style="margin-top:16px"><h3 class="panel-title">Companies the agents found on the web</h3><p class="muted" style="font-size:12.5px;margin:2px 0 10px">Not joined, and nobody writes to them. In the directory, the Matchmaker can show them for other problems too.</p>
        <div class="st-list">${web.map(f => `<div class="st-row"><div><b>${esc(f.company)}</b><small>${esc(f.what || '')}</small><small>${f.score} of 100 for “${esc(title(f.challenge_id))}”${f.state ? ' · ' + esc(f.state) : ''} · ${/^https:\/\/[^\s"<>]+$/.test(f.website) ? `<a href="${esc(f.website)}" target="_blank" rel="noopener noreferrer nofollow" style="text-decoration:underline">${esc(f.site)}</a>` : esc(f.site)}</small></div><button class="btn ghost sm" type="button" data-ba-add="${esc(f.id)}">Add to the directory</button></div>`).join('')}</div><p class="muted" id="ba-web-msg" role="status" style="margin:10px 0 0;font-size:12.5px" hidden></p></div>` : ''}
      <div class="st-grid" style="margin-top:16px"><div class="card panel"><h3 class="panel-title">What the agents did</h3><p class="muted" style="font-size:12.5px;margin:2px 0 10px">On company problems, newest first. <a href="#admin-runs" style="text-decoration:underline">See every run</a></p>
          <div class="st-list">${runs.length ? runs.map(r => `<div class="st-row"><div><b>${esc(words(r.agent))}</b><small>${esc(r.note || '')}</small><small>${esc(title(r.challenge_id))} · ${when(r.started_at)}</small></div>${badge(r.status, { done: 'ok', failed: 'bad', blocked: 'bad', running: 'warn' }[r.status])}</div>`).join('') : empty('No agent has worked on a problem yet.')}</div></div>
        <div class="st-list"><div class="card panel"><h3 class="panel-title">Held back by the Guardian</h3><p class="muted" style="font-size:12.5px;margin:2px 0 10px">It checks every invitation before it is sent.</p>
            <div class="st-list">${held.length ? held.map(k => `<div class="st-row"><div><b>${esc(solver(k))}</b><small>${HELD[inv(k).guardian_result]}</small><small>${esc(title(k.challenge_id))}</small></div></div>`).join('') : empty('Nothing held back.')}</div></div>
          <div class="card panel"><h3 class="panel-title">Opted out</h3><p class="muted" style="font-size:12.5px;margin:2px 0 10px">These people get no invitations.</p>
            <div class="st-list">${outs.length ? outs.map(o => `<div class="st-row"><div><b>${esc(mask(o.email))}</b><small>${o.scope === 'topic' ? 'Only about ' + esc(o.topic) : 'Every invitation'}${o.reason ? ' · ' + esc(o.reason) : ''} · ${day(o.created_at)}</small></div></div>`).join('') : empty('Nobody.')}</div></div></div></div>`;
    box.onclick = async e => {
      const t = e.target.closest('[data-ba-tab]'), o = e.target.closest('[data-ba-open]'), add = e.target.closest('[data-ba-add]');
      if (add) {
        busy(add, true);
        try { await q(db().rpc('hunt_review', { p_find: add.dataset.baAdd, p_action: 'added' })); await draw(); }
        catch (x) { busy(add, false); const m = $('#ba-web-msg'); m.hidden = false; m.textContent = x.message; }
      }
      if (t) { IB.staff.rv = t.dataset.baTab; go('admin-review'); }
      if (o) { const c = chs.find(x => x.id === o.dataset.baOpen); problem(c, of(cands, c), of(bids, c), inv); }
    };
  }
  function problem(c, cands, bids, inv) {
    const rows = cands.slice().sort((a, b) => (b.score || 0) - (a.score || 0)).map(k => {
      const i = inv(k), b = bids.find(x => x.candidate_id === k.id);
      const state = b ? `Bid ${rm(b.cost_rm)}${b.weeks ? `, ${b.weeks} weeks` : ''}${b.ai_score != null ? `, scored ${b.ai_score} of 100` : ''}${b.status !== 'submitted' ? `, ${words(b.status)}` : ''}`
        : HELD[i.guardian_result] ? 'Held back: ' + HELD[i.guardian_result].toLowerCase() : i.response ? (i.response === 'declined' ? 'Said no' : 'Interested') : i.sent_at ? 'Invited ' + day(i.sent_at) : 'Not invited';
      return `<div class="st-row"><div><b>${esc(solver(k))}</b><small>${k.solver_type === 'expert' ? 'Expert' : 'Solution company'}${k.score != null ? ` · match ${k.score} of 100` : ''}</small></div><small style="margin:0;text-align:right">${esc(state)}</small></div>`;
    });
    openModal(`<h2 id="modal-title">${esc(c.title)}</h2><p class="muted" style="margin:0;font-size:13.5px">${[c.code, c.organisations && c.organisations.name, c.budget_band, c.location_state].filter(Boolean).map(esc).join(' · ')}</p>
      <h3 style="font-size:14.5px">Solvers</h3><div class="st-list">${rows.join('') || empty('The Matchmaker has not looked for solvers yet.')}</div>
      <div class="modal-actions"><button class="btn primary" type="button" data-close>Done</button></div>`, true);
  }
  IB.desk.draw['bridge-admin'] = draw;
})();
