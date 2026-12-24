/* IndustryBridge · the bell. Loaded last in index.html.
 * There is no notifications table: each line is worked out from rows this person can already read (their programs, tasks,
 * challenges and the programs they host), so a notice can never show more than the page it opens.
 * "Read" is kept in this browser only.
 */
(() => {
  if (typeof MEETUP !== 'undefined' && MEETUP) return;
  if (!window.IB || !IB.api) return;

  const db = () => IB.api.client();
  const soft = async p => { try { const { data, error } = await p; if (error) throw error; return data || []; } catch (e) { console.warn('bell: ' + e.message); return []; } };
  const day = iso => { const x = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso); return `${x.getDate()} ${MON_S[x.getMonth()]}`; };
  const ago = iso => { const n = Math.round((dayStart(new Date()) - dayStart(new Date(iso))) / 864e5); return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 14 ? `${n} days ago` : day(iso); };
  const ringgit = n => 'RM ' + Number(n).toLocaleString('en-MY');
  const bell = $('#bell');
  let items = [], last = 0, who = '';

  // ---------- what is new, per role ----------
  async function studentNotes() {
    const S = IB.student; if (!S || !S.on) return [];
    const now = Date.now(), out = [], soon = d => (d - now) / 864e5;
    S.tasks.filter(t => t.assigned_to === ME.id && t.status !== 'done' && t.due_date && soon(new Date(t.due_date + 'T23:59:59')) < 7).forEach(t => {
      const at = new Date(t.due_date + 'T23:59:59');
      out.push({ id: 'task-' + t.id + t.due_date, from: 'Your task', when: at < now ? 'Overdue' : relDay(at), text: `“${t.title}” is due ${day(t.due_date)}.`, go: 'planner', at: +at });
    });
    S.progs.filter(p => p.enrolled && +p.endsAt > now).forEach(p =>
      out.push({ id: 'due-' + p.dbId + +p.endsAt, from: p.title, when: relDay(p.endsAt), text: `Your submission is due ${fmtDate(p.endsAt)}.`, ws: p.id, at: +p.endsAt }));
    // a reminder the student set: from its day on it is a new notice, also when the line before it was read
    const due = p => { const r = S.reminders[p.dbId]; return r && new Date(r.remind_on + 'T00:00:00') <= now; };
    S.progs.filter(p => p.status === 'open' && !p.enrolled && +p.closes > now && (p.saved || p.notify || soon(p.closes) < 30)).forEach(p =>
      out.push({ id: (due(p) ? 'rem-' : 'reg-') + p.dbId + +p.closes, from: p.title, when: relDay(p.closes), text: `${due(p) ? 'Your reminder: registration' : 'Registration'} closes ${fmtDate(p.closes)}.${p.saved ? ' You saved this program.' : ''}`, go: 'p-' + p.id, at: +p.closes }));
    S.certs.filter(c => c.stage === 'issued' && now - new Date(c.issued_at) < 30 * 864e5).forEach(c =>
      out.push({ id: 'cert-' + c.id + c.issued_at, from: (S.byDb[c.program_id] || {}).title || 'Your program', when: ago(c.issued_at), text: 'Your certificate is ready.', go: 'programs', tab: 'completed', at: 0 }));
    return out.sort((a, b) => a.at - b.at);
  }
  async function hostNotes() {
    const me = ME.id, out = [];
    const [progs, chs] = await Promise.all([
      soft(db().from('programs').select('id,name').eq('host_id', me).limit(100)),
      soft(db().from('challenges').select('id,code,title').eq('owner_id', me).limit(50)),
    ]);
    const pid = progs.map(p => p.id), cid = chs.map(c => c.id), prog = id => progs.find(p => p.id === id).name, ch = id => chs.find(c => c.id === id).title;
    const [subs, mentors, bids, questions, projects] = await Promise.all([
      pid.length ? soft(db().from('submissions').select('id,program_id,title,submitted_at').in('program_id', pid).eq('status', 'submitted').limit(50)) : [],
      pid.length ? soft(db().from('mentor_invites').select('id,program_id,created_at').in('program_id', pid).eq('status', 'requested').limit(50)) : [],
      cid.length ? soft(db().from('proposals').select('id,challenge_id,cost_rm,weeks,submitted_at,status').in('challenge_id', cid).eq('status', 'submitted').limit(50)) : [],
      cid.length ? soft(db().from('qna').select('id,challenge_id,question,answer,asked_at').in('challenge_id', cid).is('answer', null).limit(50)) : [],
      cid.length ? soft(db().from('engagements').select('id,challenge_id,solver_name,milestones,status').in('challenge_id', cid).eq('status', 'active').limit(50)) : [],
    ]);
    subs.forEach(s => out.push({ id: 'sub-' + s.id, from: prog(s.program_id), when: ago(s.submitted_at), text: `“${s.title}” is waiting for your review.`, go: 'studio-manage', prog: s.program_id, at: +new Date(s.submitted_at) }));
    mentors.forEach(m => out.push({ id: 'men-' + m.id, from: prog(m.program_id), when: ago(m.created_at), text: 'Someone asked to mentor this program.', go: 'studio-manage', prog: m.program_id, at: +new Date(m.created_at) }));
    bids.forEach(b => out.push({ id: 'bid-' + b.id + b.submitted_at, from: ch(b.challenge_id), when: ago(b.submitted_at), text: `A bid is in${b.cost_rm ? `: ${ringgit(b.cost_rm)}${b.weeks ? `, ${b.weeks} weeks` : ''}` : ''}.`, go: 'challenges', at: +new Date(b.submitted_at) }));
    questions.forEach(x => out.push({ id: 'qna-' + x.id, from: ch(x.challenge_id), when: ago(x.asked_at), text: `A solver asks: “${x.question.length > 120 ? x.question.slice(0, 117) + '…' : x.question}”`, go: 'challenges', at: +new Date(x.asked_at) }));
    projects.forEach(g => [].concat(g.milestones || []).filter(m => m && m.status === 'delivered').forEach(m => out.push({ id: `ms-${g.id}-${m.n}`, from: ch(g.challenge_id), when: 'now', text: `${g.solver_name || 'The solver'} delivered “${m.title}”. Check it.`, go: 'challenges', at: Date.now() })));
    return out.sort((a, b) => b.at - a.at);
  }

  // answers to what this person asked an admin for, in the last two weeks
  async function answerNotes() {
    const me = ME.id, since = new Date(Date.now() - 14 * 864e5).toISOString(), NAME = { client: 'organiser', expert: 'expert', partner: 'solution company' };
    const [roles, apps, claims] = await Promise.all([
      soft(db().from('role_requests').select('id,role,status,review_note,reviewed_at').eq('user_id', me).neq('status', 'pending').gte('reviewed_at', since)),
      soft(db().from('mentor_applications').select('id,status,review_note,reviewed_at').eq('user_id', me).neq('status', 'pending').gte('reviewed_at', since)),
      soft(db().from('claim_requests').select('id,status,review_note,reviewed_at,programs(name)').eq('user_id', me).neq('status', 'pending').gte('reviewed_at', since)),
    ]);
    const why = r => r.review_note ? ` Reason: ${r.review_note}` : '';
    const line = (r, id, yes, no, go) => ({ id: id + r.id, from: 'Admin', when: ago(r.reviewed_at), text: r.status === 'approved' ? yes : no + why(r), go: r.status === 'approved' ? go : null, ask: r.status !== 'approved', at: +new Date(r.reviewed_at) });
    return [...roles.map(r => line(r, 'role-', `You have the ${NAME[r.role]} role now.`, `Your request for the ${NAME[r.role]} role was turned down.`, HOME[r.role])),
      ...apps.map(r => line(r, 'app-', 'You are a mentor now.', 'Your request to be a mentor was turned down.', 'mentor')),
      ...claims.map(r => ({ ...line(r, 'claim-', `${(r.programs || {}).name || 'The competition'} is yours to manage now.`, `Your claim on ${(r.programs || {}).name || 'a competition'} was turned down.`, 'studio-manage'), ask: false }))];
  }
  // a team the agents suggested, and booked mentor time
  async function teamNotes() {
    const S = IB.student; if (!S || !S.on) return [];
    const mine = S.progs.filter(p => p.enrolled && p.myTeam), out = [], now = new Date().toISOString();
    const [props, slots] = await Promise.all([
      soft(db().from('team_proposals').select('id,program_id,name,created_at,team_proposal_answers(user_id)').eq('status', 'proposed').contains('members', [ME.id])),
      mine.length ? soft(db().from('mentor_slots').select('id,program_id,team_id,starts_at').eq('status', 'booked').gt('starts_at', now).in('team_id', mine.map(p => p.myTeam.id))) : [],
    ]);
    const prog = id => mine.find(p => p.dbId === id);
    props.filter(t => prog(t.program_id) && !(t.team_proposal_answers || []).some(a => a.user_id === ME.id)).forEach(t => out.push({ id: 'tp-' + t.id, from: prog(t.program_id).title, when: ago(t.created_at), text: `The agents suggest a team for you: ${t.name}. Say yes or no.`, ws: prog(t.program_id).id, tab: 'discussions', at: +new Date(t.created_at) }));
    slots.forEach(s => { const p = mine.find(x => x.myTeam.id === s.team_id); out.push({ id: 'ms-' + s.id, from: p.title, when: relDay(new Date(s.starts_at)), text: `Your team meets a mentor on ${day(s.starts_at)}, ${new Date(s.starts_at).toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' })}.`, ws: p.id, tab: 'discussions', at: Date.now() }); });
    return out;
  }
  async function solverNotes() {
    const all = await soft(db().rpc('my_invitations')), won = all.filter(x => x.decision === 'selected' && x.proposal);
    const over = won.length ? await soft(db().from('engagements').select('id,proposal_id,status,end_date').in('proposal_id', won.map(x => x.proposal.proposal_id)).neq('status', 'active').is('solver_rating', null)) : [];
    return over.map(g => ({ id: 'over-' + g.id, from: won.find(x => x.proposal.proposal_id === g.proposal_id).challenge.title, when: 'now', text: `The project ${g.status === 'done' ? 'is finished' : 'was cancelled'}. Rate the company.`, go: 'bridge-inbox', at: Date.now() })).concat(all.filter(x => (x.challenge || {}).status !== 'closed').filter(x => x.counterOpen || !x.decision && !x.proposal && !x.response && !x.deadlinePassed).map(x => {
      const at = x.sent_at || new Date().toISOString();
      return { id: (x.counterOpen ? `co-${x.proposal.counter_price}-` : 'inv-') + x.cand_id, from: x.challenge.title, when: ago(at), text: x.counterOpen ? `The company answers your bid with ${x.proposal.counter_price ? ringgit(x.proposal.counter_price) : 'other terms'}.` : `${x.challenge.owner} invites you to bid.`, go: 'bridge-inbox', at: +new Date(at) };
    }));
  }
  async function mentorNotes() {
    const [invites, slots] = await Promise.all([
      soft(db().from('mentor_invites').select('id,created_at,programs(name)').eq('mentor_id', ME.id).eq('status', 'invited')),
      soft(db().from('mentor_slots').select('id,starts_at,topic,teams(team_name)').eq('mentor_id', ME.id).eq('status', 'booked').gt('starts_at', new Date().toISOString())),
    ]);
    return [...invites.map(i => ({ id: 'mi-' + i.id, from: (i.programs || {}).name || 'A competition', when: ago(i.created_at), text: 'The organiser invites you to mentor.', go: 'mentor', at: +new Date(i.created_at) })),
      ...slots.map(s => ({ id: 'mb-' + s.id + ((s.teams || {}).team_name || ''), from: (s.teams || {}).team_name || 'A team', when: relDay(new Date(s.starts_at)), text: `Booked your time on ${day(s.starts_at)}${s.topic ? `: “${s.topic}”` : '.'}`, go: 'mentor', at: Date.now() }))];
  }
  async function adminNotes() {
    const wait = (t, col = 'status') => soft(db().from(t).select('id,created_at').eq(col, 'pending').order('created_at', { ascending: false }).limit(50));
    const [roles, apps, claims] = await Promise.all([wait('role_requests'), wait('mentor_applications'), wait('claim_requests')]);
    return [['roles', roles, 'person asks', 'people ask', 'for a role.'], ['mentors', apps, 'person wants', 'people want', 'to be a mentor.'], ['claims', claims, 'person claims', 'people claim', 'a competition.']].filter(x => x[1].length)
      .map(([tab, rows, one, many, end]) => ({ id: tab + '-' + rows[0].id, from: 'Review queue', when: ago(rows[0].created_at), text: `${rows.length} ${rows.length === 1 ? one : many} ${end}`, go: 'admin-review', rv: tab, at: +new Date(rows[0].created_at) }));
  }

  // ---------- read or not ----------
  const key = () => 'ib-bell-' + ME.id;
  const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(key()) || '[]')); } catch (e) { return new Set(); } };
  const markRead = () => { try { localStorage.setItem(key(), JSON.stringify([...new Set([...items.map(n => n.id), ...seen()])].slice(0, 300))); } catch (e) {} paint(); };
  function paint() {
    const s = seen(), n = items.filter(x => !s.has(x.id)).length;
    bell.classList.toggle('has-dot', n > 0);
    bell.setAttribute('aria-label', n ? `Notifications, ${n} new` : 'Notifications');
  }
  async function load() {
    if (!ME || !role) return;
    last = Date.now(); who = ME.id + role;
    const FOR = { student: [teamNotes, studentNotes], client: [hostNotes], admin: [adminNotes, hostNotes], expert: [solverNotes], partner: [solverNotes], mentor: [mentorNotes] };
    const got = (await Promise.all([answerNotes, ...(FOR[role] || [])].map(f => f()))).flat();
    if (who === (ME && ME.id + role)) { items = got; paint(); }
  }

  // ---------- the bell ----------
  bell.addEventListener('click', async e => {
    if (!ME) return;                       // signed out: the page's own sample
    e.stopImmediatePropagation();
    await load();
    const s = seen(), top = items.slice(0, 8);
    openModal(`<h2 id="modal-title">Notifications</h2>
      ${top.length ? `<div class="thread">${top.map((n, i) => `<div class="msg">${avatar(n.from, 36)}<div class="msg-body"><header><b>${esc(n.from)}</b><span>${esc(n.when)}${s.has(n.id) ? '' : ' · new'}</span></header><p>${esc(n.text)} <button class="link-btn" type="button" data-note="${i}" style="padding:0;font-size:inherit">Open</button></p></div></div>`).join('')}</div>${items.length > 8 ? `<p class="muted" style="font-size:12.5px;margin:0">${items.length - 8} more not shown.</p>` : ''}` : '<div class="empty">Nothing needs you right now.</div>'}
      <div class="modal-actions"><button class="btn primary" type="button" id="bell-read">${top.length ? 'Mark all as read' : 'Close'}</button></div>`);
    $('#bell-read').onclick = () => { markRead(); closeModal(); };
    document.querySelectorAll('#modal-body [data-note]').forEach(b => b.onclick = () => {
      const n = top[b.dataset.note]; markRead(); closeModal();
      if (n.prog && IB.staff) IB.staff.mgCur = n.prog;
      if (n.rv && IB.staff) IB.staff.rv = n.rv;
      if (n.ask && IB.requests) IB.requests.askRole();
      else if (n.ws && IB.openWorkspace) { IB.openWorkspace(n.ws); if (n.tab) setTab('programs', n.tab); }
      else if (VIEW_ROLES[n.go] && !VIEW_ROLES[n.go].some(r => MY_ROLES.includes(r))) location.reload();   // a role given a moment ago: read it from the server
      else { go(n.go || 'programs'); if (n.tab) setTab('mph', n.tab); }
    });
  }, true);

  bell.classList.remove('has-dot');
  const route0 = route;
  route = function (v) {
    route0(v);
    if (ME && role && (who !== ME.id + role || Date.now() - last > 2e4)) setTimeout(load, 900);   // after the page itself has loaded its rows
  };
})();
