/* IndustryBridge · the Team tab of a student's workspace.
 *   A team from the agents   for people who registered alone: join the pool (hall_join), ask for a suggestion
 *                            (request_team_building), read "why this team", say yes or no (answer_team). A team only forms when
 *                            everybody in it says yes.
 *   Time with a mentor       the open slots of the mentors on this program (team_mentor_slots), book one, cancel it.
 */
(() => {
  if (!window.IB || !IB.desk || !IB.student) return;
  const { db, q, soft, when, empty, badge, busy, say, people, meId } = IB.desk;
  const S = IB.student;
  let timer = null, asked = 0, before = null;   // asked: when a suggestion was requested; before: the newest one at that moment

  const css = document.createElement('style');
  css.textContent = `
.th-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));gap:20px;align-items:start}.th-grid>section{display:grid;gap:12px}
.th-grid h2{font-size:18px}.th-grid p{margin:0;font-size:13.5px}
.th-team{border:1px solid var(--line);border-radius:12px;padding:14px;display:grid;gap:10px;background:var(--bg)}
.th-who{display:flex;gap:10px;align-items:center}.th-who>div{min-width:0;flex:1}.th-who b{display:block;font-size:13.5px}.th-who small{color:var(--muted);font-size:12px}`;
  document.head.appendChild(css);

  const stop = () => { clearTimeout(timer); timer = null; };

  // the team changed: read everything again and come back to this tab
  async function reload(p) { await IB.refreshPrograms(); IB.openWorkspace(p.id); setTab('programs', 'discussions'); }

  // ---------- a team from the agents ----------
  async function pool(box, p) {
    const me = meId(), alone = (S.members[p.myTeam.id] || []).length < 2;
    const [here, props] = await Promise.all([
      soft(db().rpc('hall_pool', { p_program: p.dbId }), null),
      soft(db().from('team_proposals').select('id,name,why,members,roles,status,created_at').eq('program_id', p.dbId).contains('members', [me]).order('created_at', { ascending: false }).limit(1))]);
    if (!box.isConnected) return;
    const last = props[0], open = last && last.status === 'proposed' ? last : null;
    if (!alone) {
      box.innerHTML = `<h2>Your team</h2><p class="muted">You are in ${esc(p.myTeam.team_name)}. The agents only look for teams for people who registered alone.</p><div class="bm-actions"><a class="btn ghost sm" href="#hall" data-hall-ev="${p.id}">Meet people in the Meetup Hall</a></div>`;
      return;
    }
    const top = '<h2>Let the agents find you a team</h2>';
    if (open) {
      asked = 0;
      const [name, answers] = await Promise.all([people(open.members), soft(db().from('team_proposal_answers').select('user_id,answer').eq('proposal_id', open.id))]);
      const said = id => (answers.find(a => a.user_id === id) || {}).answer, mine = said(me), left = open.members.filter(m => said(m) !== 'accepted').length;
      if (!box.isConnected) return;
      box.innerHTML = `${top}<div class="th-team"><b style="font-size:16px">${esc(open.name)}</b>${open.why ? `<p>${esc(open.why)}</p>` : ''}
          ${open.members.map(m => `<div class="th-who">${avatar(name(m), 34)}<div><b>${esc(name(m))}${m === me ? ' (you)' : ''}</b><small>${esc((open.roles || {})[m] || '')}</small></div>${said(m) === 'accepted' ? badge('said yes', 'ok') : ''}</div>`).join('')}</div>
        <p class="muted">${mine === 'accepted' ? `You said yes. Waiting for ${left} more. The team forms when everybody has said yes.` : 'The team forms when everybody has said yes. One no, and everybody goes back to the pool.'}</p>
        <p class="st-msg" id="th-msg" role="status"></p>
        <div class="bm-actions">${mine === 'accepted' ? '' : '<button class="btn primary" type="button" data-answer="accepted">Yes, join this team</button>'}<button class="btn ghost" type="button" data-answer="declined">No, look again</button></div>`;
      box.onclick = async e => {
        const b = e.target.closest('[data-answer]'); if (!b) return;
        busy(b, true);
        try {
          const r = await q(db().rpc('answer_team', { p_proposal: open.id, p_answer: b.dataset.answer }));
          if (r && r.status === 'formed') { await reload(p); toast(`${open.name} is your team now`); return; }
          if (r && r.reason) toast('Somebody joined another team meanwhile. The agents can look again.');
          pool(box, p);
        } catch (x) { say('#th-msg', x.message, 'bad'); busy(b, false); }
      };
      if (mine === 'accepted') again(box, p);
      return;
    }
    if (last && last.status === 'formed') {   // the others said yes while this page was open: no reload by itself, a form may be half filled in
      box.innerHTML = `${top}<p>Everybody said yes. <b>${esc(last.name)}</b> is your team now.</p><div class="bm-actions"><button class="btn primary" type="button">See my team</button></div>`;
      box.querySelector('button').onclick = () => reload(p);
      const old = box.nextElementSibling, note = old && old.cloneNode();   // a booking for the team this person just left would be refused
      if (note) { note.innerHTML = `<h2>Time with a mentor</h2>${empty('Open your new team first. One booking counts for all of you.')}`; old.replaceWith(note); }
      return;
    }
    const joined = here && here.joined, n = here ? here.waiting : 0, working = asked && Date.now() - asked < 90000 && (last ? last.id : null) === before;
    if (asked && !working) { if (Date.now() - asked >= 90000) box.dataset.late = '1'; asked = 0; }
    box.innerHTML = `${top}<p class="muted">You registered alone. An agent can match you with others who did, by skills and by what each of you is looking for. It only uses your public card, and nobody joins a team without saying yes.</p>
      ${last && last.status === 'declined' && joined ? `<p class="muted">Somebody said no to ${esc(last.name)}, so you are all back in the pool.</p>` : ''}
      ${working ? '<p class="og-msg"><span class="og-spin"></span> The agent is putting teams together. This updates by itself.</p>'
        : box.dataset.late ? '<p class="muted">Still working on it. You also see the suggestion here when you come back later.</p>' : ''}
      <p class="st-msg" id="th-msg" role="status">${joined ? (n < 3 ? `You are in the pool. ${n === 1 ? 'Nobody else is' : `${n - 1} other person is`} waiting yet. The agent needs at least 3 people.` : `You are in the pool with ${n - 1} others.`) : here && n ? `${n} ${n === 1 ? 'person is' : 'people are'} waiting for a team.` : ''}</p>
      <div class="bm-actions">${joined ? `<button class="btn primary" type="button" id="th-ask" ${working || n < 3 ? 'disabled' : ''}>Suggest teams now</button><button class="btn ghost" type="button" id="th-out">Leave the pool</button>` : '<button class="btn primary" type="button" id="th-in">Look for a team for me</button>'}</div>`;
    const act = (id, fn, params, then) => { const b = $(id, box); if (b) b.onclick = async () => { busy(b, true); try { await q(db().rpc(fn, params)); if (then) then(); pool(box, p); } catch (x) { say('#th-msg', x.message, 'bad'); busy(b, false); } }; };
    act('#th-in', 'hall_join', { p_program: p.dbId });
    act('#th-out', 'hall_leave', { p_program: p.dbId });
    act('#th-ask', 'request_team_building', { p_program: p.dbId }, () => { asked = Date.now(); before = last ? last.id : null; delete box.dataset.late; });
    if (joined) again(box, p);
  }
  // while somebody else has to act, or an agent works, look again every few seconds
  function again(box, p) { stop(); timer = setTimeout(() => { if (box.isConnected && document.body.dataset.view === 'programs' && !document.hidden) pool(box, p); else if (box.isConnected) again(box, p); }, asked ? 4000 : 12000); }

  // ---------- time with a mentor ----------
  async function mentors(box, p) {
    let slots;
    try { slots = await q(db().rpc('team_mentor_slots', { p_team: p.myTeam.id })); }
    catch (x) { box.innerHTML = `<h2>Time with a mentor</h2>${empty(esc(x.message))}`; return; }
    if (!box.isConnected) return;
    const mine = slots.filter(s => s.mine), free = slots.filter(s => !s.mine);
    const mins = s => Math.round((new Date(s.ends_at) - new Date(s.starts_at)) / 6e4), where = s => s.kind === 'in_person' ? 'in person' : 'online';
    const row = (s, act) => `<div class="st-row"><div><b>${when(s.starts_at)}</b><small>${mins(s)} min, ${where(s)} · ${esc(s.mentor)}${s.organization ? ', ' + esc(s.organization) : ''}</small>${s.mine ? `<small>About: ${esc(s.topic || '')}</small>` : s.expertise ? `<small>${esc(s.expertise)}</small>` : ''}</div><div class="st-acts">${act}</div></div>`;
    box.innerHTML = `<h2>Time with a mentor</h2>
      ${mine.length ? `<div class="st-list">${mine.map(s => row(s, `${s.meeting_link ? `<a class="btn primary sm" href="${esc(s.meeting_link)}" target="_blank" rel="noopener">Join</a>` : ''}<button class="btn ghost sm" type="button" data-unbook="${s.id}">Cancel</button>`)).join('')}</div>` : ''}
      ${free.length ? `<p class="muted">${mine.length ? 'More free times.' : 'Free times of the mentors on this program.'} One booking counts for your whole team.</p><div class="st-list">${free.map(s => row(s, `<button class="btn ${mine.length ? 'ghost' : 'primary'} sm" type="button" data-book="${s.id}">Book</button>`)).join('')}</div>`
        : mine.length ? '' : empty('No mentor has free time on this program right now. New times show here.')}`;
    box.onclick = async e => {
      const b = e.target.closest('[data-book]'), c = e.target.closest('[data-unbook]');
      if (b) book(free.find(s => s.id === b.dataset.book), p, () => mentors(box, p));
      if (c) {
        if (!c.dataset.sure) { c.dataset.sure = 1; c.textContent = 'Tap again to cancel'; setTimeout(() => { if (c.isConnected) { delete c.dataset.sure; c.textContent = 'Cancel'; } }, 4000); return; }
        busy(c, true);
        try { await q(db().rpc('cancel_mentor_booking', { p_slot: c.dataset.unbook })); toast('Meeting cancelled. The time is free for others again.'); } catch (x) { toast(x.message); }
        mentors(box, p);
      }
    };
  }
  function book(s, p, then) {
    openModal(`<h2 id="modal-title">Book ${esc(s.mentor)}</h2><p class="muted" style="margin:0;font-size:13.5px">${when(s.starts_at)}, ${Math.round((new Date(s.ends_at) - new Date(s.starts_at)) / 6e4)} minutes, ${s.kind === 'in_person' ? 'in person' : 'online'}. For ${esc(p.myTeam.team_name)}.</p>
      <form class="st-form" id="bk-form" novalidate><div class="field"><label for="bk-topic">What do you need help with?</label><textarea class="text-input" id="bk-topic" rows="3" maxlength="300" style="height:auto" placeholder="e.g. Our model misses small defects. How do we collect better photos?"></textarea></div>
        <p class="st-msg" id="bk-msg" role="status"></p>
        <div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary" type="submit">Book this time</button></div></form>`);
    $('#bk-form').addEventListener('submit', async e => {
      e.preventDefault(); const b = e.submitter || $('#bk-form [type=submit]'), topic = $('#bk-topic').value.trim();
      if (topic.length < 5) { say('#bk-msg', 'Write in a few words what you need help with.', 'bad'); $('#bk-topic').focus(); return; }
      busy(b, true);
      try { await q(db().rpc('book_mentor_slot', { p_slot: s.id, p_team: p.myTeam.id, p_topic: topic })); closeModal(); toast('Booked. The mentor sees your question.'); then(); }
      catch (x) { say('#bk-msg', x.message, 'bad'); busy(b, false); }
    });
  }

  /** Draws the Team tab of program p into el (called by student.js every time the workspace is drawn). */
  IB.teamHelp = function (el, p) {
    stop();
    if (!p.myTeam) return;
    el.innerHTML = `<div class="th-grid"><section class="card" style="padding:22px">${empty('Loading…')}</section><section class="card" style="padding:22px">${empty('Loading…')}</section></div>`;
    const [a, b] = el.firstElementChild.children;
    pool(a, p); mentors(b, p);
  };
})();
