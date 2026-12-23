/* IndustryBridge · trial: the Jira bridge without a Jira site.
 *
 * What runs here is the server's own code: the jira-bridge function that takes a work item in, and the agents that write
 * the comments (supabase/functions/_shared/jira_bridge.ts and agents/jira_notify.ts, bundled in agents.js). The database
 * rules of 20261223100100_jira_bridge.sql and 20261223100200_jira_send.sql are repeated below for the sample.
 * The Jira site itself is a stand-in: four sample work items (table trial_jira) and the three Automation rules, played by
 * this file. The page always says so.
 */
import { RestError } from './rest.js';
import { HARD, HUNTED } from './hackathon.js';

export const JIRA_SCHEMA = {
  jira_connections: { cols: { id: 'uuid', owner_id: 'uuid', name: 'text', hook_url: 'text', create_url: 'text', active: 'boolean', last_used_at: 'timestamp with time zone', created_at: 'timestamp with time zone' },
    defaults: { id: ['uuid'], created_at: ['now'], active: ['value', true] }, uniques: [['id']], pk: ['id'], cascade: [] },
  jira_links: { cols: { challenge_id: 'uuid', connection_id: 'uuid', issue_key: 'text', issue_url: 'text', created_at: 'timestamp with time zone' }, defaults: { created_at: ['now'] }, uniques: [['challenge_id']], pk: ['challenge_id'], cascade: ['challenge_id'] },
  jira_events: { cols: { ref: 'text', challenge_id: 'uuid', event: 'text', text: 'text', sent_at: 'timestamp with time zone', error: 'text', created_at: 'timestamp with time zone' }, defaults: { created_at: ['now'] }, uniques: [['ref']], pk: ['ref'], cascade: ['challenge_id'] },
  trial_jira: { cols: { key: 'text', title: 'text', description: 'text', labels: 'jsonb', comments: 'jsonb', created_at: 'timestamp with time zone' }, defaults: { created_at: ['now'], labels: ['value', []], comments: ['value', []] }, uniques: [['key']], pk: ['key'], cascade: [] },
};
const HOOK = 'https://api-private.atlassian.com/automation/webhooks/jira/trial/';   // never called: the stand-in answers
const TOKEN = 'ibj_' + '0'.repeat(64), CONNECTION = '7a1b0000-0000-4000-8000-00000000fac1';
export const LABEL = 'industrybridge';

/** The company's sample Jira project: one work item whose story is already told, and three that wait for the visitor. */
export function sampleJira(t, me, at) {
  const c = t.challenges.find(x => x.code === 'CH001');
  t.jira_connections = [{ id: CONNECTION, owner_id: me, name: 'Factory board (sample)', hook_url: HOOK + 'updates', create_url: HOOK + 'create', active: true, last_used_at: at, created_at: at }];
  t.jira_links = [{ challenge_id: c.id, connection_id: CONNECTION, issue_key: 'FAC-12', issue_url: null, created_at: at }];
  t.jira_events = [];
  t.trial_jira = [
    { key: 'FAC-12', title: c.title, description: c.problem_text, labels: [LABEL], comments: [], created_at: at },
    { key: 'FAC-15', title: 'Laser marks on small chips fail to scan at packing', labels: [], comments: [], created_at: at,
      description: 'Every chip carries a laser-marked lot code. At final packing the camera cannot read about 4% of them, so two people type around 900 codes a day by hand. '
        + 'Typing mistakes sent two wrong lots to a customer this year. The marks are 1.2 mm high, the contrast changes with the package material, and the line gives us 80 milliseconds per part. '
        + 'We have 60,000 saved images with the typed code. We want a reader that runs next to the line and says when it is not sure, instead of guessing.' },
    { ...HARD, labels: [], comments: [], created_at: at },
    { ...HUNTED, labels: [], comments: [], created_at: at },
  ];
}

