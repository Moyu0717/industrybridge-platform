// One sign-in, then the registration form: what a person with a real account sees. The server is a stand-in here; the
// rules of register_account() are tested on Postgres in supabase/tests/register_sql.test.mjs.
//   node trial/test/register.e2e.mjs [http://127.0.0.1:8099/]
// Serve the repo root first: python3 -m http.server 8099
import { createRequire } from 'node:module';
import fs from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8099/', LIB = process.env.SUPABASE_JS || '', SHOTS = process.env.SHOTS || '';
const url = (fs.readFileSync(new URL('../../supabase-config.js', import.meta.url), 'utf8').match(/https:\/\/([a-z0-9]+)\.supabase\.co/) || [])[1];
const fails = [], ok = (label, cond, more = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ' ' + more}`); if (!cond) fails.push(label); };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), exp = Math.floor(Date.now() / 1000) + 3600;
const session = { access_token: [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: 'u1', exp, role: 'authenticated' }), 'x'].join('.'), refresh_token: 'none', token_type: 'bearer', expires_in: 3600, expires_at: exp,
  user: { id: 'u1', aud: 'authenticated', email: 'new@example.test', app_metadata: {}, user_metadata: {} } };

const browser = await chromium.launch();
/** A signed-in visitor. me: the profile row; roles: what the server says they hold. */
async function person({ me = {}, roles = ['student'], phone = false, signedIn = true } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage(), db = { me: { id: 'u1', email: 'new@example.test', full_name: 'Aina Sofea', registered_at: null, ...me }, roles: [...roles], sent: null, refuse: null, wrote: [] }, errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  if (LIB) await ctx.route(/supabase-js/, r => r.fulfill({ contentType: 'text/javascript', path: LIB }));
  await ctx.route(/\.supabase\.co\//, async r => {
    const rq = r.request(), what = new URL(rq.url()).pathname.replace(/^\/rest\/v1\//, ''), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (rq.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    await new Promise(f => setTimeout(f, 250));
    let status = 200, body = [];
    if (what === 'profiles') body = [db.me];
    else if (what === 'user_roles') body = db.roles.map(role => ({ role }));
    else if (what === 'experts') body = [{ id: 'e1', name: 'Dr Test Person', title: 'Senior Lecturer', university: 'UTeM', claimed_by: null }];
    else if (what === 'rpc/my_invitations') body = [];
    else if (what === 'rpc/register_account') {
      db.sent = rq.postDataJSON();
      if (db.refuse) { status = 400; body = { code: 'P0001', message: db.refuse }; } else { db.me.registered_at = '2026-12-24T00:00:00Z'; db.me.full_name = db.sent.p_name; db.roles = [db.sent.p_role]; body = { ok: true, role: db.sent.p_role, profile_requested: !!db.sent.p_expert }; }
    } else if (rq.method() !== 'GET' && rq.method() !== 'HEAD') db.wrote.push(rq.method() + ' ' + what);
    if (/vnd\.pgrst\.object/.test(rq.headers().accept || '')) body = Array.isArray(body) ? body[0] ?? null : body;
    r.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
  });
  if (signedIn) await ctx.addInitScript(([k, v]) => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem(k, v); } }, [`sb-${url}-auth-token`, JSON.stringify(session)]);
  // everything a person could have read before the form was sent
  await page.addInitScript(() => { const look = () => { const x = document.querySelector('.view:not([hidden])'); if (x && getComputedStyle(x).visibility === 'visible') (window.__views = window.__views || new Set()).add(x.id); requestAnimationFrame(look); }; look(); });
  const shot = async n => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }); };
  return { page, db, errors, shot, views: () => page.evaluate(() => [...window.__views || []]), view: () => page.evaluate(() => document.body.dataset.view),
    wide: () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), done: () => ctx.close() };
}

/* ---- signed out: one card, one way in ---- */
{
  const v = await person({ signedIn: false }); await v.page.goto(BASE + 'index.html'); await v.page.waitForSelector('#trial-slot button', { state: 'attached' }); await v.page.waitForTimeout(400);
  ok('the first page has one card', await v.page.locator('#lp-cards .role-card').count() === 1);
  ok('with Google, an email link and the trial', await v.page.locator('#signin-google').count() === 1 && await v.page.locator('#signin-email').count() === 1 && await v.page.locator('#trial-slot button').count() === 1);
  await v.page.evaluate(() => { location.hash = 'register'; }); await v.page.waitForTimeout(400);
  ok('nobody reaches the form without signing in', await v.view() === 'signin' && !v.errors.length, v.errors.join());
  if (SHOTS) { await v.page.evaluate(() => scrollTo(0, 9e3)); await v.page.waitForTimeout(900); await v.page.screenshot({ path: `${SHOTS}/signin.png` }); }
  await v.done();
}
/* ---- a new account: the form, and nothing else before it is sent ---- */
for (const phone of [false, true]) {
  const v = await person({ phone }), p = v.page, at = phone ? 'phone: ' : '';
  await p.goto(BASE + 'index.html#p-p001'); await p.waitForSelector('#rg-form');
  ok(at + 'a new account sees the form first', await v.view() === 'register' && (await v.views()).join() === 'view-register', (await v.views()).join());
  ok(at + 'there is no menu yet', !await p.locator('.mainnav').isVisible() && !await p.locator('#me-btn').isVisible());
  for (const h of ['discover', 'challenges', 'admin-roles', 'hall']) await p.evaluate(x => { location.hash = x; }, h).then(() => p.waitForTimeout(150));
  ok(at + 'no other page opens before that', (await v.views()).join() === 'view-register', (await v.views()).join());
  const kinds = await p.$$eval('#rg-form [name=rg-role]', l => l.map(x => x.value));
  ok(at + 'five roles, and admin is not one of them', kinds.join() === 'student,client,expert,partner,mentor', kinds.join());
  ok(at + 'a role comes first', await p.locator('#rg-go').isDisabled());
  await p.click('#rg-form label:has([value=client])'); await v.shot((phone ? 'phone-' : '') + 'register');
  ok(at + 'the form fits the screen', await v.wide() <= 0, String(await v.wide()));
  await p.click('#rg-go');
  ok(at + 'a missing company is asked for', /Add your company or university/.test(await p.innerText('#rg-msg')) && !v.db.sent);
  await p.fill('#rg-org', 'Lumi Foods'); v.db.refuse = 'This account is registered already. Ask for another role in the account menu.'; await p.click('#rg-go');
  await p.waitForSelector('#rg-msg.bad:has-text("registered already")'); v.db.refuse = null;
  ok(at + 'what the server refuses is said on the page', await v.view() === 'register' && await p.locator('#rg-go').isEnabled());
  await p.evaluate(() => localStorage.removeItem('ib-after')); await p.click('#rg-go'); await p.waitForFunction(() => document.body.dataset.view === 'challenges' && !document.documentElement.classList.contains('starting'), null, { timeout: 15000 });
  ok(at + 'then the site opens for the chosen role', await p.innerText('#role-pill') .then(t => /company/i.test(t)) && v.db.sent.p_role === 'client' && v.db.sent.p_organisation === 'Lumi Foods' && v.db.sent.p_name === 'Aina Sofea', JSON.stringify(v.db.sent));
  await p.reload(); await p.waitForFunction(() => document.body.dataset.view && !document.documentElement.classList.contains('starting'), null, { timeout: 15000 });
  ok(at + 'and the form does not come back', await v.view() === 'challenges' && !(await v.views()).includes('view-register'));
  ok(at + 'no page error, and nothing was written past the form', !v.errors.length && !v.db.wrote.length, [...v.errors, ...v.db.wrote].join('\n'));
  await v.done();
}
/* ---- an expert may name a profile; it goes to the server as a request ---- */
{
  const v = await person(), p = v.page; await p.goto(BASE + 'index.html'); await p.waitForSelector('#rg-form'); await p.click('#rg-form label:has([value=expert])');
  await p.fill('#rq-find', 'Dr Test'); await p.click('[data-find=e1]');
  ok('an expert can point at their public profile', /An admin checks/.test(await p.innerText('#rg-msg')) && await p.inputValue('#rg-org') === 'UTeM'); await v.shot('register-expert');
  await p.click('#rg-go'); await p.waitForFunction(() => document.body.dataset.view === 'bridge-inbox', null, { timeout: 15000 });
  ok('it is sent along with the role', v.db.sent.p_role === 'expert' && v.db.sent.p_expert === 'e1' && !v.errors.length, JSON.stringify(v.db.sent) + v.errors.join());
  await v.done();
}
/* ---- people who are registered go straight in ---- */
for (const [label, o, want] of [['an account from before', { me: { registered_at: '2026-12-12T00:00:00Z' } }, 'discover'], ['a company', { me: { registered_at: '2026-12-12T00:00:00Z' }, roles: ['client'] }, 'challenges'],
  ['somebody an admin gave a role', { roles: ['student', 'mentor'] }, 'discover']]) {
  const v = await person(o); await v.page.goto(BASE + 'index.html'); await v.page.waitForFunction(() => document.body.dataset.view && !document.documentElement.classList.contains('starting'), null, { timeout: 15000 });
  ok(`${label} goes straight in`, await v.view() === want && (await v.views()).join() === 'view-' + want && !v.errors.length, [await v.view(), ...await v.views(), ...v.errors].join());
  await v.done();
}
/* ---- a database without the form: nobody is stopped ---- */
{
  const v = await person(); delete v.db.me.registered_at; await v.page.goto(BASE + 'index.html'); await v.page.waitForFunction(() => document.body.dataset.view && !document.documentElement.classList.contains('starting'), null, { timeout: 15000 });
  ok('without the database part the site works as before', await v.view() === 'discover'); await v.done();
}
await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed'); process.exit(fails.length ? 1 : 0);
