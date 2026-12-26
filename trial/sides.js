/* IndustryBridge · trial: the expert, the solution company, the mentor and the admin, and what they share with the other sides:
 * price talks, my agent, a team from the agents, time with a mentor, the poster, asking for a role.
 *  - The step rules are the ones in supabase/migrations (offers, personal_agents, team_builder, posters, entrances).
 *  - The agents are the server's own (negotiation, team_builder, poster in agents.js); their model answers come from the router.
 *  - Whoever the visitor is not (the company, a team mate, an organiser, a team that needs a mentor) answers by a fixed rule after a
 *    few seconds. Every such answer is marked "demo rule" in the list of what happened.
 */
const SOLVER = new Set(['expert', 'partner']);
const same = (a, b) => a != null && a === b;

/** What the agents already did in the sample story, for the person this side belongs to. */
export function storyOf(recorded, kind) {
  const s = recorded.story || {};
  if (SOLVER.has(kind)) return s.solver || {};
  if (kind !== 'admin') return s[kind] || {};
  const { company: c = {}, organiser: o = {} } = s, pick = (x, names) => Object.fromEntries(names.filter(n => x[n]).map(n => [n, x[n]]));
  return { ...pick(c, ['challenges', 'challenge_briefs', 'candidates', 'invitations', 'proposals']), ...pick(o, ['ai_plans', 'ai_jury_reviews', 'scores']),
    agent_runs: [...(c.agent_runs || []), ...(o.agent_runs || [])] };
}

/** A solver only has what the server would show: the own place on the lists, and a deadline that is still ahead. */
export function openSide(t, kind, me) {
  if (!SOLVER.has(kind)) return;
  const mine = new Set([...t.experts, ...t.partners].filter(x => x.claimed_by === me).map(x => x.id));
  const cands = t.candidates = t.candidates.filter(k => mine.has(k.expert_id || k.partner_id)), ids = new Set(cands.map(k => k.id)), chs = new Set(cands.map(k => k.challenge_id));
  for (const n of ['invitations', 'proposals', 'offers', 'qna']) t[n] = t[n].filter(r => ids.has(r.candidate_id));
  t.challenges = t.challenges.filter(c => chs.has(c.id));
  t.challenge_briefs = t.challenge_briefs.filter(b => chs.has(b.challenge_id));
  t.agent_runs = [];
  const soon = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
  for (const c of t.challenges) if (c.bid_deadline && c.bid_deadline < soon) c.bid_deadline = soon;
}

const OPEN = ['invited', 'receiving', 'comparing', 'selecting', 'negotiating'];
const SLOT_TOPICS = ['Our model calls every scratch a crack. How do we show it the difference?', 'How do people on a real line test a camera before they trust it?'];

/**
 * w: the pieces of world.js this file works with. actor() is whoever is being answered: the visitor, a demo person or "server";
 * as(who, fn) runs fn as that person.
 */