export function createJira({ rest, store, one, set, cand, me, agents, addJob, say, now, sleep, pace, site, isDemo, hosted }) {
  const fail = (m, code = 'P0001') => { throw new RestError(code === 'P0002' ? 404 : 400, m, code); };
  const link = ch => store.get('jira_links').find(l => l.challenge_id === ch);
  const con = id => store.get('jira_connections').find(c => c.id === id && c.active) || fail('Connection not found.', 'P0002');
  const item = key => store.get('trial_jira').find(i => i.key === key);
  const comment = (key, text, from) => { const i = item(key); if (i) { i.comments = [...i.comments, { text, from, at: now() }]; store.touch('trial_jira'); } };
  const queue = (ch, event, ref, extra = {}) => { if (link(ch)) addJob('jira.notify', { challenge_id: ch, event, ref, ...extra }); };
  const stamp = () => Date.now();
  const KEY = /^[A-Z][A-Z0-9_]{0,19}-[0-9]{1,9}$/;

  /* ---- the triggers ---- */
  function onWrite(table, op, row, before) {
    if (table === 'challenges' && op === 'UPDATE' && before.status === 'scouting' && row.status === 'briefed') {   // the search was cut short: say so, and do not start it again by itself
      if (link(row.id)) comment(link(row.id).issue_key, 'IndustryBridge expert shortlist\nThe free AI models are busy, so there is no shortlist yet. Open the problem in a minute and press Find solvers.', 'IndustryBridge');
    } else if (table === 'challenges' && op === 'UPDATE' && before.status !== row.status && ['briefed', 'shortlisted', 'invited', 'selecting', 'engaged'].includes(row.status)) queue(row.id, row.status, `${row.status}:${row.id}:${stamp()}`);
    if (table === 'proposals') {
      const said = ['approach', 'cost_rm', 'weeks', 'support_months', 'ip_terms', 'payment_terms', 'team'];
      if (row.status === 'submitted' && (op === 'INSERT' || before.status === 'withdrawn' || said.some(k => before[k] !== row[k]))) queue(row.challenge_id, 'bid', `bid:${row.id}:${stamp()}`, { proposal_id: row.id });
      else if (op === 'UPDATE' && row.status === 'withdrawn' && before.status !== 'withdrawn') queue(row.challenge_id, 'withdrawn', `withdrawn:${row.id}:${row.bid_round}`, { proposal_id: row.id });
    }
    // the Open route: published, read by the AI jury, decided by the company
    if (table === 'programs' && row.status === 'open' && (op === 'INSERT' || before.status !== 'open') && hosted(row.id)) queue(row.challenge_id, 'hackathon', 'hackathon:' + row.id, { program_id: row.id });
    if (op === 'INSERT' && (table === 'ai_jury_reviews' || table === 'scores' && row.source === 'human')) {
      const c = hosted((one('submissions', row.submission_id) || {}).program_id);
      if (c) table === 'scores' ? queue(c.id, 'final', 'final:' + row.id, { score_id: row.id }) : queue(c.id, 'judged', 'judged:' + row.id, { review_id: row.id });
    }
    if (table === 'partner_hunts' && op === 'UPDATE' && row.status === 'done' && before.status !== 'done') queue(row.challenge_id, 'hunt', 'hunt:' + row.id, { hunt_id: row.id });
    if (table === 'qna' && op === 'INSERT') queue(row.challenge_id, 'question', 'question:' + row.id, { qna_id: row.id });
    if (table === 'funding_drafts' && op === 'UPDATE' && row.status === 'ready' && before.status !== 'ready') queue(row.challenge_id, 'funding', 'funding:' + row.id, { draft_id: row.id });
    if (table === 'engagements' && op === 'UPDATE' && (row.milestones || []).length && !(before.milestones || []).length) queue(row.challenge_id, 'planned', 'planned:' + row.id, { engagement_id: row.id });
  }

  /* ---- the database functions ---- */
  const url = v => { const u = String(v || '').trim(); if (u && !/^https:\/\/([a-z0-9-]+\.)*atlassian\.(com|net)\/\S+$/.test(u)) fail('Paste the web address Jira shows for the incoming webhook. It starts with https:// and is on atlassian.com.'); return u || null; };
  const rpc = {
    jira_connect: () => fail('The trial has its own sample connection. Sign in with your account to connect your Jira.'),
    jira_disconnect: () => fail('The sample connection stays while you try it. Sign in with your account to connect your Jira.'),
    jira_set_hook: ({ p_id, p_url }) => { con(p_id); set('jira_connections', p_id, { hook_url: url(p_url) }); },
    jira_set_create: ({ p_id, p_url }) => { con(p_id); set('jira_connections', p_id, { create_url: url(p_url) }); },
    jira_test({ p_id, p_issue }) {
      const key = String(p_issue || '').trim().toUpperCase();
      if (!KEY.test(key)) fail('Use a work item key such as KAN-1.');
      if (!con(p_id).hook_url) fail('Save the web address of the Jira webhook first.');
      addJob('jira.notify', { event: 'test', connection_id: p_id, issue_key: key });
    },
    my_jira: () => store.get('jira_connections').filter(c => c.owner_id === me && c.active).map(c => ({ id: c.id, name: c.name, org: null, sends_updates: !!c.hook_url, can_create: !!c.create_url, last_used_at: c.last_used_at, created_at: c.created_at,
      items: store.get('jira_links').filter(l => l.connection_id === c.id).sort((a, b) => a.created_at < b.created_at ? 1 : -1).map(l => { const ch = one('challenges', l.challenge_id);
        return { challenge_id: l.challenge_id, issue_key: l.issue_key, issue_url: l.issue_url, title: ch.title, status: ch.status, created_at: l.created_at, from: store.get('jira_events').some(e => e.challenge_id === l.challenge_id && e.event === 'create') ? 'website' : 'jira' }; }) })),
    jira_send({ p_id, p_ch }) {
      const k = con(p_id), c = one('challenges', p_ch);
      if (!k.create_url) fail('Set up the rule that creates work items first.');
      if (!c || c.owner_id !== me) fail('Challenge not found.', 'P0002');
      if (link(p_ch)) fail('This challenge is already in Jira.');
      if (store.get('jira_events').some(e => e.challenge_id === p_ch && e.event === 'create' && !e.error && Date.now() - Date.parse(e.created_at) < 300000)) fail('It is on its way to Jira. Give it a minute.');
      rest.insert('jira_events', { ref: `create:${p_ch}:${stamp()}`, challenge_id: p_ch, event: 'create' });
      addJob('jira.create', { challenge_id: p_ch, connection_id: p_id });
    },
    // for the server's code only
    jira_target({ p_ch, p_connection }) {
      const l = p_ch && link(p_ch), k = store.get('jira_connections').find(c => c.active && (c.id === p_connection || (!p_connection && l && l.connection_id === c.id)));
      return k ? { connection_id: k.id, hook_url: k.hook_url, hook_token: null, issue_key: l ? l.issue_key : null, create_url: k.create_url, create_token: null } : null;
    },
    jira_intake({ p_item }) {
      const k = con(CONNECTION), key = String(p_item.issue || '').trim().toUpperCase(), title = String(p_item.title || '').replace(/\s+/g, ' ').trim().slice(0, 200), text = String(p_item.description || '').trim().slice(0, 6000);
      set('jira_connections', k.id, { last_used_at: now() });
      if (!KEY.test(key)) fail('The work item key is missing. Check the body of the web request.');
      if (title.length < 3) fail('The work item has no title yet.');
      if (text.length < 40) fail('Describe the problem in the work item first (a few sentences), then send it again.');
      const l = store.get('jira_links').find(x => x.connection_id === k.id && x.issue_key === key), c = l && one('challenges', l.challenge_id);
      const out = (r, created, updated) => ({ challenge_id: r.id, status: r.status, title: r.title, created, updated });
      if (!c) {
        const org = store.get('org_members').find(m => m.user_id === me);
        const [n] = rest.insert('challenges', { owner_id: me, org_id: org ? org.org_id : null, title, problem_text: text, confidentiality: 'invited', status: 'draft', is_demo: true });
        rest.insert('jira_links', { challenge_id: n.id, connection_id: k.id, issue_key: key });
        set('challenges', n.id, { status: 'briefing' });
        return out(one('challenges', n.id), true, false);
      }
      if (['draft', 'briefed', 'shortlisted'].includes(c.status) && (c.title !== title || c.problem_text !== text)) { set('challenges', c.id, { title, problem_text: text, status: 'briefing' }); return out(one('challenges', c.id), false, true); }
      return out(c, false, false);
    },
    jira_link({ p_ch, p_item }) {
      const k = con(CONNECTION), key = String(p_item.issue || '').trim().toUpperCase(), c = one('challenges', p_ch);
      set('jira_connections', k.id, { last_used_at: now() });
      if (!KEY.test(key)) fail('The work item key is missing. Check the body of the web request.');
      if (!c || c.owner_id !== me) fail('This challenge belongs to someone else.');
      if (link(p_ch)) { if (link(p_ch).issue_key !== key) fail('This challenge or work item is already linked.'); return { challenge_id: c.id, status: c.status, title: c.title, created: false, updated: false, linked: true }; }
      rest.insert('jira_links', { challenge_id: c.id, connection_id: k.id, issue_key: key });
      if (['scouting', 'shortlisted', 'invited', 'receiving', 'selecting', 'engaged'].includes(c.status)) queue(c.id, { scouting: 'briefed', receiving: 'invited' }[c.status] || c.status, 'link:' + c.id);
      else if (c.status === 'briefed') queue(c.id, 'briefed', 'link:' + c.id, { keep_status: true });
      return { challenge_id: c.id, status: c.status, title: c.title, created: false, updated: false, linked: true };
    },
    jira_shortlist({ p_ch }) {
      const l = link(p_ch), c = one('challenges', p_ch);
      if (!l || !c) fail('This challenge did not come from Jira.', 'P0002');
      const b = store.get('challenge_briefs').find(x => x.challenge_id === c.id), g = c.program_id && one('programs', c.program_id);
      const last = (id, source) => store.get('scores').filter(x => x.submission_id === id && x.source === source).sort((x, y) => x.judged_at < y.judged_at ? 1 : -1)[0]?.total ?? null;
      return { ok: true, status: c.status, title: c.title, selected_track: c.selected_track, issue: { key: l.issue_key, url: l.issue_url }, brief: b || null,
        hackathon: g ? { id: g.id, name: g.name, status: g.status, shown_as: g.host_org, deadline_registration: g.deadline_registration, deadline_submission: g.deadline_submission, prize_pool_rm: g.prize_pool_rm,
          teams: store.get('teams').filter(t => t.program_id === g.id && t.status !== 'withdrawn').length,
          entries: store.get('submissions').filter(x => x.program_id === g.id).sort((x, y) => x.submitted_at < y.submitted_at ? -1 : 1).map(x => ({ title: x.title, team: (one('teams', x.team_id) || {}).team_name, status: x.status, submitted_at: x.submitted_at,
            ai: last(x.id, 'ai'), final: last(x.id, 'human') })) } : null,
        candidates: store.get('candidates').filter(k => k.challenge_id === c.id).sort((x, y) => x.solver_type < y.solver_type ? -1 : x.solver_type > y.solver_type ? 1 : x.rank - y.rank).map(k => { const v = cand(k.id);
          return { id: k.id, type: k.solver_type, name: v.solver_name, org: v.org, score: k.score, evidence: k.evidence, invited: !!v.sent_at, response: v.response, only_shown: !isDemo(k) }; }) };
    },
    jira_invite({ p_ch, p_track, p_candidates }) {
      const c = one('challenges', p_ch), ids = [...new Set(p_candidates || [])];
      if (!c || !link(p_ch)) fail('This challenge did not come from Jira.', 'P0002');
      if (!['shortlisted', 'invited', 'receiving'].includes(c.status)) fail(`Inviting is not possible while the challenge is ${c.status}.`);
      if (!['research', 'partner'].includes(p_track)) fail('Pick experts or companies.');
      if (ids.length < 1 || ids.length > 10) fail('Tick 1 to 10 names to invite.');
      const type = p_track === 'research' ? 'expert' : 'partner';
      if (ids.some(id => { const k = one('candidates', id); return !k || k.challenge_id !== p_ch || k.solver_type !== type; })) fail('Every ticked name must be on this shortlist.');
      if (ids.some(id => !isDemo(one('candidates', id)))) fail('Real people and companies are only shown in the trial. Tick the ones marked “demo”.');
      for (const id of ids) rest.insert('invitations', { candidate_id: id, selected: true }, { conflict: ['candidate_id'], merge: true });
      set('challenges', p_ch, { selected_track: p_track, status: 'inviting' });
      return { ok: true, invited: ids.length };
    },
  };

  /* ---- the stand-in for Jira: what the three Automation rules do ---- */
  // the agents' web request to Jira lands here instead of on atlassian.com
  agents.jiraIo.linkSecret = () => 'trial';
  agents.jiraIo.fetch = async (u, init) => {
    const b = JSON.parse(init.body);
    await sleep(400 * pace);
    if (u === HOOK + 'updates') {          // rule 2: comment and label
      for (const key of b.issues) {
        comment(key, b.text, 'IndustryBridge');
        const i = item(key);
        if (i && b.label && !i.labels.includes(b.label)) { i.labels = [...i.labels, b.label]; store.touch('trial_jira'); }
        say('jira_bridge', `${b.event === 'test' ? 'wrote a test comment' : 'wrote a comment'} on ${key} in the sample Jira`, { how: 'note' });
      }
    } else if (u === HOOK + 'create') {    // rule 3: a new work item, and its key goes back over the bridge
      const n = Math.max(...store.get('trial_jira').map(i => Number(i.key.split('-')[1]))) + 1, key = 'FAC-' + n;
      rest.insert('trial_jira', { key, title: b.title, description: b.description, labels: [], comments: [] });
      say('jira_bridge', `made ${key} in the sample Jira`, { how: 'note' });
      await request({ issue: key, challenge: b.challenge }, key);
    }
    return new Response('{}', { status: 200 });
  };
  const deps = { secret: 'trial', siteUrl: async () => site,
    rpc: async (fn, args) => { try { return { data: structuredClone(rpc[fn](args)), error: null }; } catch (e) { return { data: null, error: { code: e.code, message: e.message } }; } } };
  // a web request from the stand-in's rule to the server's jira-bridge code; its answer becomes the comment
  async function request(body, key) {
    const res = await agents.handleJiraBridge(new Request('https://trial.invalid/jira-bridge', { method: 'POST', headers: { 'x-ib-jira-token': TOKEN }, body: JSON.stringify(body) }), deps);
    const a = await res.json();
    comment(key, a.message, 'Automation');
    return a;
  }
  return {
    onWrite, rpc: Object.fromEntries(Object.entries(rpc).filter(([k]) => !/^jira_(intake|link|shortlist|invite)$/.test(k))),
    /** rule 1: someone adds the label industrybridge to a work item */
    async addLabel(key) {
      const i = item(key);
      if (!i || i.labels.includes(LABEL)) return null;
      i.labels = [...i.labels, LABEL]; store.touch('trial_jira');
      await sleep(600 * pace);
      return request({ issue: i.key, title: i.title, description: i.description, url: '', deadline: '' }, key);
    },
    items: () => store.get('trial_jira'),
    /** the signed page's own calls (challenge.html opened from a comment) */
    async page(body) {
      const res = await agents.handleJiraBridge(new Request('https://trial.invalid/jira-bridge', { method: 'POST', body: JSON.stringify(body) }), deps);
      return { status: res.status, body: await res.json() };
    },
  };
}
