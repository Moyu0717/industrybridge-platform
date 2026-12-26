/* IndustryBridge · the partner hunt on My challenges (PLAN.md 8.9). Loaded after host-tools.js.
 *   When no company on the shortlist fits, the client can let a crew of agents look on the web: hunt_partners(challenge) starts
 *   it, partner_hunts.board shows where the crew is, hunt_finds holds every company it looked at: the quotes from its own
 *   website, the objection, the answer, what to ask first, and why the others were rejected. hunt_review puts a find aside.
 *   hunt_invite(challenge, finds) invites the ticked ones the way a listed expert is invited: Guardian, Messenger, Bid Room.
 * We have no address of these companies and never look for one. The letter goes to a stand-in under .test, so it can only reach
 * our own inbox, and only while the server redirects every email there (20261224700000_hunt_contact.sql).
 */
(() => {
  if (!window.IB || !IB.organiser || !IB.desk) return;
  const { db, q, soft, badge, busy } = IB.desk;
  const FITS = 60, START = ['shortlisted', 'invited', 'receiving'], ON = ['queued', 'running', 'waiting'];
  const CREW = [['Hunt Lead', 'plans and decides'], ['Scouts', 'search the web'], ['Page Reader', 'opens their sites'], ['Verifier', 'wants a quote'], ['Skeptic', 'argues against'], ['Scorer', 'scores 0 to 100']];
  const AT = { plan: 0, search: 1, read: 2, verify: 3, doubt: 4, answer: 3, score: 5, decide: 0 };
  const NOW = { plan: 'The Hunt Lead is choosing which kinds of company to look for.', search: 'The Scouts are searching the web, one for each kind of company.', read: 'The Page Reader is opening the companies’ own websites.',
    verify: 'The Verifier only keeps what it can quote from those websites.', doubt: 'The Skeptic, on another AI model, is looking for reasons against each company.', answer: 'The Verifier may answer the Skeptic, but only with another quote.',
    score: 'The Scorer is scoring what is left, on the same scale as the Matchmaker.', decide: 'The Hunt Lead is deciding: enough, or once more with other words.' };
  const STAGE = { found: 'found', read: 'website read', checked: 'proved', scored: 'scored', rejected: 'rejected' };
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const web = (url, text) => /^https:\/\/[^\s"<>]+$/.test(url || '') ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer nofollow" style="text-decoration:underline;overflow-wrap:anywhere">${esc(text)}</a>` : esc(text);
  const ticks = new Set();
  let timer = null, back = null;   // back: the problem to scroll back to after the page was drawn again

  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
#hu-card{scroll-margin-top:130px}.hu-crew .og-step b{display:block;font-size:12px}.hu-crew .og-step small{display:block;font-size:10.5px;opacity:.85;margin-top:1px}
.hu-find{display:grid;gap:6px;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--bg);font-size:13px}.hu-find.off{opacity:.6}
.hu-find header{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}.hu-find header b{font-size:13.5px}
.hu-find p{font-size:13px}.hu-find ul,.hu-more ul{margin:6px 0 0;padding-left:18px;display:grid;gap:6px;font-size:12.5px}.hu-find q,.hu-more q{color:var(--muted)}
.hu-more summary,.hu-find summary{cursor:pointer;font-size:12.5px;color:var(--muted)}` }));

  const crew = b => { const now = AT[b.phase] ?? 0; return `<div class="og-steps hu-crew" aria-label="The crew">${CREW.map((c, i) => `<span class="og-step ${i === now ? 'now' : b.phase !== 'plan' && i < now || b.round > 1 ? 'done' : ''}"><b>${c[0]}</b><small>${c[1]}</small></span>`).join('')}</div>`; };
  const words = b => (b.lanes || []).length ? `<details class="hu-more"><summary>What was searched</summary><ul>${b.lanes.map(l => `<li><b>${esc(l.kind)}</b>${l.round > 1 ? ' (second round)' : ''}: ${(l.asked || []).map(a => `“${esc(a.q)}”`).join(', ') || 'not searched yet'}${l.why ? `<br><span class="og-note">${esc(l.why)}</span>` : ''}</li>`).join('')}</ul>
      <p class="og-note" style="margin-top:6px">These exact words went to a search engine. They never contain your name, a number or a sentence of yours.</p></details>` : '';
  function working(h) {
    const b = h.board || { phase: 'plan', round: 1 }, list = b.companies || [];
    return `${crew(b)}<p class="og-msg"><span class="og-spin"></span> ${h.status === 'waiting' ? esc(h.note || 'The free AI models are busy. The crew goes on by itself.') : NOW[b.phase] || NOW.plan}${b.round > 1 ? ' Second round.' : ''} This part updates by itself.</p>
      ${list.length ? `<div class="og-list">${list.map(x => `<div class="og-row"><div><b>${esc(x.name)}</b><small>${esc([x.site, x.state].filter(Boolean).join(' · '))}</small>${x.reason ? `<small>${esc(x.reason)}</small>` : x.objection ? `<small>Against it: ${esc(x.objection)}</small>` : ''}</div>${badge(x.score != null && x.stage === 'scored' ? `${x.score}/100` : STAGE[x.stage] || x.stage, x.stage === 'rejected' ? 'bad' : ['checked', 'scored'].includes(x.stage) ? 'ok' : '')}</div>`).join('')}</div>` : ''}${words(b)}`;
  }
  const HELD = { opted_out: 'opted out: not sent', too_soon: 'invited recently: not sent', no_contact: 'no contact: not sent' };
  /** What the Messenger wrote, and where it went. */
  const letter = i => i && i.body ? `<details><summary>The letter</summary><p style="margin-top:6px"><b>${esc(i.subject || '')}</b></p><p style="white-space:pre-wrap">${esc(i.body)}</p>
      <p class="og-note" style="margin-top:6px">${IB.trial && IB.trial.on ? 'In the trial nothing is sent.' : 'This is a demo: it went to our own inbox, not to the company.'}</p></details>` : '';
  function find(f, i, pick) {
    const sent = i && i.sent_at, held = i && !sent && HELD[i.guardian_result];
    const off = f.review === 'aside', fit = f.fit || {}, quotes = (f.facts || []).filter(x => x.kind !== 'answer'), reply = (f.facts || []).find(x => x.kind === 'answer');
    return `<article class="hu-find ${off ? 'off' : ''}"><header><div>${pick && !off && !sent ? `<input type="checkbox" data-hu-tick="${esc(f.id)}" aria-label="Invite ${esc(f.company)}" ${ticks.has(f.id) ? 'checked' : ''} style="margin:0 6px 0 0;vertical-align:-2px">` : ''}<b>${esc(f.company)}</b> <span class="og-note">· ${f.score}/100${f.state ? ' · ' + esc(f.state) : ''} · ${web(f.website, f.site)}</span></div>${sent ? badge('invited', 'ok') : held ? badge(held, 'bad') : badge(f.review === 'added' ? 'in the directory · not joined' : 'found on the web · not joined', f.verdict === 'fits' ? 'ok' : '')}</header>
      ${f.what ? `<p>${esc(f.what)}</p>` : ''}
      ${off ? '' : `<p><b>Against it:</b> ${esc(f.objection || '–')}${f.answer ? `<br><b>Answered:</b> ${esc(f.answer)}` : ' <span class="og-note">Not answered yet.</span>'}</p>
      ${f.ask_first ? `<p><b>Ask them first:</b> ${esc(f.ask_first)}</p>` : ''}
      <details><summary>${plural(quotes.length + (reply ? 1 : 0), 'quote', 'quotes')} from their website, and the five scores</summary><ul>${[...quotes, ...(reply ? [reply] : [])].map(x => `<li>${esc(x.claim)} <q>${esc(x.quote)}</q> ${web(x.url, 'source')}</li>`).join('')}</ul>
        <p class="og-note" style="margin-top:8px">Topic ${fit.topic ?? '–'} · industry ${fit.industry ?? '–'} · recent ${fit.recent ?? '–'} · impact ${fit.impact ?? '–'} · capacity ${fit.capacity ?? '–'}. What their website does not prove is capped.${f.risks ? ` Risk: ${esc(f.risks)}` : ''}</p></details>`}
      ${letter(i)}
      ${f.review === 'added' || sent ? '' : `<div class="og-acts"><button class="btn ghost sm" type="button" data-hu-find="${esc(f.id)}" data-hu-to="${off ? 'found' : 'aside'}">${off ? 'Take it back' : 'Put aside'}</button></div>`}</article>`;
  }
  function finished(h, finds, inv, may, writing) {
    const b = h.board || {}, good = finds.filter(f => f.verdict !== 'rejected').sort((x, y) => (x.review === 'aside') - (y.review === 'aside') || y.score - x.score), bad = finds.filter(f => f.verdict === 'rejected'), fits = good.filter(f => f.verdict === 'fits').length;
    return `<p>${esc(h.summary || '')}${fits ? '' : good.length ? ' Look at the ones below before you decide.' : ''}</p>
      ${good.length ? `<div class="og-list">${good.map(f => find(f, inv.find(i => i.candidate_id === f.candidate_id), may && f.verdict !== 'rejected')).join('')}</div>
        ${writing ? '<p class="og-msg"><span class="og-spin"></span> The Guardian is checking opt-outs and the Messenger is writing each invitation.</p>' : may && good.some(f => f.review !== 'aside' && !inv.some(i => i.candidate_id === f.candidate_id && i.sent_at)) ? `<div class="og-acts"><button class="btn primary" type="button" id="hu-invite">Invite the ticked companies</button><span class="og-note">The Guardian checks each one, the Messenger writes the letter without your name. ${IB.trial && IB.trial.on ? 'In the trial nothing is sent.' : 'This is a demo: it goes to our own inbox, not to the company.'}</span></div>` : ''}
        <p class="og-note">These companies have not joined IndustryBridge. We keep no email address or phone number of them. AI agents wrote this from public websites, so it can be wrong: check it with the company.</p>` : ''}
      ${bad.length ? `<details class="hu-more"><summary>${plural(bad.length, 'company', 'companies')} rejected, with the reason</summary><ul>${bad.map(f => `<li><b>${esc(f.company)}</b> (${web(f.website, f.site)}): ${esc(f.reason || '')}</li>`).join('')}</ul></details>` : ''}${words(b)}`;
  }

  /** Nobody on the list, but the crew is out or came back with companies: the page's "Next step" and status say so. */
  function hint(c, main, ours, on, n) {
    const card = $('.og-next', main), go = $('#og-next-go'); if (!card || !go || c.status !== 'shortlisted' || ours.length || !on && !n) return;
    const text = card.querySelector('span'); text.className = ''; text.removeAttribute('role');
    text.textContent = on ? 'The agents are searching the web' : `${plural(n, 'company', 'companies')} found on the web`;
    go.textContent = on ? 'See the search' : 'Choose companies';
    go.onclick = () => $('#hu-card').scrollIntoView({ block: 'start', behavior: 'smooth' });
    [main.querySelector('h3 .badge'), document.querySelector('.og-row.on .badge')].forEach(b => { if (b) b.textContent = on ? 'searching the web' : 'choose who to invite'; });
  }

  async function draw(c, main, cands) {
    const hunts = await soft(db().from('partner_hunts').select('id,status,round,board,summary,note,created_at').eq('challenge_id', c.id).order('created_at', { ascending: false }).limit(3));
    const h = hunts[0] || null, [finds, brief] = await Promise.all([h && h.status === 'done' ? soft(db().from('hunt_finds').select('*').eq('hunt_id', h.id).order('score', { ascending: false })) : [],
      soft(db().from('challenge_briefs').select('track_open').eq('challenge_id', c.id).maybeSingle(), null)]);
    const asked = finds.map(f => f.candidate_id).filter(Boolean), inv = asked.length ? await soft(db().from('invitations').select('candidate_id,guardian_result,sent_at,subject,body').in('candidate_id', asked)) : [];
    if (IB.organiser.ch.id !== c.id || !main.isConnected) return;
    const ours = cands.filter(k => !asked.includes(k.id));   // the companies from this list are on the shortlist once they are invited
    const may = START.includes(c.status), best = Math.max(0, ...ours.map(k => k.score || 0)), company = Math.max(0, ...ours.filter(k => k.solver_type === 'partner').map(k => k.score || 0));
    if (!h && !may) return;
    const on = h && ON.includes(h.status), weak = best < FITS, none = company < FITS, first = none && !!brief && brief.track_open < 50, stuck = h && h.status === 'failed', go1 = stuck ? 'Go on' : h ? 'Look again' : 'Let the agents look on the web';
    let box = $('#hu-card'); const opened = box ? [...box.querySelectorAll('details')].map(d => d.open) : [];
    if (!box) {
      box = document.createElement('section'); box.className = 'card panel og-sec'; box.id = 'hu-card'; box.style.marginTop = '12px';
      const top = $('#og-open'), list = $('#og-short');
      weak && first ? main.firstElementChild.after(box) : weak && top ? top.after(box) : list ? list.after(box) : main.appendChild(box);
    }
    box.innerHTML = `<h3>Look for a company on the web ${on ? badge('working', 'warn') : h && h.status === 'done' ? badge(`${plural(finds.filter(f => f.verdict === 'fits').length, 'fits', 'fit')}`, finds.some(f => f.verdict === 'fits') ? 'ok' : '') : first ? badge('suggested', 'ok') : ''}</h3>
      ${on ? working(h) : h && h.status === 'done' ? finished(h, finds, inv, may, c.status === 'inviting' && asked.length) : stuck ? `<p class="og-msg bad">${esc(h.note || 'The crew stopped half way.')} What was checked so far is kept.</p>`
        : `<p>${!none ? 'None of the companies above is quite right?' : ours.some(k => k.solver_type === 'partner') ? `The best company on IndustryBridge is only ${company} out of 100.` : 'No company on IndustryBridge fits this problem.'} Six agents can look for one on the web. They read each company’s own website, keep only what they can quote, argue about it and score it.</p>`}
      ${!on && may && hunts.length < 3 ? `<div class="og-acts"><button class="btn ${h ? 'ghost' : first ? 'primary' : 'ghost'}" type="button" id="hu-go">${go1}</button><span class="og-note">${h && !stuck ? 'With other words than before.' : 'About two minutes. Nobody is contacted, and the search words never name you.'}</span></div>` : ''}
      <p class="og-msg bad" id="hu-msg" role="status" hidden></p>`;
    box.querySelectorAll('details').forEach((d, i) => { d.open = !!opened[i]; });
    hint(c, main, ours, on, h && h.status === 'done' ? finds.filter(f => f.verdict !== 'rejected' && f.review !== 'aside').length : 0);
    if (back === c.id) { box.scrollIntoView({ block: 'start' }); if (c.status !== 'inviting') back = null; }
    const tell = x => { const m = $('#hu-msg'); if (m) { m.hidden = false; m.textContent = x.message; } };
    const b = $('#hu-go'); if (b) b.onclick = async () => { busy(b, true); try { await q(db().rpc('hunt_partners', { p_ch: c.id })); await draw(c, main, cands); } catch (x) { busy(b, false); tell(x); } };
    box.querySelectorAll('[data-hu-tick]').forEach(t => t.onchange = () => ticks[t.checked ? 'add' : 'delete'](t.dataset.huTick));
    const go = $('#hu-invite'); if (go) go.onclick = async () => {
      const p_finds = finds.map(f => f.id).filter(id => ticks.has(id));
      if (!p_finds.length) return tell({ message: 'Tick at least one company first.' });
      busy(go, true);
      try { await q(db().rpc('hunt_invite', { p_ch: c.id, p_finds })); p_finds.forEach(id => ticks.delete(id)); back = c.id; await IB.organiser.reload(); } catch (x) { busy(go, false); tell(x); }
    };
    box.querySelectorAll('[data-hu-find]').forEach(t => t.onclick = async () => { busy(t, true); try { await q(db().rpc('hunt_review', { p_find: t.dataset.huFind, p_action: t.dataset.huTo })); await draw(c, main, cands); } catch (x) { busy(t, false); tell(x); } });
    clearTimeout(timer);
    if (on) timer = setTimeout(function again() { if (box.isConnected && document.body.dataset.view === 'challenges') draw(c, main, cands).catch(e => console.warn(e)); }, 2500);
  }

  const before = IB.organiser.onChallenge;
  IB.organiser.onChallenge = function (c, main, cands) {
    if (before) before.apply(this, arguments);
    if (!c.program_id) draw(c, main, cands || []).catch(e => console.warn(e));   // open to students: the problem is on its way already
  };
})();
