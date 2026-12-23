/* IndustryBridge · the registration form (#register). A new account sees this page after its first sign-in, and nothing else
 * until it is sent: index.html (mustRegister) decides who, register_account() in the database does the work. It runs once
 * per account and refuses the admin role. Loaded after desk.js and requests.js.
 */
(() => {
  if (typeof MEETUP !== 'undefined' && MEETUP) return;
  if (!window.IB || !IB.desk || !IB.requests) return;
  const { db, q, say, busy } = IB.desk;

  const css = document.createElement('style');
  css.textContent = `
#view-register .wrap{max-width:820px}
#view-register .phead{display:block;text-align:center}#view-register .page-sub{margin-inline:auto;max-width:52ch}
#rg-form{margin-top:22px;padding:24px;display:grid;gap:18px}
#rg-form fieldset{border:0;margin:0;padding:0;min-width:0}#rg-form legend{font-weight:600;font-size:13.5px;padding:0;margin-bottom:10px}
#rg-form .rq-pick{grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}
.rg-end{display:flex;gap:10px 16px;align-items:center;flex-wrap:wrap;justify-content:space-between}
@media (max-width:560px){#rg-form{padding:18px}.rg-end{flex-direction:column-reverse}.rg-end .btn{width:100%}}`;
  document.head.appendChild(css);

  // what is asked depends on the role: [name, line, label of the organisation, its example, label of the second field, its example]
  const ROLES = {
    student: ['Student', 'Join competitions, find a team, hand in work', 'University', 'e.g. Universiti Teknikal Malaysia Melaka', 'Course and year', 'e.g. Computer Science, year 3'],
    client: ['Company or organiser', 'Post a problem, or run a competition', 'Company or university', 'e.g. Melaka Factory Futures Network', 'Your position', 'e.g. Production manager'],
    expert: ['Expert', 'Get invited to company problems as a researcher', 'University or lab', 'e.g. Universiti Teknologi Malaysia', 'Your position', 'e.g. Senior lecturer'],
    partner: ['Solution company', 'Get invited to company problems as a supplier', 'Company', 'e.g. Lensa Automation', 'Your position', 'e.g. Technical director'],
    mentor: ['Mentor', 'Guide teams in a competition', 'Company or university', 'e.g. Intel Penang', 'What can you help with?', 'e.g. Machine vision, pitching'],
  };

  const page = document.createElement('section');
  page.className = 'view'; page.id = 'view-register'; page.hidden = true;
  $('#view-bridge-admin').after(page);
  VIEWS.push('register');

  function draw() {
    const v = id => $('#' + id).value.trim();
    let pick = null, kind = null;
    page.innerHTML = `<div class="wrap"><header class="phead"><span class="eyebrow">One step left</span>
        <h1 class="page-title"><span class="soft">Create your</span> account</h1><p class="page-sub">You are signed in as ${esc(ME.email || 'a new account')}. Tell us who you are, and the site opens for your role.</p></header>
      <form class="card" id="rg-form" novalidate>
        <fieldset><legend>I am a</legend><div class="rq-pick">${Object.entries(ROLES).map(([k, r]) => `<label><input type="radio" name="rg-role" value="${k}"><b>${r[0]}</b><small>${r[1]}</small></label>`).join('')}</div></fieldset>
        <div id="rg-more" class="st-form" hidden>
          <div class="field"><label for="rg-name">Your name</label><input class="text-input" id="rg-name" maxlength="120" autocomplete="name" value="${esc(ME.full_name || '')}"></div>
          <div id="rg-find"></div>
          <div class="two"><div class="field"><label for="rg-org" id="rg-org-l"></label><input class="text-input" id="rg-org" maxlength="160" autocomplete="organization"></div>
            <div class="field"><label for="rg-title" id="rg-title-l"></label><input class="text-input" id="rg-title" maxlength="120"></div></div>
        </div>
        <p class="st-msg" id="rg-msg" role="status" aria-live="polite"></p>
        <div class="rg-end"><button class="btn ghost" type="button" id="rg-out">Use another account</button><button class="btn primary lg" type="submit" id="rg-go" disabled>Create my account</button></div>
        <p class="muted" style="margin:0;font-size:12.5px">Need a second role later? Ask for it in the account menu. Only an admin can give admin access.</p>
      </form></div>`;
    $('#rg-form').addEventListener('change', e => {
      if (e.target.name !== 'rg-role') return;
      kind = e.target.value; pick = null; say('#rg-msg', '');
      const r = ROLES[kind], find = $('#rg-find');
      $('#rg-org-l').textContent = r[2]; $('#rg-org').placeholder = r[3];
      $('#rg-title-l').innerHTML = `${r[4]} <small class="muted">(optional)</small>`; $('#rg-title').placeholder = r[5];
      $('#rg-more').hidden = false; $('#rg-go').disabled = false; find.innerHTML = '';
      if (kind === 'expert' || kind === 'partner') IB.requests.finder(find, kind, (id, row) => {
        pick = id; if (row && id) $('#rg-org').value = kind === 'expert' ? (row.university || '') : row.company;
        say('#rg-msg', id ? 'An admin checks that this profile is yours. Your account works at once; invitations to the profile come after the check.' : '');
      }, null, 'You can register without it.');
    });
    $('#rg-out').onclick = async e => { busy(e.currentTarget, true); try { await IB.api.signOut(); } catch (x) { say('#rg-msg', x.message, 'bad'); busy($('#rg-out'), false); } };
    $('#rg-form').addEventListener('submit', async e => {
      e.preventDefault();
      const need = [['rg-name', 'Add your name.'], ['rg-org', `Add your ${ROLES[kind][2].toLowerCase()}.`]].find(([id]) => v(id).length < 2);
      if (need) { say('#rg-msg', need[1], 'bad'); $('#' + need[0]).focus(); return; }
      const go1 = $('#rg-go'); busy(go1, true, 'Creating your account…');
      try {
        await q(db().rpc('register_account', { p_role: kind, p_name: v('rg-name'), p_organisation: v('rg-org'), p_title: v('rg-title') || null,
          p_expert: kind === 'expert' ? pick : null, p_partner: kind === 'partner' ? pick : null }));
        await registered(kind);
        page.innerHTML = '';
      } catch (x) { say('#rg-msg', x.message, 'bad'); busy(go1, false, 'Create my account'); }
    });
  }

  const route0 = route;
  route = function (v) {
    route0(v);
    if (document.body.dataset.view === 'register' && !$('#rg-form')) draw();
  };
})();