export function createSides(w) {
  const { kind, me, rest, store, one, set, cand, stop, now, clip, sleep, pace, say, addJob, bridge, actor, as, agents, late, decision, counterOpen, vsMarket, publicChallenge, bidJson, site } = w;
  const rows = (t, f) => store.get(t).filter(f), first = (t, f) => store.get(t).find(f) || null;
  const server = () => actor() === 'server';
  const card = id => first('profile_cards', c => c.id === id) || {}, nameOf = id => String(card(id).full_name || 'Somebody').replace(/ \(demo[^)]*\)/, '');
  const rm = n => 'RM ' + Number(n).toLocaleString('en-MY');

  /* ---------------- who is who ---------------- */
  const ownerOf = k => { const s = one('experts', k.expert_id) || one('partners', k.partner_id); return s && s.claimed_by; };
  const isSolver = k => !!k && same(ownerOf(k), actor());
  const owns = ch => { const c = one('challenges', ch); return !!c && c.owner_id === actor(); };
  const solves = g => isSolver(one('candidates', (one('proposals', g.proposal_id) || {}).candidate_id));
  const project = id => { const g = one('engagements', id); if (!g || !owns(g.challenge_id) && !solves(g)) stop('not found', 404); return g; };
  const hosts = id => { const g = one('programs', id); return !!g && (server() || g.host_id === actor()); };
  const invited = k => { const i = first('invitations', x => x.candidate_id === k.id); return !!(i && (i.sent_at || i.response)) || store.get('proposals').some(p => p.candidate_id === k.id); };
  const inTeam = t => store.get('team_members').some(m => m.team_id === t && m.user_id === actor());
  const soloTeam = (program, user) => { const m = first('team_members', x => x.program_id === program && x.user_id === user);
    return m && rows('team_members', x => x.team_id === m.team_id).length === 1 ? m.team_id : null; };

  const rpc = {
    /* ---- 20261224200000_entrances.sql ---- */
    my_invitations: () => rows('candidates', k => isSolver(k) && invited(k)).map(r => {
      const k = cand(r.id), c = one('challenges', k.challenge_id), p = first('proposals', x => x.candidate_id === k.id), i = first('invitations', x => x.candidate_id === k.id) || {};
      return { cand_id: k.id, solver_type: k.solver_type, solver_name: k.solver_name, score: k.score, evidence: k.evidence, sent_at: k.sent_at, response: k.response, subject: i.subject, body: i.body,
        challenge: publicChallenge(c), deadlinePassed: late(c), proposal: bidJson(p) || null, counterOpen: counterOpen(p), decision: decision(c, p),
        answers: rows('qna', q => q.candidate_id === k.id && q.answer).length };
    }).sort((a, b) => String(b.sent_at).localeCompare(String(a.sent_at))),
    request_role({ p_role, p_organisation, p_message = null, p_expert = null, p_partner = null }) {
      const claimed = { expert: 'experts', partner: 'partners' }[p_role], profile = p_role === 'expert' ? p_expert : p_role === 'partner' ? p_partner : null;
      if (!['client', 'expert', 'partner'].includes(p_role)) stop('Choose the role you need.');
      if (store.get('user_roles').some(r => r.user_id === me && r.role === p_role) && (!claimed || store.get(claimed).some(x => x.claimed_by === me))) stop('You already have this role.');
      if (store.get('role_requests').some(r => r.user_id === me && r.role === p_role && r.status === 'pending')) stop('You already asked for this role. An admin will answer.');
      if (clip(p_organisation, 160).length < 2) stop('Add your organisation.');
      if (profile) {
        const x = one(claimed, profile);
        if (!x || x.hidden) stop('This profile is not in the directory.');
        if (x.claimed_by && x.claimed_by !== me) stop('Somebody has already claimed this profile. Write to an admin if it is yours.');
      }
      return rest.insert('role_requests', { user_id: me, role: p_role, organisation: clip(p_organisation, 160), message: clip(p_message, 600) || null,
        expert_id: p_role === 'expert' ? profile : null, partner_id: p_role === 'partner' ? profile : null })[0].id;
    },
    decide_role_request({ p_request, p_approve, p_note = null, p_expert = null, p_partner = null }) {
      const r = one('role_requests', p_request);
      if (kind !== 'admin') stop('Only an admin can answer a request.');
      if (!r) stop('This request does not exist.', 404);
      if (r.status !== 'pending') stop('This request was already answered.');
      const table = { expert: 'experts', partner: 'partners' }[r.role], profile = p_approve ? (r.role === 'expert' ? p_expert || r.expert_id : r.role === 'partner' ? p_partner || r.partner_id : null) : null;
      if (profile) {
        const x = one(table, profile);
        if (!x || (x.claimed_by && x.claimed_by !== r.user_id)) stop('Another account has claimed this profile.');
        set(table, profile, { claimed_by: r.user_id });
      }
      if (p_approve) rest.insert('user_roles', { user_id: r.user_id, role: r.role }, { conflict: ['user_id', 'role'], ignore: true });
      set('role_requests', r.id, { status: p_approve ? 'approved' : 'rejected', review_note: clip(p_note, 300) || null, reviewed_by: me, reviewed_at: now(), ...(profile ? { [r.role + '_id']: profile } : {}) });
      return { ok: true, status: p_approve ? 'approved' : 'rejected', linked: !!profile };
    },
    team_mentor_slots({ p_team }) {
      const t = one('teams', p_team);
      if (!t || !inTeam(p_team)) return [];
      return rows('mentor_slots', s => s.starts_at > now() && (s.status === 'booked' ? s.team_id === t.id : s.status === 'open' && s.mentor_id !== actor() && onProgram(s, t.program_id)))
        .sort((a, b) => a.starts_at < b.starts_at ? -1 : 1).map(s => { const m = first('mentors', x => x.user_id === s.mentor_id) || {}, mine = s.team_id === t.id;
          return { id: s.id, starts_at: s.starts_at, ends_at: s.ends_at, kind: s.kind, mine, topic: mine ? s.topic : null, meeting_link: mine ? s.meeting_link : null, mentor_id: s.mentor_id,
            mentor: card(s.mentor_id).full_name || 'Mentor', organization: m.organization, expertise: m.expertise }; });
    },
    book_mentor_slot({ p_slot, p_team, p_topic }) {
      const s = one('mentor_slots', p_slot), t = one('teams', p_team), topic = clip(p_topic, 300).replace(/\s+/g, ' ');
      if (!t || !inTeam(p_team)) stop('Only a member of the team can book for it.');
      if (!s) stop('This slot does not exist.', 404);
      if (s.status !== 'open') stop('Another team has just taken this slot. Pick another one.');
      if (s.starts_at <= now()) stop('This slot has already started.');
      if (s.mentor_id === actor()) stop('You cannot book your own slot.');
      if (!onProgram(s, t.program_id)) stop('This mentor is not on your program.');
      if (topic.length < 5) stop('Write in a few words what you need help with.');
      if (rows('mentor_slots', x => x.team_id === t.id && x.status === 'booked' && x.starts_at > now()).length >= 2) stop('Your team already has two meetings booked. Go to one, or cancel it, before you book the next.');
      set('mentor_slots', s.id, { status: 'booked', team_id: t.id, booked_by: actor(), topic });
      return { ok: true, slot_id: s.id, starts_at: s.starts_at, meeting_link: s.meeting_link };
    },
    cancel_mentor_booking({ p_slot }) {
      const s = one('mentor_slots', p_slot);
      if (!s || s.status !== 'booked' || !s.team_id || !inTeam(s.team_id)) stop('Your team has not booked this slot.');
      set('mentor_slots', s.id, { status: 'open', team_id: null, booked_by: null, topic: null });
    },
    hall_pool({ p_program }) {
      const c = rows('hall_consents', x => x.program_id === p_program);
      return { waiting: c.filter(x => soloTeam(p_program, x.user_id)).length, joined: c.some(x => x.user_id === actor()) };
    },

    /* ---- 20261225500000_engagement_progress.sql ---- */
    engagement_milestone({ p_id, p_n, p_status }) {
      const g = project(p_id), old = g.milestones.find(m => m.n === p_n);
      if (g.status !== 'active') stop('This project is closed.');
      if (!old) stop(`There is no milestone ${p_n}.`);
      if (!(solves(g) && old.status === 'pending' && p_status === 'delivered' || owns(g.challenge_id) && old.status === 'delivered' && ['done', 'pending'].includes(p_status))) stop('This step is not possible.');
      return set('engagements', g.id, { milestones: g.milestones.map(m => m.n === p_n ? { ...m, status: p_status } : m) })[0].milestones;
    },
    engagement_close({ p_id, p_status }) {
      const g = project(p_id);
      if (!owns(g.challenge_id)) stop('not found', 404);
      if (g.status !== 'active') stop('This project is closed.');
      if (!['done', 'cancelled'].includes(p_status)) stop('Unknown status.');
      if (p_status === 'done' && g.milestones.some(m => m.status !== 'done')) stop('Accept every milestone first.');
      set('engagements', g.id, { status: p_status, end_date: now().slice(0, 10) });
    },
    engagement_rate({ p_id, p_stars }) {
      const g = project(p_id);
      if (g.status === 'active') stop('You can rate the project after it has ended.');
      if (!(p_stars >= 1 && p_stars <= 5)) stop('Give 1 to 5 stars.');
      set('engagements', g.id, { [owns(g.challenge_id) ? 'client_rating' : 'solver_rating']: p_stars });
    },

    /* ---- 20261212300200_team_builder.sql ---- */
    hall_join({ p_program }) {
      if (!soloTeam(p_program, actor())) stop('Register for this program on your own first; people already in a team are not matched.');
      rest.insert('hall_consents', { program_id: p_program, user_id: actor() }, { conflict: ['program_id', 'user_id'], ignore: true });
    },
    hall_leave({ p_program }) { rest.remove('hall_consents', c => c.program_id === p_program && c.user_id === actor()); },
    request_team_building({ p_program }) {
      const n = rpc.hall_pool({ p_program });
      if (!n.joined && !hosts(p_program)) stop('Join the hall for this program first.');
      if (n.waiting < 3) stop(`Not enough people in the hall yet (${n.waiting} waiting).`);
      if (!store.get('jobs').some(j => j.kind === 'hall.teams' && ['queued', 'running'].includes(j.status) && j.payload.program_id === p_program)) addJob('hall.teams', { program_id: p_program });
    },
    answer_team({ p_proposal, p_answer }) {
      const p = one('team_proposals', p_proposal);
      if (!p || !p.members.includes(actor())) stop('team proposal not found');
      if (p.status !== 'proposed') stop(`This team proposal is already ${p.status}.`);
      if (!['accepted', 'declined'].includes(p_answer)) stop('Answer accepted or declined.');
      rest.insert('team_proposal_answers', { proposal_id: p.id, user_id: actor(), answer: p_answer, answered_at: now() }, { conflict: ['proposal_id', 'user_id'], merge: true });
      const declined = reason => { set('team_proposals', p.id, { status: 'declined', decided_at: now() }); return { status: 'declined', ...(reason ? { reason } : {}) }; };
      if (p_answer === 'declined') return declined();
      const yes = rows('team_proposal_answers', a => a.proposal_id === p.id && a.answer === 'accepted').length;
      if (yes < p.members.length) return { status: 'proposed', waiting_for: p.members.length - yes };
      if (p.members.some(m => !soloTeam(p.program_id, m))) return declined('a member joined another team meanwhile');
      const [leader, ...others] = p.members, keep = soloTeam(p.program_id, leader);
      for (const m of others) {
        const old = soloTeam(p.program_id, m);
        rest.remove('team_members', x => x.team_id === old && x.user_id === m);
        rest.remove('teams', x => x.id === old);
        rest.insert('team_members', { team_id: keep, program_id: p.program_id, user_id: m, role: 'member' });
      }
      set('teams', keep, { team_name: p.name, leader_id: leader });
      const [room] = rest.insert('rooms', { program_id: p.program_id, host_id: leader, description: p.why, status: 'closed', team_id: keep, is_demo: true });
      rest.insert('room_members', p.members.map(u => ({ room_id: room.id, user_id: u, role: u === leader ? 'host' : 'member', state: 'accepted', direction: 'invite', responded_at: now(), is_demo: true })));
      set('team_proposals', p.id, { status: 'formed', team_id: keep, decided_at: now() });
      rest.remove('hall_consents', c => c.program_id === p.program_id && p.members.includes(c.user_id));
      return { status: 'formed', team_id: keep, room_id: room.id };
    },

    /* ---- 20261215300100_personal_agents.sql, 20261215100100_offers.sql ---- */
    save_my_agent({ p_handle, p_topics = [], p_availability = null, p_auto_answer = false, p_paused = false }) {
      const handle = String(p_handle || '').trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(handle)) stop('The handle needs 3-40 lowercase letters, digits or dashes.');
      if (store.get('agent_settings').some(s => s.handle === handle && s.owner_id !== me)) stop('That handle is taken.');
      const [r] = rest.insert('agent_settings', { owner_id: me, handle, topics: p_topics || [], availability: clip(p_availability, 200) || null, auto_answer: !!p_auto_answer, paused: !!p_paused, is_demo: true },
        { conflict: ['owner_id'], merge: true });
      return { handle: r.handle, topics: r.topics, availability: r.availability, auto_answer: r.auto_answer, paused: r.paused };
    },
    set_my_floor({ p_floor_rm }) {
      if (p_floor_rm == null) rest.remove('offer_floors', f => f.owner_id === me);
      else if (!(Number(p_floor_rm) > 0)) stop('The lowest price must be above zero.');
      else rest.insert('offer_floors', { owner_id: me, floor_rm: Number(p_floor_rm), updated_at: now() }, { conflict: ['owner_id'], merge: true });
      return true;
    },
    start_negotiation({ p_ch, p_target_rm = null, p_max_rm = null }) {
      if (!owns(p_ch)) stop('Only the client can start a negotiation.');
      const c = one('challenges', p_ch);
      if (!OPEN.includes(c.status)) stop(`This challenge is not open for offers (${c.status}).`);
      if ((p_target_rm != null && p_target_rm <= 0) || (p_max_rm != null && p_max_rm <= 0) || (p_target_rm != null && p_max_rm != null && p_max_rm < p_target_rm)) stop('Give a target and a ceiling above zero, ceiling at least the target.');
      if (p_target_rm != null || p_max_rm != null) rest.insert('procurement_limits', { challenge_id: c.id, target_rm: p_target_rm, max_rm: p_max_rm, set_by: actor(), updated_at: now() }, { conflict: ['challenge_id'], merge: true });
      const run = store.get('jobs').find(j => j.kind === 'offers.negotiate' && ['queued', 'running'].includes(j.status) && j.payload.challenge_id === c.id);
      return run ? run.id : addJob('offers.negotiate', { challenge_id: c.id });
    },
    make_offer({ p_candidate, p_side, p_price_rm, p_terms = null, p_note = null, p_weeks = null, p_agent = null }) {
      const price = Number(p_price_rm), k = one('candidates', p_candidate), c = k && one('challenges', k.challenge_id);
      if (!['solver', 'client'].includes(p_side)) stop('side must be solver or client.');
      if (!(price > 0)) stop('The price must be above zero.');
      if (!k) stop('No such candidate.');
      if (!server() && p_side === 'solver' && !isSolver(k)) stop('Only the invited solver can offer here.');
      if (!server() && p_side === 'client' && !owns(c.id)) stop('Only the client can counter here.');
      if (!OPEN.includes(c.status)) stop(`This challenge is not open for offers (${c.status}).`);
      const owner = ownerOf(k), thread = rows('offers', o => o.candidate_id === k.id);
      if (!owner) stop('This solver has not claimed their profile, so no agent can offer for them.');
      if (thread.some(o => o.status === 'accepted')) stop('An offer in this thread was already accepted.');
      const live = side => thread.filter(o => o.side === side && o.status !== 'refused').length, counters = live('client');
      if (p_side === 'client' && !live('solver')) stop('The solver has not made an offer yet.');
      if (p_side === 'client' && counters >= 3) stop('The client may counter at most 3 times.');
      const floor = first('offer_floors', f => f.owner_id === owner), low = !!floor && price < Number(floor.floor_rm);
      if (!low) rest.update('offers', o => o.candidate_id === k.id && o.status === 'open', { status: 'countered', decided_at: now() });
      const [o] = rest.insert('offers', { challenge_id: c.id, candidate_id: k.id, round: counters + 1, side: p_side, price_rm: price, weeks: p_weeks, terms: clip(p_terms, 2000) || null, note: clip(p_note, 2000) || null,
        agent: clip(p_agent, 80) || null, status: low ? 'refused' : 'open', refusal: low ? 'below_floor' : null, created_by: server() ? null : actor(), decided_at: low ? now() : null, is_demo: true });
      if (!low && p_side === 'client' && c.status !== 'negotiating') set('challenges', c.id, { status: 'negotiating' });
      if (!low && actor() === me) addJob('trial.offer_reply', { candidate_id: k.id });
      return { ok: !low, offer_id: o.id, round: o.round, status: o.status, reason: o.refusal };
    },
    /** An accepted price becomes the solver's bid (20261224900000_deal_to_bid.sql). */
    respond_offer({ p_offer, p_action }) {
      const o = one('offers', p_offer);
      if (!['accept', 'decline', 'withdraw'].includes(p_action)) stop('action must be accept, decline or withdraw.');
      if (!o) stop('No such offer.');
      const side = isSolver(one('candidates', o.candidate_id)) ? 'solver' : owns(o.challenge_id) ? 'client' : null;
      if (!server() && !side) stop('This offer is not yours to answer.');
      if (p_action === 'accept' && server()) stop('Only a person can accept an offer; agents cannot.');
      if (p_action !== 'withdraw' && side === o.side) stop(`You cannot ${p_action} your own offer.`);
      if (p_action === 'withdraw' && side && side !== o.side) stop('You can only withdraw your own offer.');
      if (o.status !== 'open') stop(`This offer is no longer open (${o.status}).`);
      const status = { accept: 'accepted', decline: 'declined', withdraw: 'withdrawn' }[p_action];
      set('offers', o.id, { status, decided_by: server() ? null : actor(), decided_at: now() });
      if (status === 'accepted') dealToBid(o);
      return { ok: true, offer_id: o.id, status };
    },

    /* ---- 20261212000800_posters.sql, 20261212000900_poster_templates.sql ---- */
    request_poster({ p_program, p_wishes = null }) {
      if (!hosts(p_program)) stop('only the program host can make a poster');
      const run = first('posters', p => p.program_id === p_program && p.status === 'generating');
      if (run) return run.id;
      const [p] = rest.insert('posters', { program_id: p_program, requested_by: me, wishes: clip(p_wishes, 500) || null, is_demo: true });
      addJob('poster.design', { poster_id: p.id, program_id: p_program });
      return p.id;
    },
    choose_poster({ p_poster, p_draft, p_template }) {
      const p = ready(p_poster), d = p.drafts[p_draft];
      if (!agents.POSTER_TEMPLATES.includes(p_template)) stop('unknown template');
      if (!d || !d.qa || !d.qa.ok) stop('pick one of the checked backgrounds');
      set('posters', p.id, { template: p_template, chosen: p_draft, image_url: null, image_model: 'code:' + d.style, step: 'done', error: null });
    },
    request_ai_backgrounds() { stop('New AI pictures are drawn on the live site only. The backgrounds here are drawn by code, as on the live site.'); },
    approve_poster({ p_poster }) {
      const p = ready(p_poster);
      if (p.chosen == null) stop('pick a background and a template first');
      set('posters', p.id, { status: 'approved' });
    },
  };
  function dealToBid(o) {
    const c = one('challenges', o.challenge_id), p = first('proposals', x => x.candidate_id === o.candidate_id), cost_rm = Number(o.price_rm);
    if (p && ['selected', 'not_selected'].includes(p.status)) return;
    const f = { cost_rm, vs_market: vsMarket(c, cost_rm), status: 'submitted', submitted_at: now(), decided_at: null, ...(o.weeks ? { weeks: o.weeks } : {}) };
    if (p) set('proposals', p.id, { ...f, ...(counterOpen(p) ? { counter_price: cost_rm, counter_status: 'accepted' } : {}) });
    else {
      const said = rows('offers', x => x.candidate_id === o.candidate_id && x.side === 'solver' && x.status !== 'refused'), last = k => (said.filter(x => x[k]).pop() || {})[k];
      rest.insert('proposals', { challenge_id: c.id, candidate_id: o.candidate_id, bid_round: 1, payment_terms: 'by_milestone', ...f, weeks: f.weeks || last('weeks') || null,
        approach: clip(last('terms') || 'As agreed in the price talks.', 600), team: 'To be confirmed', ip_terms: 'To be agreed' });
    }
    rest.insert('invitations', { candidate_id: o.candidate_id, response: 'interested', responded_at: now() }, { conflict: ['candidate_id'], merge: true });
    if (c.status === 'invited') set('challenges', c.id, { status: 'receiving' });
  }
  /** A declined invitation ends its price talk too. */
  function endTalk(candidate_id) {
    for (const o of rows('offers', x => x.candidate_id === candidate_id && x.status === 'open')) set('offers', o.id, { status: o.side === 'solver' ? 'withdrawn' : 'declined', decided_at: now() });
  }
  function ready(id) {
    const p = one('posters', id);
    if (!p || !hosts(p.program_id)) stop('poster not found');
    if (p.status !== 'ready') stop('poster is not ready');
    return p;
  }
  /** A slot is for one program, or for every program the mentor has accepted. */
  const onProgram = (s, program) => s.program_id ? s.program_id === program
    : store.get('mentor_invites').some(i => i.program_id === program && i.mentor_id === s.mentor_id && i.status === 'accepted');

  /* ---------------- the other people: fixed rules, no model ---------------- */
  const rule = (who, text) => say(who, text, { how: 'rule' });
  const COMPANY = 'The company';
  const jobs = {
    /** The company answers a bid: it bargains once (a tenth off), then takes the bid. */
    async 'trial.company_reply'({ candidate_id }) {
      await sleep(5000 * pace);
      const p = first('proposals', x => x.candidate_id === candidate_id), c = p && one('challenges', p.challenge_id);
      if (!p || p.status !== 'submitted' || decision(c, p) || counterOpen(p)) return;
      if (p.counter_status || rows('offers', o => o.candidate_id === candidate_id).some(o => o.status === 'accepted')) { as(c.owner_id, () => bridge.clientAccept({ ch: c.id, proposal_id: p.id })); return rule(COMPANY, 'accepted your bid'); }
      const price = Math.max(500, Math.round(Number(p.cost_rm) * .9 / 500) * 500);
      as(c.owner_id, () => bridge.clientCounter({ ch: c.id, proposal_id: p.id, counter_price: price, counter_note: 'Your plan fits. Can you do it for this price if we pay by milestone?' }));
      rule(COMPANY, `answered your bid with ${rm(price)}`);
    },
    async 'trial.company_answer'({ qna_id }) {
      await sleep(4000 * pace);
      const x = one('qna', qna_id);
      if (!x || x.answer) return;
      as(one('challenges', x.challenge_id).owner_id, () => bridge.clientAnswer({ ch: x.challenge_id, qna_id,
        answer: 'Good question. What we can share now is in the brief. For the rest, write your assumption into the bid and we confirm it when we start.' }));
      rule(COMPANY, 'answered your question');
    },
    /** Price talks: a person made an offer by hand, or the agents ended on one. The person on the other side answers it. */
    async 'trial.offer_reply'({ candidate_id }) {
      await sleep(5000 * pace);
      const k = one('candidates', candidate_id), thread = rows('offers', o => o.candidate_id === k.id), o = thread.filter(x => x.status === 'open').pop();
      const c = one('challenges', k.challenge_id), theirs = SOLVER.has(kind) ? 'solver' : 'client';   // the side of the visitor
      if (!o || o.side !== theirs || !OPEN.includes(c.status)) return;
      const live = side => thread.filter(x => x.side === side && x.status !== 'refused'), price = Number(o.price_rm);
      if (theirs === 'client') {   // the solver: yes when it is close to the last offer, half way otherwise, never under the own floor
        const owner = ownerOf(k), who = cand(k.id).solver_name, last = Number((live('solver').pop() || o).price_rm), floor = Number((first('offer_floors', f => f.owner_id === owner) || {}).floor_rm) || 0;
        const next = Math.max(floor, Math.round((last + price) / 2 / 500) * 500);
        if (price >= last * .93 || next <= price) { as(owner, () => rpc.respond_offer({ p_offer: o.id, p_action: 'accept' })); return rule(who, `accepted ${rm(price)}`); }
        as(owner, () => rpc.make_offer({ p_candidate: k.id, p_side: 'solver', p_price_rm: next, p_note: 'This is what I can do for the same work.', p_weeks: o.weeks }));
        return rule(who, `cannot do ${rm(price)} and offers ${rm(next)}`);
      }
      const lim = agents.limitsFor(c, first('procurement_limits', l => l.challenge_id === c.id)), n = live('client').length, next = agents.counterPrice(lim, price, n + 1);
      const act = fn => as(c.owner_id, fn);
      if (next === null) { act(() => rpc.respond_offer({ p_offer: o.id, p_action: 'accept' })); addJob('trial.company_reply', { candidate_id: k.id }); return rule(COMPANY, `accepted ${rm(price)}`); }
      if (n >= 3) { act(() => rpc.respond_offer({ p_offer: o.id, p_action: 'decline' })); return rule(COMPANY, `declined ${rm(price)}: it has no counter-offer left`); }
      act(() => rpc.make_offer({ p_candidate: k.id, p_side: 'client', p_price_rm: next, p_note: 'Can we meet here?', p_weeks: o.weeks }));
      rule(COMPANY, `answered with ${rm(next)}`);
    },
    /** The other students in a suggested team say yes, one after the other. */
    async 'trial.team_answers'({ proposal_id }) {
      const said = id => store.get('team_proposal_answers').some(a => a.proposal_id === proposal_id && a.user_id === id);
      for (const id of one('team_proposals', proposal_id).members.filter(m => m !== me)) {
        await sleep(3500 * pace);
        const p = one('team_proposals', proposal_id);
        if (p.status !== 'proposed' || said(id)) continue;
        as(id, () => rpc.answer_team({ p_proposal: p.id, p_answer: 'accepted' }));
        rule(nameOf(id), `said yes to ${p.name}`);
      }
    },
    /** A demo team books a time the mentor has just added. The first two only, so the list does not fill up by itself. */
    async 'trial.team_books'({ slot_id }) {
      await sleep(6000 * pace);
      const s = one('mentor_slots', slot_id), topic = SLOT_TOPICS.find(t => !store.get('mentor_slots').some(x => x.topic === t));
      if (!s || s.status !== 'open' || !topic) return;
      const team = store.get('teams').find(t => onProgram(s, t.program_id) && t.leader_id !== me && (one('programs', t.program_id) || {}).status === 'open'
        && !store.get('mentor_slots').some(x => x.team_id === t.id && x.status === 'booked'));
      if (!team) return;
      as(team.leader_id, () => rpc.book_mentor_slot({ p_slot: s.id, p_team: team.id, p_topic: topic }));
      rule(nameOf(team.leader_id), 'booked your free time');
    },
    /** The project runs: a demo solver delivers the next milestone, a demo company accepts it and ends the project after the last one. */
    async 'trial.project'({ engagement_id }) {
      await sleep(6000 * pace);
      const g = one('engagements', engagement_id), k = g && one('candidates', (one('proposals', g.proposal_id) || {}).candidate_id);
      if (!k || g.status !== 'active') return;
      if (kind === 'company') {
        const m = !g.milestones.some(x => x.status === 'delivered') && g.milestones.find(x => x.status === 'pending');
        if (!m) return;
        as(ownerOf(k), () => rpc.engagement_milestone({ p_id: g.id, p_n: m.n, p_status: 'delivered' }));
        return rule(g.solver_name, `delivered “${m.title}”`);
      }
      const owner = one('challenges', g.challenge_id).owner_id, m = g.milestones.find(x => x.status === 'delivered');
      if (m) { as(owner, () => rpc.engagement_milestone({ p_id: g.id, p_n: m.n, p_status: 'done' })); rule(COMPANY, `accepted “${m.title}”`); }
      if (one('engagements', g.id).milestones.every(x => x.status === 'done')) { as(owner, () => rpc.engagement_close({ p_id: g.id, p_status: 'done' })); rule(COMPANY, 'ended the project'); }
    },
    async 'trial.invite_answer'({ invite_id }) {
      await sleep(5000 * pace);
      const i = one('mentor_invites', invite_id), g = i && one('programs', i.program_id);
      if (!i || !['invited', 'requested'].includes(i.status)) return;
      const asked = i.status === 'requested';
      set('mentor_invites', i.id, { status: 'accepted', responded_at: now() });
      rule(asked ? nameOf(g.host_id) : nameOf(i.mentor_id), asked ? `took you on as a mentor of ${g.name}` : `will mentor ${g.name}`);
    },
  };

  /** What sets those answers off. actor() is the visitor only while the visitor's own request is being written. */
  function onWrite(table, op, row, before) {
    if (table === 'posters' && row.layers && row.layers.facts && row.layers.facts.link) row.layers.facts.link = `${site}?program=${encodeURIComponent((one('programs', row.program_id) || {}).code || row.program_id)}`;
    if (table === 'team_proposals' && op === 'INSERT' && kind === 'student' && row.members.includes(me)) addJob('trial.team_answers', { proposal_id: row.id });
    if (table === 'engagements' && op === 'UPDATE' && row.status === 'active' && (kind === 'company' ? row.milestones.some(m => m.status === 'pending') : row.milestones.some(m => m.status === 'delivered'))) addJob('trial.project', { engagement_id: row.id });
    if (actor() !== me) return;
    if (SOLVER.has(kind)) {
      if (table === 'proposals' && row.status === 'submitted' && (op === 'INSERT' || row.submitted_at !== before.submitted_at)) addJob('trial.company_reply', { candidate_id: row.candidate_id });
      if (table === 'qna' && op === 'INSERT') addJob('trial.company_answer', { qna_id: row.id });
    }
    if (table === 'mentor_slots' && op === 'INSERT' && kind === 'mentor') addJob('trial.team_books', { slot_id: row.id });
    if (table === 'mentor_invites' && op === 'INSERT' && row.created_by === me) addJob('trial.invite_answer', { invite_id: row.id });
  }

  /** After the agents' price talks: where the solver's agent advised its owner to take the company's price, that person says yes, once. */
  function afterTalks(ch) {
    if (kind !== 'company' || store.get('offers').some(o => o.challenge_id === ch && o.status === 'accepted')) return;
    const k = store.get('candidates').find(x => x.challenge_id === ch && (rows('offers', o => o.candidate_id === x.id && o.status === 'open').pop() || {}).side === 'client');
    if (k) addJob('trial.offer_reply', { candidate_id: k.id });
  }

  /* ---------------- the line in the bar: what to try next ---------------- */
  function hint({ link, at, act, urgent = false }) {   // urgent: only what is waiting for an answer right now
    const t = n => store.get(n), running = k => t('jobs').some(j => j.kind === k && ['queued', 'running'].includes(j.status));
    const talks = side => t('offers').filter(o => o.status === 'open' && o.side === side && OPEN.includes(one('challenges', o.challenge_id).status));
    if (SOLVER.has(kind)) {
      const list = rpc.my_invitations(), room = x => `challenge.html?inv=${x.cand_id}`;
      if (running('trial.company_reply')) return 'The company is reading it. It answers by a fixed rule in a few seconds.';
      const counter = list.find(x => x.counterOpen), fresh = list.find(x => !x.proposal && x.response !== 'declined' && !x.decision), won = list.find(x => x.decision === 'selected');
      if (counter) return `The company made you a counter-offer. ${link(room(counter), 'Answer it')}: accept it, change your bid or withdraw.`;
      if (fresh) return `A company invited you. ${link(room(fresh), 'Read the problem')} and send a bid. It answers in a few seconds.`;
      if (talks('client').length) return `Your agent has been bargaining for you. ${link(at('offers'), 'See the price talks')}: only you can accept.`;
      if (won) return `You were chosen. ${link(room(won), 'See the project')}, or set the lowest price ${link(at('my-agent'), 'your agent')} may offer.`;
      return `${link(at('my-agent'), 'My agent')} holds your lowest price. No offer under it ever leaves.`;
    }
    if (kind === 'mentor') {
      if (running('trial.team_books')) return 'A team is looking at your free time. It books in a few seconds.';
      const desk = part => link(at('mentor'), 'Mentor desk', false, part);
      if (t('mentor_invites').some(i => i.mentor_id === me && i.status === 'invited')) return `An organiser asks for your help. ${link(at('mentor'), 'See the invite', false, '[data-md-inv][data-to=accepted]')} and accept it.`;
      const mine = new Set(t('mentor_comments').filter(c => c.author_id === me).map(c => c.submission_id));
      if (mine.size < 2) return `Two entries wait for your feedback on the ${desk('[data-md-review].primary')}. Tell one team what to do next.`;
      if (!t('mentor_slots').some(s => s.mentor_id === me && SLOT_TOPICS.includes(s.topic))) return `Add a free time on the ${desk('#view-mentor form input')}. A team books it and writes what it needs.`;
      return `A team booked you. Its question is on the ${desk('[data-md-cancel]')}.`;
    }
    if (kind === 'admin') {
      const wait = n => t(n).filter(r => r.status === 'pending').length;
      if (wait('role_requests')) return `${wait('role_requests') === 1 ? 'Somebody asks' : wait('role_requests') + ' people ask'} for a role. Answer on the ${link(at('admin-roles'), 'Roles page', false, '#view-admin-roles .btn.primary')}.`;
      if (t('programs').some(g => g.review_status === 'pending')) return `The site found a competition online. Publish or reject it in the ${link(at('admin-review'), 'Review queue')}.`;
      if (wait('claim_requests') || wait('mentor_applications')) return `Still waiting in the ${link(at('admin-review'), 'Review queue')}: ${[wait('claim_requests') && 'a claim', wait('mentor_applications') && 'a mentor application'].filter(Boolean).join(' and ')}.`;
      return `Every step of the agents is in ${link(at('admin-runs'), 'Agent runs')}, the whole platform on ${link(at('bridge-admin'), 'Bridge admin')}.`;
    }
    if (kind === 'student') {
      const p = t('team_proposals').filter(x => x.members.includes(me)).pop(), sprint = t('programs').find(g => g.code === 'P001'), open = text => act('team', text);
      if (running('hall.teams')) return 'The team builder is putting people together.';
      if (p && p.status === 'proposed') return t('team_proposal_answers').some(a => a.proposal_id === p.id && a.user_id === me) ? 'You said yes. The others answer one by one.' : `${open('Read the suggested team')} and say yes or no.`;
      if (urgent) return null;
      if (!p && sprint && soloTeam(sprint.id, me)) return `You are alone in the Smart Factory Sprint. ${open('Let the agents find you a team')}.`;
      if (!t('mentor_slots').some(s => s.status === 'booked' && s.team_id && inTeam(s.team_id))) return `${open('Book time with a mentor')} for your team, on the same Team tab.`;
    }
    if (kind === 'organiser') {
      const p = t('posters').filter(x => x.requested_by === me).pop(), manage = link(at('studio-manage'), 'Manage programs');
      if (!p) return `Let the agents make a poster: ${manage}, then Poster.`;
      if (p.status === 'ready') return `The poster is drawn. ${link(`poster/preview.html?poster=${p.id}&from=manage`, 'Choose a design')} and approve it.`;
    }
    if (kind === 'company') {
      if (running('offers.negotiate')) return `The agents are talking price. ${link(at('offers'), 'Watch the rounds')}.`;
      const deal = t('offers').find(o => o.status === 'accepted'), c = deal && one('challenges', deal.challenge_id);
      if (c && OPEN.includes(c.status)) return `A price of ${rm(deal.price_rm)} is agreed with ${cand(deal.candidate_id).solver_name.replace(/ \(demo.*/, '')}. Pick the bid in the ${link(`challenge.html?ch=${c.code || c.id}`, 'Bid Room')} to start.`;
      if (talks('solver').length) return `Offers are on the table in the ${link(at('offers'), 'price talks')}. Only you can accept one.`;
    }
    return null;
  }

  return { rpc, jobs, onWrite, afterTalks, endTalk, hint };
}
