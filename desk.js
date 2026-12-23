/* IndustryBridge · small tools shared by solver.js, requests.js, team-help.js, bridge-admin.js and poster-desk.js.
 * Loaded after staff.js and organiser.js, whose st-* and og-* styles the pages reuse. Nothing here talks to an AI model.
 */
(() => {
  if (typeof MEETUP !== 'undefined' && MEETUP) return;
  if (!window.IB || !IB.api) return;

  const db = () => IB.api.client();
  // A table or function the database has not got yet: the site can be newer than the database for a while.
  const notYet = e => /PGRST20[25]|42P01|42883/.test((e && e.code) || '') || /could not find the (table|function)|does not exist/i.test((e && e.message) || '');
  function nice(e) {
    const m = String((e && (e.message || e.error_description)) || e || 'Something went wrong.');
    if (notYet(e)) return 'This needs a database update that is not in yet. Ask an admin to run the newest migration.';
    if (/row-level security|permission denied|42501/i.test(m + ' ' + ((e && e.code) || ''))) return 'You do not have access to do this. Ask an admin if you need it.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Could not reach IndustryBridge. Check your connection and try again.';
    return m;
  }
  const q = async p => { const { data, error } = await p; if (error) throw new Error(nice(error)); return data; };
  const soft = async (p, fallback = []) => { try { return (await q(p)) ?? fallback; } catch (e) { console.warn(e.message); return fallback; } };

  const day = iso => { if (!iso) return '–'; const x = new Date(String(iso).length === 10 ? iso + 'T00:00:00' : iso); return isNaN(x) ? '–' : `${x.getDate()} ${MON_S[x.getMonth()]} ${x.getFullYear()}`; };
  const when = iso => { if (!iso) return '–'; const x = new Date(iso); return isNaN(x) ? '–' : `${day(iso)}, ${x.toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}`; };
  const rm = n => n == null || n === '' ? '–' : 'RM ' + Number(n).toLocaleString('en-MY');
  const empty = t => `<div class="empty">${t}</div>`;
  const badge = (t, k) => `<span class="badge ${k || ''}">${esc(String(t).replace(/_/g, ' '))}</span>`;
  const stat = (n, label) => `<div class="stat-c"><b>${n}</b><span>${label}</span></div>`;
  const busy = (b, on, label) => { if (!b) return; b.disabled = on; if (label) b.textContent = label; };
  const say = (id, text, kind) => { const m = $(id); if (!m) return; m.textContent = text || ''; m.className = 'st-msg' + (kind ? ' ' + kind : ''); };

  // the public part of other people's accounts, by id
  const cards = {};
  async function people(ids) {
    const need = [...new Set(ids.filter(Boolean))].filter(id => !cards[id]);
    if (need.length) try { (await IB.api.cards(need)).forEach(c => { cards[c.id] = c; }); } catch (e) { console.warn(e.message); }
    return id => (cards[id] && cards[id].full_name) || (ME && ME.id === id ? myName() : 'Someone');
  }

  // ---------- pages ----------
  const draw = {};
  const head = (crumb, soft1, title, sub) => `<header class="phead"><div class="phead-main"><span class="eyebrow"><span>${crumb}</span></span>
    <h1 class="page-title"><span class="soft">${soft1}</span> ${title}</h1><p class="page-sub">${sub}</p></div></header>`;
  /** A new page: { id, roles, html, label (menu, optional), before (menu item it stands in front of, optional), draw }. */
  function page({ id, roles, html, label, menuRoles, before, draw: fn }) {
    const s = document.createElement('section'); s.className = 'view'; s.id = 'view-' + id; s.hidden = true;
    s.innerHTML = `<div class="wrap">${html}</div>`;
    $('#view-bridge-admin').after(s);
    VIEWS.push(id); VIEW_ROLES[id] = roles; draw[id] = fn;
    if (!label) return;
    const a = document.createElement('a'), at = before && $(`.mainnav a[data-nav="${before}"]`);
    a.href = '#' + id; a.dataset.nav = id; a.dataset.role = menuRoles || roles.join(' '); a.hidden = true; a.textContent = label;
    at ? at.before(a) : $('.mainnav').appendChild(a);
  }
  const route0 = route;
  route = function (v) {
    route0(v);
    const cur = document.body.dataset.view;
    Object.entries(leave).forEach(([id, fn]) => { if (id !== cur && fn) { leave[id] = null; fn(); } });
    if (ME && draw[cur]) draw[cur]();
  };
  const leave = {};   // page id -> what to stop when it closes

  /** Draw the current page again, and the menu for the active role. Called once, after every file has added its pages. */
  const start = () => { if (role) { setRole(role); route(); } };

  window.IB.desk = { db, notYet, nice, q, soft, day, when, rm, empty, badge, stat, busy, say, people, head, page, draw, leave, start, meId: () => ME && ME.id, has: r => MY_ROLES.includes(r) };
})();
