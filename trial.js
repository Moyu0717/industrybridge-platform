/* IndustryBridge · one-click trial: "Try it without an account".
 *
 * A visitor picks one of seven sides and gets the site as that demo person would see it. The pages do not change:
 * this file only answers their database requests from a sample kept in this browser (trial/world.js, trial/sides.js).
 *  - Nothing is written to the server, no email is sent, a real sign-in stays untouched.
 *  - The agents are the ones the server runs. The sample story replays recorded answers; whatever the visitor adds or
 *    changes is answered live by the public model router.
 *  - A bar at the bottom always says that this is a trial, what to try next and how to leave.
 * Load it right after api.js. Links for the README: index.html?trial=company | student | organiser | expert | partner | mentor | admin,
 * and one page of it: ?trial=company#jira
 */
(function () {
  const CFG = window.IB_SUPABASE || {};
  if (!CFG.url || (window.IB && IB.trial)) return;
  const HERE = new URL('.', document.currentScript.src).href;
  const KEY = 'ib-trial', SIDES = ['company', 'student', 'organiser', 'expert', 'partner', 'mentor', 'admin'],
    keys = (of, what = ['db', 'rev', 'log', 'share', 'share-rev']) => of.flatMap(k => what.map(w => `ib-trial-${w}-${k}`));
  const PEOPLE = {
    company: { label: 'Company', who: 'Nadia Ismail', home: 'challenges', role: 'client', icon: 'M4 21V9l6 4V9l6 4V5h4v16z',
      line: 'Three bids are in for a factory problem. Compare them, bargain, pick one. A problem nobody fits goes to students.' },
    student: { label: 'Student', who: 'Aina Sofea', home: 'discover', role: 'student', icon: 'M2 9l10-5 10 5-10 5zM6 11.5V16c3 3 9 3 12 0v-4.5M22 9v6',
      line: 'Find a hackathon, sign up, plan the work, hand in an entry and walk into the Meetup Hall.' },
    organiser: { label: 'Organiser', who: 'Melaka Factory Futures Network', home: 'studio-plan', role: 'client', icon: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H3c0 4 2 5 4 5M17 6h4c0 4-2 5-4 5M12 14v4M8 21h8',
      line: 'Turn one line into a full hackathon, and let five AI judges read the entries.' },
    expert: { label: 'Expert', who: 'Dr. Lim Shu Fen', home: 'bridge-inbox', role: 'expert', icon: 'M10 3h4M11 3v6L5 19a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2L13 9V3M8 15h8', small: true,
      line: 'Answer a counter-offer, bid on a new problem, let your agent bargain.' },
    partner: { label: 'Solution company', who: 'Lensa Automation', home: 'bridge-inbox', role: 'partner', icon: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16', small: true,
      line: 'The same, for a company that sells and installs solutions.' },
    mentor: { label: 'Mentor', who: 'Hafiz Rahman', home: 'mentor', role: 'mentor', icon: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', small: true,
      line: 'Accept an invite, give feedback, offer a free hour.' },
    admin: { label: 'Admin', who: 'Devi Anand', home: 'bridge-admin', role: 'admin', icon: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4', small: true,
      line: 'Give roles, publish what was found online, read every agent run.' },
  };
  const kv = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const onIndex = () => /\/(index\.html)?$/.test(location.pathname);

  /* ---------------- on, off ---------------- */
  /** Each side stays as the visitor left it, until it is started over. The company's hackathon is also on the student side, so starting the company over clears both. */
  function start(kind, view, over) {
    if (!PEOPLE[kind]) return;
    if (!kv.get(KEY)) { kv.set('ib-trial-role', kv.get('ib-role') || ''); keys(SIDES).forEach(kv.del); }   // the real account's last role, put back when leaving
    if (over) keys(kind === 'company' ? ['company', 'student'] : [kind]).forEach(kv.del);
    kv.set(KEY, kind); kv.set('ib-role', PEOPLE[kind].role);
    open(/^[a-z0-9-]+$/.test(view || '') ? view : PEOPLE[kind].home);
  }
  function stop() {
    keys(SIDES).forEach(kv.del); kv.del(KEY);
    const was = kv.get('ib-trial-role'); was ? kv.set('ib-role', was) : kv.del('ib-role');
    kv.del('ib-trial-role');
    open('signin');
  }
  function open(view) {
    if (onIndex()) { history.replaceState(null, '', location.pathname + '#' + view); scrollTo({ top: 0, behavior: 'instant' }); location.reload(); } else location.href = HERE + 'index.html#' + view;
  }

  // a link such as index.html?trial=company starts the trial
  const ask = new URLSearchParams(location.search).get('trial');
  if (PEOPLE[ask]) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (kv.get(KEY) !== ask) { window.IB = window.IB || {}; IB.trial = { on: false, kind: null, start, stop }; start(ask, location.hash.slice(1)); return; }
  }
  const kind = PEOPLE[kv.get(KEY)] ? kv.get(KEY) : null;
  window.IB = window.IB || {};
  const trial = IB.trial = { on: !!kind, kind, start, stop, ready: null };

  /* ---------------- the sample answers instead of the server ---------------- */
  if (kind) {
    const real = window.fetch.bind(window);
    const json = f => real(HERE + 'trial/' + f).then(r => { if (!r.ok) throw new Error('Could not load the trial. Refresh the page.'); return r.json(); });
    trial.ready = Promise.all([import(HERE + 'trial/world.js'), json('data.json'), json('recorded.json')]).then(([m, data, recorded]) => {
      const w = m.createWorld({ data, recorded, kind, kv, net: { url: CFG.url.replace(/\/$/, ''), key: CFG.key, fetch: real }, locks: navigator.locks || null, site: HERE, onActivity: a => bar.tell(a) });
      w.wake();
      return w;
    });
    trial.ready.catch(e => { console.error('trial', e); bar.tell({ agent: 'Trial', text: 'could not load. Refresh the page.', how: 'busy' }); });

    window.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (!url.startsWith(CFG.url)) return real(input, init);
      const w = await trial.ready, o = init || {}, from = typeof input === 'object' && input.headers ? input : {};
      const headers = Object.fromEntries(new Headers(o.headers || from.headers || {}));
      const method = (o.method || from.method || 'GET').toUpperCase();
      let body = o.body ?? null;
      if (body === null && from.text && method !== 'GET' && method !== 'HEAD') body = await from.text();
      if (typeof body === 'string' && body) { try { body = JSON.parse(body); } catch (e) {} }
      const r = await w.answer(method, url.slice(CFG.url.replace(/\/$/, '').length), headers, body);
      return new Response(r.body == null || method === 'HEAD' ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', ...(r.headers || {}) } });
    };
    // signed in as the demo person; the real session keeps its own storage key and is not read
    if (window.supabase) {
      const make = window.supabase.createClient;
      const session = {
        async getItem(k) { return /-user$|code-verifier/.test(k) ? null : JSON.stringify((await trial.ready).session()); },
        async setItem() {},
        async removeItem(k) { if (k === 'ib-trial-auth') stop(); },   // "Sign out" leaves the trial
      };
      window.supabase = Object.assign({}, window.supabase, { createClient: (url, key, o) => make(url, key, { ...o, auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'ib-trial-auth', storage: session } }) });
    }
  }

  /* ---------------- look: the site's own colours ---------------- */
  const css = `
  .tr-open{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;margin-top:10px;padding:0 18px;border:1px solid currentColor;border-radius:999px;background:transparent;color:inherit;font-family:inherit;font-weight:600;font-size:14px;line-height:1.2;cursor:pointer;opacity:.92}
  .tr-open:hover{opacity:1;background:rgba(255,255,255,.1)}
  .tr-small{margin:7px 0 0;font-size:12.5px;line-height:1.45;opacity:.72;text-align:center}
  dialog.tr-dlg{border:0;padding:0;border-radius:20px;width:min(760px,calc(100vw - 28px));max-height:calc(100dvh - 40px);overflow:auto;background:#fff;color:#121210;box-shadow:0 30px 80px rgba(20,20,15,.35);font-family:"Inter","Segoe UI",system-ui,sans-serif;font-size:14.5px;line-height:1.5}
  dialog.tr-dlg::backdrop{background:rgba(18,18,16,.55)}
  .tr-in{padding:26px 26px 24px}
  .tr-in h2{font:700 24px/1.15 "Inter Tight","Inter",system-ui,sans-serif;letter-spacing:-.025em;margin:0 40px 6px 0;color:#121210}
  .tr-in p{margin:0 0 14px;color:#55554f}
  .tr-x{position:absolute;top:14px;right:14px;width:38px;height:38px;border:0;border-radius:50%;background:#efefea;font-size:20px;line-height:1;cursor:pointer;color:#121210}
  .tr-pick{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  .tr-pick button{display:flex;flex-direction:column;align-items:flex-start;gap:8px;text-align:left;padding:18px;border:1px solid #d3d3cc;border-radius:14px;background:#fafaf8;color:#121210;font:inherit;cursor:pointer}
  .tr-pick button:hover,.tr-pick button:focus-visible{border-color:#5c7a2c;background:#fff;box-shadow:0 0 0 3px rgba(111,138,58,.16);outline:0}
  .tr-pick svg{width:26px;height:26px;fill:none;stroke:#5c7a2c;stroke-width:1.7;stroke-linejoin:round;stroke-linecap:round}
  .tr-pick b{font:650 17px/1.2 "Inter Tight","Inter",system-ui,sans-serif}
  .tr-pick span{font-size:13px;line-height:1.45;color:#55554f}
  .tr-pick.more{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
  .tr-pick.more button{padding:14px;gap:6px}.tr-pick.more svg{width:22px;height:22px}.tr-pick.more b{font-size:15px}.tr-pick.more span{font-size:12.5px;line-height:1.4}
  .tr-in p.tr-also{margin:18px 0 10px;font-size:13px}
  .tr-bar{position:fixed;left:0;right:0;bottom:0;z-index:900;background:#0b0b0a;color:#f4f5f3;display:flex;align-items:center;gap:14px;padding:9px max(16px,env(safe-area-inset-right)) calc(9px + env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));font:500 13.5px/1.4 "Inter","Segoe UI",system-ui,sans-serif}
  .tr-tag{flex:none;font-weight:600;color:#121210;background:#c3d697;border-radius:999px;padding:4px 11px;font-size:12.5px}
  .tr-next{flex:1;min-width:0;color:#e9eae4}
  .tr-next a{color:#c3d697;font-weight:600;text-underline-offset:3px}
  .tr-next i{font-style:normal;color:#a9aba2}
  .tr-bar button{flex:none;height:34px;padding:0 13px;border-radius:999px;border:1px solid #4a4c44;background:transparent;color:#f4f5f3;font-family:inherit;font-weight:600;font-size:12.5px;line-height:1;cursor:pointer}
  .tr-bar button:hover{border-color:#c3d697}
  .tr-bar button:focus-visible,.tr-open:focus-visible,.tr-x:focus-visible{outline:2px solid #7d9a45;outline-offset:2px}
  .tr-log{list-style:none;margin:0;padding:0}
  .tr-log li{padding:11px 0;border-top:1px solid #e4e4df;color:#3b3b36}
  .tr-log b{color:#121210}
  .tr-how{display:inline-block;font-size:12px;font-weight:600;border-radius:999px;padding:1px 8px;margin-left:6px;background:#efefea;color:#55554f;white-space:nowrap}
  .tr-how.live{background:rgba(111,138,58,.16);color:#48621f}.tr-how.busy{background:rgba(190,130,30,.16);color:#8a540a}
  .tr-mail{white-space:pre-wrap;overflow-wrap:anywhere;background:#fafaf8;border:1px solid #e4e4df;border-radius:12px;padding:14px;margin-top:9px;color:#3b3b36;font-size:13.5px}
  .tr-act{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
  .tr-act button,.tr-act a{min-height:40px;display:inline-flex;align-items:center;padding:0 16px;border-radius:999px;border:1px solid #d3d3cc;background:#fff;color:#121210;font-family:inherit;font-weight:600;font-size:13.5px;line-height:1;cursor:pointer;text-decoration:none}
  @media (max-width:760px) and (min-width:641px){.tr-pick.more{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media (max-width:640px){.tr-pick,.tr-pick.more{grid-template-columns:1fr}.tr-pick button,.tr-pick.more button{display:grid;grid-template-columns:26px 1fr;column-gap:13px;row-gap:2px;padding:14px}.tr-pick svg{grid-row:1/3}.tr-in{padding:22px 18px 20px}
    .tr-bar{flex-wrap:wrap;gap:7px 6px;padding-top:8px}.tr-tag{order:1;margin-right:auto;padding:4px 9px;font-size:12px}.tr-tag span{display:none}.tr-bar button{order:2;height:32px;min-height:0;padding:0 10px;font-size:12px}.tr-next{order:3;flex:1 0 100%;font-size:13px}}
  #ib-agents-launcher{bottom:calc(18px + var(--trial-bar,0px))!important}
  .toast{bottom:calc(20px + var(--trial-bar,0px))!important}
  .modal-back{bottom:var(--trial-bar,0px)!important}.modal{max-height:calc(100dvh - 32px - var(--trial-bar,0px))!important}
  @media print{.tr-bar{display:none}}`;

  function dialog(html, label) {
    const d = document.createElement('dialog');
    d.className = 'tr-dlg'; d.setAttribute('aria-label', label);
    d.innerHTML = `<div class="tr-in"><button type="button" class="tr-x" aria-label="Close">×</button>${html}</div>`;
    d.querySelector('.tr-x').onclick = () => d.close();
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    document.body.appendChild(d);
    d.showModal();
    return d;
  }
  const cards = small => Object.entries(PEOPLE).filter(([, p]) => !!p.small === small).map(([k, p]) =>
    `<button type="button" data-kind="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p.icon}"/></svg><b>${p.label}</b><span>${p.line}</span></button>`).join('');
  function choose() {
    const d = dialog(`<h2>${kind ? 'Switch to another side' : 'Who would you like to be?'}</h2>
      <p>Made-up people and sample data, kept in this browser. No account, and no email is sent to anyone.${kind ? ' Each side stays as you left it.' : ''}</p>
      <div class="tr-pick">${cards(false)}</div><p class="tr-also">Or one of the people they meet</p><div class="tr-pick more">${cards(true)}</div>`, 'Choose a side for the trial');
    d.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => start(b.dataset.kind));
  }
  trial.choose = choose;

  /* ---------------- the bar: what this is, what to try next, what the agents just did ---------------- */
  const HOW = { live: 'live answer', recorded: 'recorded answer', rule: 'demo rule', note: '', busy: 'busy' };
  const NAMES = { scoper: 'Scoper', matchmaker: 'Matchmaker', guardian_messenger: 'Messenger', messenger: 'Messenger', proposal_analyst: 'Proposal Analyst', project_planner: 'Project Planner', program_designer: 'Program Designer', jury_panel: 'AI jury', jira_bridge: 'Jira bridge',
    procurement: 'Price agents', team_builder: 'Team builder', poster_designer: 'Art director', funding_writer: 'Funding Writer' };
  const nameOf = a => NAMES[a.agent] || String(a.agent || '').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  const bar = {
    el: null, hold: 0,
    async next() {
      if (!this.el || Date.now() < this.hold) return;
      const w = await trial.ready.catch(() => null);
      if (!w) return;
      const html = hint(w);
      const box = this.el.querySelector('.tr-next');
      if (box.innerHTML !== html) box.innerHTML = html;
    },
    tell(a) {
      if (!this.el || a.how === 'note') return;
      const ms = a.how === 'busy' ? 15000 : 6000;   // long enough to read what to do instead
      this.hold = Date.now() + ms;
      this.el.querySelector('.tr-next').innerHTML = `<b>${esc(nameOf(a))}:</b> ${esc(a.text)}`;
      clearTimeout(this.t); this.t = setTimeout(() => this.next(), ms + 100);
    },
  };
  // absolute, because a page in a folder (poster/) shows the same line
  const link = (href, text, tab, part) => `<a href="${/^(#|https?:)/.test(href) ? href : HERE + href}"${tab ? ' target="_blank" rel="noopener"' : ''}${part ? ` data-part="${esc(part)}"` : ''}>${text}</a>`;   // part: what to press there, brought into view
  const at = v => (onIndex() ? '' : HERE + 'index.html') + '#' + v;
  /** A link to one problem in My challenges: the page would otherwise open on the problem looked at last. */
  const toProblem = (id, text) => `<a href="${at('challenges')}" data-problem="${esc(id)}">${text}</a>`;
  const act = (what, text) => `<a href="#" data-do="${what}">${text}</a>`;
  /** A problem that is open to students: what the company can do next with it, or null when it never came that far. */
  function openHint(t, ch) {
    const plan = t.ai_plans.filter(p => p.challenge_id === ch.id).pop(), prog = t.programs.find(g => g.challenge_id === ch.id && g.status === 'open'), open = toProblem(ch.id, 'Open your problem');
    if (!prog) return !plan || plan.status === 'failed' ? null : plan.status === 'generating' ? 'The Program Designer is writing the hackathon from the text you approved.' : `The hackathon is written. ${open}, check the dates and publish it.`;
    const subs = t.submissions.filter(s => s.program_id === prog.id), has = from => subs.filter(s => t.scores.some(x => x.submission_id === s.id && x.source === from)).length, enter = act('student', 'Switch to Student');
    if (t.jobs.some(j => j.kind === 'trial.demo_entries' && ['queued', 'running'].includes(j.status))) return 'It is open. Two demo teams are signing up and handing in.';
    if (t.jobs.some(j => j.kind === 'jury.panel' && ['queued', 'running'].includes(j.status))) return 'Five AI judges are scoring, then they debate one round. Each verdict also becomes a comment in Jira.';
    if (!subs.length) return `Students can see it now. ${enter} and hand in an entry yourself.`;
    if (has('ai') < subs.length) return `${subs.length} ${subs.length === 1 ? 'entry is' : 'entries are'} in. ${open} and ask the AI jury, or ${enter.replace('Switch', 'switch')} and hand in your own.`;
    if (!has('human')) return `${open}, read what the judges said and decide. ${enter} to hand in your own entry.`;
    return `Decided, and the ${link(at('jira'), 'work item in Jira')} says so too.${t.jira_links.some(l => l.issue_key === 'FAC-17') ? '' : ' Next there: FAC-17, which needs a company that is not on the list.'}`;
  }
  /** The partner hunt: no company on the list fits, so six agents look on the web. null when there is nothing to say about it. */
  function huntHint(t, ch, open, weak) {
    const h = (t.partner_hunts || []).filter(x => x.challenge_id === ch.id).pop(), brief = t.challenge_briefs.find(b => b.challenge_id === ch.id) || {};
    if (!h) return weak && brief.track_open < 50 ? `No company on the list fits this problem: ${open.replace('Open', 'open').replace('<a ', '<a data-part="#hu-go" ')} and press Let the agents look on the web.` : null;
    if (['queued', 'running'].includes(h.status)) return `Six agents are looking for a company on the web. ${open} to watch them.`;
    if (h.status === 'failed') return `The crew stopped half way: the free AI models are busy. ${open} and press Go on in a minute.`;
    const fits = t.hunt_finds.filter(f => f.hunt_id === h.id && f.verdict === 'fits').length;
    const asked = t.hunt_finds.filter(f => f.hunt_id === h.id && f.candidate_id && t.invitations.some(i => i.candidate_id === f.candidate_id && i.sent_at)).length;
    if (asked) return `The Messenger wrote ${asked === 1 ? 'the letter' : asked + ' letters'}. ${open} to read ${asked === 1 ? 'it' : 'them'}. Nothing was sent: in the trial nobody writes to a real company.`;
    return fits ? `The crew found ${fits} real ${fits === 1 ? 'company that fits' : 'companies that fit'}. ${open}: every fact has a quote, and every company an argument against it. Then tick one and invite it.`
      : weak ? `Nobody on the web fits either, and the crew says why. ${open} and press Open it to students.` : null;
  }
  /** One line: the next thing worth trying, from the state of the sample. */
  function hint(w) {
    const t = w.tables(), more = urgent => w.hint({ link, at, act, urgent });   // trial/sides.js: the other sides, and what is shared with them
    if (['expert', 'partner', 'mentor', 'admin'].includes(kind)) return more();
    if (kind === 'company') {
      const own = t.challenges.filter(c => c.owner_id === w.me && c.code !== 'CH001'), c = t.challenges.find(x => x.code === 'CH001');
      const newest = own[own.length - 1], room = 'challenge.html?ch=CH001';
      if (onIndex() && document.body.dataset.view === 'jira' && !(newest && t.jira_links.some(l => l.issue_key === 'FAC-15' || l.challenge_id === newest.id))) return 'This is the company’s side of Jira. Open FAC-15 and add the label industrybridge.';
      const opened = newest && openHint(t, newest);
      if (opened) return opened;
      if (newest && newest.status !== 'draft') {
        const s = newest.status, open = toProblem(newest.id, 'Open your problem');
        const jira = t.jira_links.find(l => l.challenge_id === newest.id);
        if (/ing$/.test(s) && s !== 'receiving' && s !== 'negotiating' && s !== 'selecting') return jira ? `The agents are working on ${esc(jira.issue_key)}. Their answers come back as comments.` : 'The agents are working on your own problem, live. It takes up to a minute.';
        const fit = s === 'shortlisted' ? Math.max(0, ...t.candidates.filter(k => k.challenge_id === newest.id).map(k => k.score || 0)) : 100;
        const crew = huntHint(t, newest, open, fit < 60);
        if (crew) return crew;
        if (fit < 60) return `${jira ? 'The answer is a comment in Jira. ' : ''}Nobody fits this problem well: ${open.replace('Open', 'open')} and press Open it to students.`;
        if (jira && s === 'shortlisted') return `The shortlist is a comment on ${esc(jira.issue_key)} now. Its link opens the page where you tick whom to invite.`;
        if (onIndex() && document.body.dataset.view === 'jira' && !t.jira_links.some(l => l.issue_key === 'FAC-16')) return 'Next: FAC-16, a very different problem. Open it and add the label too.';
        if (onIndex() && document.body.dataset.view === 'jira' && !t.jira_links.some(l => l.issue_key === 'FAC-17')) return 'Next: FAC-17. It needs a kind of company that is not on the list.';
        if (s === 'briefed') return `${open} and press Find solvers.`;
        if (s === 'shortlisted') return `${open}. Real experts are only shown here: just the ones marked “demo” can be invited.`;
        if (s === 'invited') { const i = t.invitations.find(x => x.sent_at && (t.candidates.find(k => k.id === x.candidate_id) || {}).challenge_id === newest.id); return i ? `Invited. ${link(`challenge.html?inv=${i.candidate_id}&k=trial`, 'Answer as that solver', true)} and send a bid.` : 'Invited.'; }
      }
      const talks = more(true);
      if (talks) return talks;
      if (newest && newest.status === 'receiving') return `A bid is in. ${toProblem(newest.id, 'Open your problem')} and press Compare bids.`;
      if (c.status === 'receiving') return `Three bids are in for CH001. ${toProblem(c.id, 'Open it')} and press Compare bids.`;
      if (c.status === 'comparing') return 'The Proposal Analyst is reading the three bids.';
      if (c.status === 'selecting') return `Now bargain or pick a bid in the ${link(room, 'Bid Room')}, or let ${toProblem(c.id, 'the agents talk price')}.`;
      if (c.status === 'negotiating') return `The solver answers your counter-offer in the ${link(room, 'Bid Room')}. Then accept a bid.`;
      if (c.status === 'engaged' && !(t.engagements || []).some(g => g.challenge_id === c.id && (g.milestones || []).length)) return 'Picked. The Project Planner is writing the milestones.';
      if (t.funding_drafts.some(d => d.challenge_id === c.id && d.status === 'writing')) return 'The Funding Writer is writing the application. The money in it comes from the rules, not from the AI.';
      if (c.status === 'engaged' && !t.funding_drafts.some(d => d.challenge_id === c.id)) return `Picked. ${toProblem(c.id, 'My challenges')} has the milestones and, below them, the government funding that could pay a part. Let the agent write a draft.`;
      if (c.status === 'engaged') return `Picked. The milestones are in ${toProblem(c.id, 'My challenges')}. Next: the ${link(at('jira'), 'Jira bridge')}, or post a problem of your own and the agents answer it live.`;
      return `${toProblem(c.id, 'My challenges')} shows the sample problem.`;
    }
    if (kind === 'organiser') {
      const mine = t.ai_plans.filter(p => p.brief && p.status === 'generating');
      if (mine.length) return 'The agents are writing your program, live. It takes about a minute.';
      if (t.jobs.some(j => j.kind === 'jury.panel' && ['queued', 'running'].includes(j.status))) return 'Five AI judges are scoring, then they debate one round.';
      if (t.ai_plans.length <= 1 && !t.ai_plans.some(p => p.program_id)) return `${link(at('studio-plan'), 'Write one line', false, '#view-studio-plan input')} and get a whole hackathon, or open the draft below it.`;
      if (t.programs.some(p => p.host_id === w.me && p.status === 'draft')) return `Your draft is ready. Add the dates in ${link(at('studio-design'), 'Design &amp; publish')} and publish it.`;
      if (!t.posters.length && t.programs.some(p => p.status === 'open' && t.ai_plans.some(a => a.program_id === p.id))) return more();
      if (t.ai_jury_reviews.length < 3) return `Next: the ${link(at('jury'), 'Jury panel')}. Ask the AI jury about an entry it has not read yet.`;
      return more() || `Seen the verdicts? The final call is yours in the ${link(at('jury'), 'Jury panel')}.`;
    }
    const fac = t.programs.filter(p => p.challenge_id && p.status === 'open').pop();   // the company side opened a problem
    if (fac) {
      const team = t.team_members.find(m => m.user_id === w.me && m.program_id === fac.id), sub = team && t.submissions.find(s => s.team_id === team.team_id), score = sub && t.scores.find(x => x.submission_id === sub.id);
      if (!team) return `A factory opened a problem to students: “${esc(fac.name)}”. ${link(at('p-' + fac.id), 'Look at it')} and sign up.`;
      if (!sub) return `You are in. Hand in an entry for “${esc(fac.name)}”: write your own, or ${act('fill', 'fill in a sample entry')} and press Submit.`;
      if (!score) return `Handed in. ${act('company', 'Switch to Company')} and ask the AI jury about it.`;
      return `The jury has read your entry. ${act('feedback', 'See your scores')}.`;
    }
    const team = more(true);
    if (team) return team;
    const mine = t.team_members.filter(m => m.user_id === w.me && t.programs.some(p => p.id === m.program_id && p.status === 'open'));
    const halal = t.programs.find(p => p.name === 'Halal Supply Chain Hack');
    if (mine.length < 2) return `Open ${link(at(halal ? 'p-' + (halal.code || halal.id).toLowerCase() : 'discover'), '“Halal Supply Chain Hack”')} and sign up.`;
    if (!t.tasks.length) return `You are in. Add a first task in the ${link(at('planner'), 'Planner')}.`;
    return more() || `Look for people in the ${link(at('hall'), 'Meetup Hall')}.`;
  }
  /** The bar names something on the page it opens: bring that into view, also when the page is open already.
   *  The page may still draw itself again after the click, so go on until the thing stays. */
  async function show(part) {
    let at = null, stays = 0;
    for (let i = 0; i < 40 && stays < 8; i++) {
      const el = [...document.querySelectorAll(part)].find(x => x.offsetParent && !x.disabled);
      if (el && el === at) stays++;
      else if (el) { at = el; stays = 0; el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); el.focus({ preventScroll: true }); }
      await new Promise(r => setTimeout(r, 100));
    }
  }
  /** The links in the bar that do more than open a page. */
  async function run(what) {
    const w = await trial.ready, t = w.tables(), fac = t.programs.filter(p => p.challenge_id && p.status === 'open').pop();
    if ((what === 'fill' || what === 'feedback') && onIndex()) await IB.refreshPrograms();   // right after signing up the page may still be loading the new team
    if (what === 'student') return start('student', fac && 'p-' + fac.id);
    if (what === 'company') return start('company', 'challenges');
    if (!onIndex()) { location.href = HERE + 'index.html#programs'; return; }
    if (what === 'team') { IB.openWorkspace('p001'); setTab('programs', 'discussions'); return; }
    IB.openWorkspace(fac.id);
    setTab('programs', what === 'fill' ? 'submissions' : 'feedback');
    for (let i = 1; what === 'fill' && i < 60; i++) {
      const f = document.getElementById('ws-sub-form');
      if (f && f.offsetParent) { f.querySelector('#ws-sub-title').value = w.sampleEntry.title; f.querySelector('#ws-sub-desc').value = w.sampleEntry.description; f.scrollIntoView({ block: 'center' }); return; }
      if (i % 10 === 0) { IB.openWorkspace(fac.id); setTab('programs', 'submissions'); }
      await new Promise(r => setTimeout(r, 100));
    }
  }
  async function log() {
    const w = await trial.ready, list = w.history().slice().reverse();
    const d = dialog(`<h2>What happened in this trial</h2>
      <p>The agents are the ones that run on the live site. The sample story replays answers recorded from the same models; anything you add or change is answered live. Nothing is written to the server.</p>
      ${list.length ? `<ul class="tr-log">${list.map((a, i) => `<li><b>${esc(nameOf(a))}</b> ${esc(a.text)}${HOW[a.how] ? `<span class="tr-how ${a.how}">${HOW[a.how]}</span>` : ''}${a.mail ? `<br><button type="button" class="tr-how" data-mail="${i}" style="margin:6px 0 0;border:0;cursor:pointer;padding:5px 11px">Read the email</button>` : ''}</li>`).join('')}</ul>` : '<p>Nothing yet.</p>'}
      <div class="tr-act"><button type="button" data-a="again">Start this side over</button><button type="button" data-a="leave">Leave the trial</button></div>`, 'What happened in this trial');
    d.querySelectorAll('[data-mail]').forEach(b => b.onclick = () => { const m = list[b.dataset.mail].mail; const x = document.createElement('div'); x.className = 'tr-mail'; x.textContent = `To: ${m.to}\nSubject: ${m.subject}\n\n${m.text}`; b.replaceWith(x); });
    d.querySelector('[data-a=again]').onclick = () => start(kind, null, true);
    d.querySelector('[data-a=leave]').onclick = () => { d.close(); leave(); };
  }

  /** Leaving clears every side, so ask once. */
  function leave() {
    const d = dialog(`<h2>Leave the trial?</h2><p>What you did here will be cleared, on every side.</p>
      <div class="tr-act"><button type="button" data-a="stay">Stay</button><button type="button" data-a="go">Leave</button></div>`, 'Leave the trial');
    d.querySelector('[data-a=stay]').onclick = () => d.close();
    d.querySelector('[data-a=go]').onclick = stop;
  }

  function mount() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const slot = document.getElementById('trial-slot');
    if (slot && !kind) {
      slot.innerHTML = '<button type="button" class="tr-open" id="trial-open">Try it without an account</button><p class="tr-small">Seven sides to try: company, student, organiser, expert and more. Sample data, no sign-up.</p>';
      slot.firstElementChild.onclick = choose;
      // the same button on the first screen: the sign-in card only shows after scrolling
      const copy = document.getElementById('lp-copy');
      if (copy) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn primary lg'; b.id = 'trial-hero'; b.textContent = 'Try it without an account'; b.style.marginTop = '16px'; b.onclick = choose; copy.appendChild(b);
        addEventListener('scroll', () => { b.style.visibility = innerWidth > 900 && scrollY > innerHeight * .3 ? 'hidden' : ''; }, { passive: true }); }
    }
    if (!kind) return;
    const el = bar.el = document.createElement('div');
    el.className = 'tr-bar'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Trial');
    el.innerHTML = `<span class="tr-tag">Trial<span> · ${PEOPLE[kind].label}</span></span><span class="tr-next" aria-live="polite">Loading the sample…</span><button type="button" data-t="log">What happened</button><button type="button" data-t="switch">Switch</button><button type="button" data-t="leave">Leave</button>`;
    el.querySelector('.tr-next').addEventListener('click', e => { const a = e.target.closest('[data-do],[data-problem],[data-part]'); if (!a) return;
      if (a.dataset.part) show(a.dataset.part);
      if (a.dataset.part && !a.dataset.problem) { if (onIndex() && a.hash === location.hash) e.preventDefault(); return; }
      if (a.dataset.do) { e.preventDefault(); return run(a.dataset.do); }
      try { sessionStorage.setItem('ib-open-ch', a.dataset.problem); if (!a.dataset.part) sessionStorage.setItem('ib-open-show', '1'); } catch (err) {}
      if (onIndex() && location.hash === '#challenges') { e.preventDefault(); dispatchEvent(new Event('hashchange')); } });   // already on the page: draw it again
    el.querySelector('[data-t=log]').onclick = log;
    el.querySelector('[data-t=switch]').onclick = choose;
    el.querySelector('[data-t=leave]').onclick = leave;
    document.body.appendChild(el);
    const room = () => { document.body.style.paddingBottom = el.offsetHeight + 'px'; document.documentElement.style.setProperty('--trial-bar', el.offsetHeight + 'px'); };
    room(); addEventListener('resize', room);
    bar.next(); setInterval(() => bar.next(), 1500);
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', mount) : mount();
})();
