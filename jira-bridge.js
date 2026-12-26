/* IndustryBridge · Jira bridge page (client). Loaded after organiser.js in index.html.
 *   A work item in the company's Jira becomes a challenge here; the brief, the shortlist, each bid, the comparison and the
 *   project plan go back as comments on the same work item. A challenge posted here can also be sent to Jira.
 *   The two sides meet in three Jira Automation rules that the company makes once; this page shows what to paste.
 * Data: my_jira(), jira_connect(), jira_set_hook(), jira_set_create(), jira_test(), jira_send(), jira_disconnect() and the
 * table jira_events. The token is shown once and is not kept here. IndustryBridge holds no Jira login.
 * In the one-click trial a card on this page stands in for the Jira site (trial/jira.js), and says so.
 */
(() => {
  if (typeof MEETUP !== 'undefined' && MEETUP) return;
  if (!window.IB || !IB.api || !IB.organiser) return;

  const db = () => IB.api.client();
  const S = { con: null, open: null, token: null, tokenFor: null, setup: false, item: null, timer: null };
  const trial = () => IB.trial && IB.trial.on;
  const FN = ((window.IB_SUPABASE || {}).url || '').replace(/\/$/, '') + '/functions/v1/jira-bridge';

  // ---------- helpers ----------
  const q = async p => { const { data, error } = await p; if (error) throw new Error(/fetch|network/i.test(error.message) ? 'Could not reach IndustryBridge. Check your connection and try again.' : error.message); return data; };
  const words = s => String(s || '').replace(/_/g, ' ');
  const pill = (t, k) => `<span class="badge ${k || ''}">${esc(words(t))}</span>`;
  const when = iso => { const x = new Date(iso); return isNaN(x) ? '' : `${x.getDate()} ${MON_S[x.getMonth()]}, ${x.toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}`; };
  const busy = (b, on, label) => { b.disabled = on; if (label) b.textContent = label; };
  const HERE = new URL('.', location.href).href;
  /** Text of a comment: plain, with its own links clickable. The sample story was recorded for the public address of the site. */
  const linked = t => esc(t).replace(/https?:\/\/[^\s<]+/g, u => { const h = trial() ? u.replace('https://moyu0717.github.io/industrybridge-platform/', HERE) : u; return `<a href="${h}" target="_blank" rel="noopener">${/challenge\.html/.test(u) ? 'Open on IndustryBridge' : u}</a>`; });
  const EVENT = { briefed: 'Brief', shortlisted: 'Shortlist', invited: 'Invitations', bid: 'Bid', withdrawn: 'Bid withdrawn', question: 'Question', selecting: 'Comparison', engaged: 'Decision', planned: 'Project plan', hackathon: 'Student hackathon', judged: 'AI jury', final: 'Your decision', create: 'New work item', test: 'Test' };

  // ---------- the view and its place in the menu ----------
  const css = document.createElement('style');
  css.textContent = `
.jb-item{border:1px solid var(--line);border-radius:10px;background:var(--bg)}
.jb-item>button{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;width:100%;padding:12px 14px;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}
.jb-item b{font-size:13.5px;flex:1 1 200px;min-width:0}.jb-key{font:600 12px var(--font-mono);color:var(--moss-deep)}
.jb-item.on{background:var(--surface);border-color:var(--line-2)}
.jb-in{padding:0 14px 14px;display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.jb-says{border-top:1px solid var(--line);padding-top:9px;font-size:13px}
.jb-says summary{cursor:pointer;display:flex;gap:10px;align-items:baseline;list-style:none}.jb-says summary::-webkit-details-marker{display:none}
.jb-says summary b{font-size:13px;flex:0 1 auto}.jb-says summary .og-note{margin-left:auto;white-space:nowrap}
.jb-says summary::before{content:'';flex:none;width:6px;height:6px;border-right:1.6px solid var(--muted);border-bottom:1.6px solid var(--muted);transform:rotate(-45deg) translate(-1px,-1px);transition:transform .15s}
.jb-says[open] summary::before{transform:rotate(45deg) translate(-2px,-1px)}
.jb-text{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 0;font-size:13px;line-height:1.55}
.jb-text a{color:var(--moss-deep);font-weight:600}
.jb-copy{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start}
.jb-copy code,.jb-copy pre{margin:0;padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--bg);font:12px/1.5 var(--font-mono);overflow-wrap:anywhere;white-space:pre-wrap}
.jb-rule{border:1px solid var(--line);border-radius:12px;padding:14px;display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.jb-rule summary{cursor:pointer;font-weight:600;font-size:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.jb-rule summary .badge{margin-left:auto}
.jb-rule ol{margin:10px 0 0;padding-left:20px;font-size:13px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}.jb-rule li>p{margin:0 0 6px}
.jb-flow{list-style:none;margin:0;padding:0;display:grid;gap:0;counter-reset:s}
.jb-flow li{position:relative;counter-increment:s;padding:0 0 16px 38px;font-size:13.5px}
.jb-flow li::before{content:counter(s);position:absolute;left:0;top:-1px;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:var(--fg);color:var(--bg);font:600 12px var(--font-body)}
.jb-flow li:not(:last-child)::after{content:'';position:absolute;left:11.5px;top:26px;bottom:3px;width:1px;background:var(--line-2)}
.jb-flow li:last-child{padding-bottom:0}.jb-flow b{display:block}.jb-flow span{color:var(--muted);font-size:12.5px}
.jb-tabs{display:flex;gap:6px;flex-wrap:wrap}.jb-tabs button{border:1px solid var(--line-2);border-radius:999px;background:var(--surface);color:inherit;font:600 12px var(--font-mono);height:32px;padding:0 12px;cursor:pointer}
.jb-tabs button.on{background:var(--fg);color:var(--bg);border-color:var(--fg)}
.jb-c{border-left:2px solid var(--line-2);padding:1px 0 1px 12px}.jb-c small{color:var(--muted);font-size:12px}
.jb-c.new{border-left-color:var(--moss-deep)}
.jb-lab{display:inline-flex;align-items:center;height:24px;padding:0 9px;border-radius:6px;background:var(--bg);border:1px solid var(--line);font:500 12px var(--font-body)}
.jb-lab.ib{background:var(--ok-soft);border-color:var(--ok-line);color:var(--ok)}
#jb{margin-top:16px}
@media (max-width:640px){.jb-copy{grid-template-columns:minmax(0,1fr)}.jb-copy .btn{justify-self:start}}`;
  document.head.appendChild(css);
  const view = document.createElement('section'); view.className = 'view'; view.id = 'view-jira'; view.hidden = true;
  view.innerHTML = `<div class="wrap"><header class="phead"><div class="phead-main"><span class="eyebrow"><span>Bridge Match / Jira bridge</span></span>
    <h1 class="page-title"><span class="soft">Your problem stays</span> in your Jira</h1>
    <p class="page-sub">Jira is the task list many companies work in. Add one label there and the answers come back as comments.</p></div></header><div id="jb"></div></div>`;
  $('#view-challenges').after(view);
  VIEWS.push('jira'); VIEW_ROLES.jira = ['client'];
  const nav = $('.mainnav'), a = document.createElement('a');
  a.href = '#jira'; a.dataset.nav = 'jira'; a.dataset.role = 'client'; a.hidden = true; a.textContent = 'Jira bridge';
  const elsewhere = () => trial() && IB.trial.kind !== 'company';   // the sample Jira belongs to the company side of the trial
  if (!elsewhere()) $('a[data-nav="challenges"]', nav).after(a);
  const stop = () => { clearTimeout(S.timer); S.timer = null; };
  const later = ms => { stop(); S.timer = setTimeout(() => { if (document.body.dataset.view === 'jira') render(true); }, ms); };
  const route0 = route;
  route = function (v) { stop(); route0(v); if (document.body.dataset.view === 'jira') render(); };
  IB.api.onAuth(ev => { if (ev === 'SIGNED_OUT') { stop(); Object.assign(S, { con: null, open: null, token: null, tokenFor: null, setup: false }); } });

  // ---------- the page ----------
  const WORK = ['briefing', 'scouting', 'inviting', 'comparing'];
  let last = '';
  async function render(quiet) {
    const box = $('#jb');
    if (!ME) { box.innerHTML = '<div class="empty">Sign in to use this page.</div>'; return; }
    if (elsewhere()) {
      box.innerHTML = '<section class="card panel og-sec"><h3>The sample Jira is on the company side</h3><p class="og-note">In the trial, the factory’s Jira belongs to the company. Switch sides to add the label and watch the comments come back.</p><div class="og-acts"><button type="button" class="btn primary" id="jb-company">Open the company side</button></div></section>';
      $('#jb-company').onclick = () => IB.trial.start('company', 'jira'); return;
    }
    try {
      const cons = (await q(db().rpc('my_jira'))) || [];
      S.con = cons.find(c => c.id === S.tokenFor) || cons[0] || null;
      const items = S.con ? S.con.items : [];
      const [events, mine, world] = await Promise.all([
        items.length ? q(db().from('jira_events').select('ref,challenge_id,event,text,sent_at,error,created_at').in('challenge_id', items.map(i => i.challenge_id)).neq('event', 'create').order('created_at', { ascending: true })) : [],
        S.con ? q(db().from('challenges').select('id,code,title,status,candidates(id)').eq('owner_id', ME.id).order('created_at', { ascending: false }).limit(50)) : [],
        trial() ? IB.trial.ready : null]);
      if (document.body.dataset.view !== 'jira') return;
      const jira = world && world.jira ? world.jira.items() : null;
      // a background refresh leaves the page alone when nothing changed or someone is typing
      const sig = JSON.stringify([S.con, events.map(e => [e.ref, e.sent_at, e.error]), mine, jira, S.open, S.item, S.setup, !!S.token]);
      if (quiet && (sig === last || box.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) return later(4000);
      last = sig;
      if (S.open == null && items.length) S.open = items[0].challenge_id;
      const showSetup = !S.con || S.setup || S.token;
      const wide = showSetup ? setupHtml() : (jira ? standInHtml(jira) : '') + (jira ? '' : itemsHtml(items, events, mine)) + sendHtml(mine, items);
      box.innerHTML = `<div class="og-grid"><div class="og-list">${wide}</div>
        <div class="og-list">${jira && !showSetup ? itemsHtml(items, events, mine) : ''}${flowHtml()}${S.con ? conHtml() : ''}</div></div>`;
      wire(mine);
      later(items.some(i => WORK.includes(i.status)) || jira ? 2500 : 15000);
    } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }

  /* ---- what crossed ---- */
  const said = (i, mine) => { const c = mine.find(x => x.id === i.challenge_id); return IB.organiser.say(i.status, !!c && !(c.candidates || []).length); };
  function itemsHtml(items, events, mine) {
    return `<section class="card panel og-sec"><h3>On the bridge ${items.length ? pill(items.length + (items.length === 1 ? ' work item' : ' work items')) : ''}</h3>
      ${items.length ? items.map(i => {
        const on = S.open === i.challenge_id, ev = events.filter(e => e.challenge_id === i.challenge_id);
        return `<div class="jb-item${on ? ' on' : ''}"><button type="button" data-open="${i.challenge_id}" aria-expanded="${on}"><span class="jb-key">${esc(i.issue_key)}</span><b>${esc(i.title)}</b>${pill(said(i, mine), WORK.includes(i.status) ? 'warn' : i.status === 'engaged' ? 'ok' : '')}<span class="og-note">${i.from === 'website' ? 'Sent from here' : 'Came from Jira'} · ${when(i.created_at)}</span></button>
          ${on ? `<div class="jb-in"><div class="og-acts"><button type="button" class="btn ghost sm" data-ch="${i.challenge_id}">Open the challenge</button>${i.issue_url && /^https:\/\/[a-z0-9.-]+\.atlassian\.net\//.test(i.issue_url) ? `<a class="btn ghost sm" href="${esc(i.issue_url)}" target="_blank" rel="noopener">Open in Jira</a>` : ''}</div>
            ${trial() ? `<p class="og-note">${ev.filter(e => e.sent_at).length} comments written on ${esc(i.issue_key)}. Read them in the sample Jira on this page.</p>`
              : ev.length ? ev.map(e => `<details class="jb-says"><summary><b>${EVENT[e.event] || words(e.event)}</b><span class="og-note">${e.sent_at ? 'commented ' + when(e.sent_at) : e.error ? esc(e.error) : 'on its way'}</span></summary><p class="jb-text">${linked(e.text || '')}</p></details>`).join('')
              : '<p class="og-note">Nothing was written on the work item yet. The brief is the first comment.</p>'}</div>` : ''}</div>`; }).join('')
        : '<p class="og-note">No work item yet. Add the label <b>industrybridge</b> to one in Jira, or send a challenge below.</p>'}
    </section>`;
  }
  function sendHtml(mine, items) {
    const free = mine.filter(c => !items.some(i => i.challenge_id === c.id));
    return `<section class="card panel og-sec"><h3>Send a challenge to Jira</h3>
      ${!S.con.can_create ? '<p class="og-note">Needs the third rule. Open <b>Set up the rules</b> to add it.</p>'
        : free.length ? `<p class="og-note">It becomes a new work item there, and the updates follow it.</p><div class="og-acts"><select class="field-select" id="jb-pick" style="flex:1 1 240px;width:auto" aria-label="Challenge">${free.map(c => `<option value="${c.id}">${esc((c.code ? c.code + ' · ' : '') + c.title)}</option>`).join('')}</select><button class="btn primary" id="jb-send" type="button">Send to Jira</button></div>`
        : '<p class="og-note">Every challenge you posted here is already in Jira. Post a new one in <a href="#challenges">My challenges</a>.</p>'}
      <p class="og-msg" id="jb-send-msg"></p></section>`;
  }
  const flowHtml = () => `<section class="card panel og-sec"><h3>What crosses the bridge</h3><ol class="jb-flow">
      <li><b>A work item gets the label industrybridge</b><span>Its key, title, description, link and due date come here. Nothing else does: no attachments, no comments, no names.</span></li>
      <li><b>The agents write the brief and the shortlist</b><span>Both come back as comments. Nobody is contacted yet.</span></li>
      <li><b>You tick whom to invite</b><span>From the link in the comment, without another login.</span></li>
      <li><b>Nobody fits? Students get it</b><span>You open the problem as a hackathon. Teams hand in, five AI judges read, and the verdicts are comments too.</span></li>
      <li><b>Bids, the comparison and the plan arrive in Jira</b><span>You choose the solver. The agents never choose for you.</span></li></ol></section>`;
  function conHtml() {
    const c = S.con;
    return `<section class="card panel og-sec"><h3>${esc(c.name)} ${pill(c.sends_updates && c.last_used_at ? 'connected' : 'not finished', c.sends_updates && c.last_used_at ? 'ok' : 'warn')}</h3>
      <dl class="og-kv"><dt>From Jira</dt><dd>${c.last_used_at ? 'last heard ' + when(c.last_used_at) : 'nothing received yet'}</dd><dt>To Jira</dt><dd>${c.sends_updates ? 'comments are on' : 'comments are off'}</dd><dt>New items</dt><dd>${c.can_create ? 'on' : 'off'}</dd></dl>
      <div class="og-acts"><button class="btn ghost sm" type="button" id="jb-setup">${S.setup || S.token ? 'Back to the work items' : 'Set up the rules'}</button>${trial() ? '' : '<button class="btn ghost sm" type="button" id="jb-off">Disconnect</button>'}</div>
      <p class="og-msg" id="jb-con-msg"></p></section>`;
  }

  /* ---- setting up ---- */
  const copy = (text, label) => `<div class="jb-copy"><pre aria-label="${esc(label)}">${esc(text)}</pre><button type="button" class="btn ghost sm" data-copy="${esc(text)}">Copy</button></div>`;
  const BODY1 = '{\n  "issue": "{{issue.key}}",\n  "title": {{issue.summary.asJsonString}},\n  "description": {{issue.description.asJsonString}},\n  "url": "{{issue.url}}",\n  "deadline": "{{issue.dueDate}}"\n}';
  const BODY3 = '{\n  "issue": "{{createdIssue.key}}",\n  "url": "{{createdIssue.url}}",\n  "challenge": "{{webhookData.challenge}}"\n}';
  const LABELS = '{\n  "update": { "labels": [ { "add": "{{webhookData.label}}" } ] }\n}';
  function request(body) {
    return `<p>Web request URL</p>${copy(FN, 'Web request URL')}
      <p style="margin-top:8px">HTTP method <b>POST</b>, body <b>Custom data</b>:</p>${copy(body, 'Request body')}
      <p style="margin-top:8px">Header <b>X-IB-Jira-Token</b>. Tick <b>Hidden</b> next to it. Its value:</p>
      ${S.token ? copy(S.token, 'Token') : '<p class="og-note">The token was shown once, when you made the connection. Lost it? Disconnect and connect again.</p>'}`;
  }
  const hookForm = (id, saved) => `<form class="og-form" data-hook="${id}"><div class="two"><label class="field" style="margin:0">Webhook URL<input class="text-input" name="url" required placeholder="https://api-private.atlassian.com/automation/webhooks/…"></label>
      <label class="field" style="margin:0">Secret<input class="text-input" name="token" autocomplete="off" required></label></div>
      <div class="og-acts"><button class="btn primary sm" type="submit">${saved ? 'Replace' : 'Save'}</button><span class="og-msg"></span></div></form>`;
  function setupHtml() {
    if (trial()) return `<section class="card panel og-sec"><h3>Connect your own Jira</h3><p>In the trial the Jira side is a sample on this page. With an account you connect your own Jira site here, with three Automation rules that take about ten minutes. These are the rules:</p>${rules()}</section>`;
    if (!S.con) return `<section class="card panel og-sec"><h3>Connect your Jira</h3>
      <p>You need to be allowed to make Automation rules in one Jira space (project). IndustryBridge gets no login to your Jira: your own rules decide what is sent and where the comments go.</p>
      <form class="og-form" id="jb-new"><label class="field" style="margin:0">Name of this connection<input class="text-input" id="jb-name" maxlength="60" required placeholder="e.g. Factory board"></label>
      <div class="og-acts"><button class="btn primary" type="submit">Connect Jira</button></div><p class="og-msg" id="jb-new-msg"></p></form></section>`;
    return `<section class="card panel og-sec"><h3>Set up the rules</h3>
      ${S.token ? '<div class="og-warn"><b>Copy the token now.</b> It is shown only once and works like a password for this connection.</div>' + copy(S.token, 'Token') : ''}
      <p>In your Jira space open <b>Space settings</b>, <b>Automation</b>, <b>Create rule</b>. The first two rules are enough to start.</p>${rules()}
      <form class="og-form" id="jb-test"><label class="field" style="margin:0">Try it: the key of any work item in that space<input class="text-input" id="jb-key" placeholder="e.g. KAN-1" maxlength="30" required></label>
      <div class="og-acts"><button class="btn ghost" type="submit"${S.con.sends_updates ? '' : ' disabled'}>Write a test comment</button><span class="og-msg" id="jb-test-msg">${S.con.sends_updates ? '' : 'Save rule 2 first.'}</span></div></form></section>`;
  }
  function rules() {
    const c = S.con || {}, t = trial();
    return `<details class="jb-rule"${t || c.last_used_at ? '' : ' open'}><summary>1. Send to IndustryBridge ${pill(c.last_used_at && !t ? 'working' : 'needed', c.last_used_at && !t ? 'ok' : '')}</summary><ol>
        <li><p>Trigger <b>Field value changed</b>: field <b>Labels</b>, change type <b>Value added</b>.</p></li>
        <li><p>Condition <b>Work item fields condition</b>: Labels contains any of <b>industrybridge</b>.</p></li>
        <li><p>Action <b>Send web request</b>. Tick <b>Delay execution of subsequent rule actions until we've received a response</b>.</p>${request(BODY1)}</li>
        <li><p>Action <b>Add comment to work item</b>:</p>${copy('{{webhookResponse.body.message}}', 'Comment')}</li></ol></details>
      <details class="jb-rule"${!t && c.last_used_at && !c.sends_updates ? ' open' : ''}><summary>2. Updates from IndustryBridge ${pill(c.sends_updates && !t ? 'saved' : 'needed', c.sends_updates && !t ? 'ok' : '')}</summary><ol>
        <li><p>Trigger <b>Incoming webhook</b>, run it for the <b>work items provided in the webhook body</b>.</p></li>
        <li><p>Action <b>Add comment to work item</b>:</p>${copy('{{webhookData.text}}', 'Comment')}</li>
        <li><p>Optional, shows the stage as a label. If <b>{{webhookData.label}}</b> is not empty, action <b>Edit work item</b> with these <b>Additional fields</b>:</p>${copy(LABELS, 'Additional fields')}</li>
        ${t ? '' : `<li><p>Turn the rule on, open the trigger again and paste its URL and secret here:</p>${hookForm('jira_set_hook', c.sends_updates)}</li>`}</ol></details>
      <details class="jb-rule"><summary>3. Work items from IndustryBridge ${pill(c.can_create && !t ? 'saved' : 'optional', c.can_create && !t ? 'ok' : '')}</summary><ol>
        <li><p>Trigger <b>Incoming webhook</b>, with <b>no work items from the webhook</b>.</p></li>
        <li><p>Action <b>Create work item</b> in your space. Summary, then Description:</p>${copy('{{webhookData.title}}', 'Summary')}<div style="height:6px"></div>${copy('{{webhookData.description}}', 'Description')}</li>
        <li><p>Action <b>Send web request</b>:</p>${request(BODY3)}</li>
        ${t ? '' : `<li><p>Turn the rule on, open the trigger again and paste its URL and secret here:</p>${hookForm('jira_set_create', c.can_create)}</li>`}</ol></details>
      <p class="og-note"><b>Who can act:</b> anyone who can read the work item can open the link in its comments and invite, counter or choose for your company. Use a space that only those people can see.</p>
      <p class="og-note"><b>Jira counts automation steps.</b> The Free plan includes 150 a month, and one problem from brief to plan uses about 25 to 40. Beyond that Jira stops the rules or charges for them, depending on your settings (<a href="https://support.atlassian.com/cloud-automation/docs/how-is-my-usage-calculated/" target="_blank" rel="noopener">Atlassian's page</a>).</p>`;
  }

  /* ---- trial only: a card that stands in for the Jira site ---- */
  function standInHtml(list) {
    list = list.slice().sort((x, y) => Number(y.key.split('-')[1]) - Number(x.key.split('-')[1]));   // the newest first, as on a board
    const cur = list.find(i => i.key === S.item) || [...list].reverse().find(i => !i.labels.includes('industrybridge')) || list[0]; S.item = cur.key;
    const marked = cur.labels.includes('industrybridge') || cur.comments.length;
    return `<section class="card panel og-sec" id="jb-standin"><h3>Sample Jira ${pill('stand-in', 'warn')}</h3>
      <p class="og-note">No Jira site is connected in the trial. This card plays the company's Jira and its three rules; the code between the two sides is the one that runs on our server.</p>
      <div class="jb-tabs" role="tablist" aria-label="Work items">${list.map(i => `<button type="button" role="tab" data-item="${esc(i.key)}" aria-selected="${i === cur}" class="${i === cur ? 'on' : ''}">${esc(i.key)}</button>`).join('')}</div>
      <div class="og-sec" style="margin-top:4px"><p style="font-size:17px;font-weight:650;letter-spacing:-.01em">${esc(cur.title)}</p>
        <p style="white-space:pre-wrap">${esc(cur.description)}</p>
        <div class="og-tags" aria-label="Labels">${cur.labels.map(l => `<span class="jb-lab${/^(ib-|industrybridge)/.test(l) ? ' ib' : ''}">${esc(l)}</span>`).join('') || '<span class="og-note">No labels</span>'}</div>
        ${marked ? '' : '<div class="og-acts"><button type="button" class="btn primary" id="jb-label">Add the label industrybridge</button><span class="og-note">That is all a person does in Jira.</span></div><p class="og-msg" id="jb-label-msg"></p>'}
        ${cur.comments.length ? `<p class="og-note" style="margin-top:6px">${cur.comments.length} comment${cur.comments.length === 1 ? '' : 's'}, newest first</p>` + cur.comments.slice().reverse().map((c, n) => {
            const [first, ...rest] = c.text.split('\n');
            return n < 2 || !rest.length ? `<div class="jb-c${n ? '' : ' new'}"><small>${esc(c.from)} · ${when(c.at)}</small><p class="jb-text" style="margin-top:2px">${linked(c.text)}</p></div>`
              : `<details class="jb-says"><summary><b>${esc(first.slice(0, 90))}</b><span class="og-note">${when(c.at)}</span></summary><p class="jb-text">${linked(rest.join('\n'))}</p></details>`; }).join('') : ''}
      </div></section>`;
  }

  // ---------- buttons ----------
  function wire(mine) {
    const box = $('#jb');
    box.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { S.open = S.open === b.dataset.open ? '' : b.dataset.open; if (trial()) { const i = S.con.items.find(x => x.challenge_id === b.dataset.open); S.item = i.issue_key; } render(); });
    box.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => { IB.organiser.ch = { id: b.dataset.ch, ticks: {} }; location.hash = 'challenges'; });
    box.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; }
      catch (e) { const r = document.createRange(); r.selectNodeContents(b.previousElementSibling); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Selected'; }
      setTimeout(() => { b.textContent = 'Copy'; }, 1600);
    });
    box.querySelectorAll('[data-item]').forEach(b => b.onclick = () => { S.item = b.dataset.item; const i = S.con.items.find(x => x.issue_key === S.item); if (i) S.open = i.challenge_id; render(); });
    const on = (id, ev, fn) => { const e = $('#' + id); if (e) e[ev] = fn; };
    on('jb-setup', 'onclick', () => { if (S.setup || S.token) { S.setup = false; S.token = null; S.tokenFor = null; } else S.setup = true; render(); scrollTo({ top: 0 }); });
    on('jb-label', 'onclick', async e => {
      const b = e.currentTarget, key = S.item; busy(b, true, 'The rule is running…');
      const w = await IB.trial.ready, r = await w.jira.addLabel(key);
      if (r && !r.ok) { const m = $('#jb-label-msg'); if (m) { m.className = 'og-msg bad'; m.textContent = r.message; } }
      S.open = ((w.store.get('jira_links').find(l => l.issue_key === key)) || {}).challenge_id || S.open; render();
    });
    on('jb-send', 'onclick', async e => {
      const b = e.currentTarget, m = $('#jb-send-msg'), id = $('#jb-pick').value; busy(b, true, 'Sending…');
      try { await q(db().rpc('jira_send', { p_id: S.con.id, p_ch: id })); m.className = 'og-msg ok'; m.textContent = 'On its way. The new work item shows up here in a minute.'; S.open = id; S.item = null; later(3000); }
      catch (x) { m.className = 'og-msg bad'; m.textContent = x.message; }
      busy(b, false, 'Send to Jira');
    });
    on('jb-new', 'onsubmit', async e => {
      e.preventDefault(); const b = $('button', e.target); busy(b, true, 'Connecting…');
      try { const r = await q(db().rpc('jira_connect', { p_name: $('#jb-name').value.trim() })); S.token = r.token; S.tokenFor = r.id; S.setup = true; render(); }
      catch (x) { busy(b, false, 'Connect Jira'); const m = $('#jb-new-msg'); m.className = 'og-msg bad'; m.textContent = x.message; }
    });
    box.querySelectorAll('[data-hook]').forEach(f => f.onsubmit = async e => {
      e.preventDefault(); const b = $('button', f), m = $('.og-msg', f); busy(b, true, 'Saving…');
      try { await q(db().rpc(f.dataset.hook, { p_id: S.con.id, p_url: f.url.value.trim(), p_token: f.token.value.trim() })); f.reset(); document.activeElement.blur(); toast('Saved'); render(); }
      catch (x) { busy(b, false, 'Save'); m.className = 'og-msg bad'; m.textContent = x.message; }
    });
    on('jb-test', 'onsubmit', async e => {
      e.preventDefault(); const b = $('button', e.target), m = $('#jb-test-msg'); busy(b, true);
      try { await q(db().rpc('jira_test', { p_id: S.con.id, p_issue: $('#jb-key').value.trim() })); m.className = 'og-msg ok'; m.textContent = 'Sent. The comment should appear on the work item within two minutes.'; }
      catch (x) { m.className = 'og-msg bad'; m.textContent = x.message; }
      busy(b, false);
    });
    on('jb-off', 'onclick', async e => {
      const b = e.currentTarget;
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to disconnect'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Disconnect'; } }, 4000); return; }
      try { await q(db().rpc('jira_disconnect', { p_id: S.con.id })); Object.assign(S, { con: null, token: null, tokenFor: null, setup: false, open: null }); toast('Disconnected'); render(); }
      catch (x) { const m = $('#jb-con-msg'); m.className = 'og-msg bad'; m.textContent = x.message; }
    });
  }
})();
