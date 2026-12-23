// The one-click trial as a visitor uses it, in a browser.
//   node trial/test/trial.e2e.mjs [http://127.0.0.1:8099/]        the models are stand-ins, no other request may leave the page
//   node trial/test/trial.e2e.mjs http://127.0.0.1:8099/ live     one new problem, answered by the real public model router
//   ONLY=company,organiser,student,phone                          just these parts (they do not depend on each other)
// Serve the repo root first: python3 -m http.server 8099
import { createRequire } from 'node:module';
import { mockNet } from './mock-net.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8099/', LIVE = process.argv[3] === 'live', SHOTS = process.env.SHOTS || '';
const LIB = process.env.SUPABASE_JS || '';   // a local copy of supabase-js, for a machine that cannot reach the CDN
const part = n => !process.env.ONLY || process.env.ONLY.split(',').includes(n);
const fails = [];
const ok = (label, cond, more = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ' ' + more}`); if (!cond) fails.push(label); };

const browser = await chromium.launch();
async function visitor(viewport = { width: 1280, height: 800 }) {
  const phone = viewport.width < 500;   // a real phone: the viewport tag counts, taps instead of clicks
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone }), page = await ctx.newPage(), seen = { model: 0, other: [], errors: [] }, net = mockNet();
  page.on('pageerror', e => seen.errors.push(String(e)));
  if (LIB) await ctx.route(/supabase-js/, r => r.fulfill({ contentType: 'text/javascript', path: LIB }));
  await ctx.route(/\.supabase\.co\//, async r => {
    const q = r.request(), url = q.url();
    const model = /\/functions\/v1\/(agent-llm\/chat\/completions|ib-match)$/.test(url);
    if (q.method() !== 'OPTIONS') model ? seen.model++ : seen.other.push(q.method() + ' ' + url);
    if (LIVE && model) return r.continue();
    if (!model) return r.abort();
    const a = await net.fetch(url, { body: q.postData() || '{}' });
    r.fulfill({ status: a.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'x-ib-model': 'stand-in', 'access-control-expose-headers': 'x-ib-model' }, body: await a.text() });
  });
  const shot = async n => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
  const go = async (hash, sel) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForSelector(sel, { timeout: 15000 }); };
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const pick = async (n, sel) => {   // the button on the first page, then the card
    await page.goto(BASE + 'index.html'); await page.click('#trial-slot button'); await page.click(`dialog.tr-dlg .tr-pick button:nth-child(${n})`);
    await page.waitForSelector('.tr-bar'); await page.waitForSelector(sel, { timeout: 20000 });
  };
  /** Opens every page in the menu: none may say that a button is missing, and none may have a button that only pretends. */
  const menu = async () => {
    const bad = [];
    for (const h of await page.$$eval('.mainnav a[data-nav]', l => l.filter(a => a.offsetParent).map(a => a.dataset.nav))) {
      await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(700);
      const x = await page.evaluate(() => ({ view: document.body.dataset.view, text: document.querySelector('.view:not([hidden])').innerText, fake: [...document.querySelectorAll('[data-toast]')].filter(b => b.offsetParent).map(b => b.dataset.toast) }));
      if (x.view !== h) bad.push(`${h} opens ${x.view}`);
      if (/not part of the trial|undefined|\[object/.test(x.text)) bad.push(`${h}: ${x.text.match(/.{0,60}(not part of the trial|undefined|\[object).{0,30}/)[0]}`);
      if (x.fake.length) bad.push(`${h}: ${x.fake.join()}`);
    }
    return bad.join('\n');
  };
  return { ctx, page, seen, shot, go, wide, pick, menu, done: () => ctx.close() };
}
const post = async page => {
  await page.click('#og-ch-new');
  await page.fill('#og-p-title', 'Count returned lunch trays without a person at the counter');
  await page.fill('#og-p-text', 'Our canteen serves 900 lunches a day. Staff count returned trays by hand and miss about one in ten, so we order too much food. We want a camera at the return counter that counts trays and what is left on them.');
  await page.click('#og-p-go');
};

if (LIVE) {
  const v = await visitor();
  await v.pick(1, '[data-step=compare]');
  await post(v.page);
  await v.page.waitForSelector('text=by the Scoper', { timeout: 150000 }).catch(() => {});
  await v.page.click('[data-t=log]');
  const log = await v.page.textContent('dialog.tr-dlg');
  ok('a new problem gets a live brief', /live answer from/.test(log), log.slice(0, 600));
  console.log((log.match(/Scoper[^.]*live answer from [^ ]+ in [\d.]+ s/) || [''])[0]);
  ok('nothing else left the page', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
} else {
  let v, page;
  if (part('company')) {
  /* ---- company ---- */
  v = await visitor(); page = v.page;
  await v.pick(1, '[data-step=compare]');
  ok('company: three bids wait to be compared', await page.waitForSelector('#og-ch-main >> text=/^3 in$/i', { timeout: 10000 }).then(() => true, () => false));
  await page.click('[data-step=compare]');
  await page.waitForSelector("text=The Proposal Analyst's comparison", { timeout: 30000 });
  const said = await page.textContent('#og-ch-main');
  ok('company: the comparison names the bidders', /Lensa Automation/.test(said) && !/\bB[123]\b/.test(said), said.slice(-900));
  await page.click('#bell'); await page.waitForSelector('#bell-read');
  ok('company: the bell lists the three bids', (await page.textContent('#modal-body')).match(/A bid is in/g)?.length === 3);
  await page.click('#bell-read');
  ok('company: the sample story needs no model call', v.seen.model === 0, String(v.seen.model));
  await v.shot('company');
  // an invited expert asks, the company answers, the expert sees it without a refresh
  const expert = await page.evaluate(async () => { const t = (await IB.trial.ready).tables(); return t.candidates.find(k => (t.experts.find(e => e.id === k.expert_id) || {}).code === 'DX01').id; });
  const asks = await v.ctx.newPage(); asks.on('pageerror', e => v.seen.errors.push(String(e)));
  await asks.goto(`${BASE}challenge.html?inv=${expert}&k=trial`); await asks.waitForSelector('#qtext');
  await asks.fill('#qtext', 'Can we visit the line first?'); await asks.click('#qsend'); await asks.waitForSelector('#qmsg:has-text("Sent")');
  await v.go('jira', '#jb-standin'); await v.go('challenges', '#og-ch-main >> text=Questions from solvers');
  ok('company: a question from an expert is on the page of the problem', /demo expert\) asks: Can we visit the line first\?/.test(await page.textContent('#og-ch-main')));
  await page.goto(await page.locator('#og-ch-main a:has-text("Answer in the Bid Room")').evaluate(a => a.href)); await page.waitForSelector('[data-ans]');
  await page.click('[data-answer]'); await page.fill('[data-ans]', 'Yes, any weekday morning.'); await page.click('[data-answer]');
  await page.waitForSelector('#cqa >> text=all answered');
  ok('company: the expert sees the answer without a refresh', await asks.bringToFront().then(() => asks.waitForSelector('#qa >> text=Yes, any weekday morning.', { timeout: 15000 })).then(() => true, () => false));
  await asks.close();
  await page.goto(BASE + 'challenge.html?ch=CH001');
  await page.locator('[data-accept]').first().click(); await page.locator('[data-accept]').first().click();   // asks for a second tap
  await page.waitForSelector('.tr-bar >> text=The milestones are in', { timeout: 30000 });
  await page.goto(BASE + 'live.html?ch=CH001'); await page.waitForSelector('text=/^Week \\d+/', { timeout: 20000 }).catch(() => {});
  ok('company: the live view shows the selected solver', /Week \d+/i.test(await page.textContent('body')), (await page.innerText('body')).slice(0, 700));
  await page.goto(BASE + 'index.html#jira'); await page.waitForSelector('#jb-standin');
  ok('jira bridge: the page says that Jira is a stand-in', /No Jira site is connected/.test(await page.textContent('#jb-standin')));
  await page.click('[data-item="FAC-15"]'); await page.click('#jb-label');
  await page.waitForSelector('#jb-standin >> text=IndustryBridge expert shortlist', { timeout: 40000 });
  const tab = await v.ctx.newPage(); tab.on('pageerror', e => v.seen.errors.push(String(e)));
  await tab.goto(await page.locator('#jb-standin .jb-text a').first().getAttribute('href'));
  await tab.waitForSelector('#jpick', { timeout: 15000 });
  await tab.locator('[data-jk]:not([disabled])').first().check(); await tab.click('#jinvite');
  ok('jira bridge: whom to invite is ticked on the page behind the comment', await tab.waitForSelector('.pill:has-text("Invited")', { timeout: 40000 }).then(() => true, () => false));
  await tab.close();
  ok('jira bridge: the invitation is a new comment', await page.waitForSelector('#jb-standin >> text=/IndustryBridge invitations/', { timeout: 15000 }).then(() => true, () => false));
  await v.shot('jira');
  await page.goto(BASE + 'index.html#challenges'); await page.waitForSelector('#og-ch-new');
  await post(page);
  await page.waitForSelector('text=by the Scoper', { timeout: 40000 });
  ok('company: a new problem is answered by the model router', v.seen.model > 0);
  let bad = await v.menu(); ok('company: every page in the menu works', !bad, bad);
  ok('company: nothing else left the page', !v.seen.other.length, v.seen.other.join('\n'));
  ok('company: no page error', !v.seen.errors.length, v.seen.errors.join('\n'));
  await page.click('[data-t=leave]'); await page.waitForSelector('#trial-slot button');
  const kept = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ib-trial')));
  ok('leaving clears the trial', !kept.length && !await page.locator('.tr-bar').count(), kept.join());
  await v.done();

  }

  if (part('organiser')) {
  /* ---- organiser ---- */
  v = await visitor(); page = v.page;
  await v.pick(3, '[data-plan]');
  await page.locator('[data-plan]').first().click(); await page.click('#og-plan-create', { timeout: 15000 });
  await page.waitForSelector('text=A draft program was created', { timeout: 15000 });
  ok('organiser: the saved plan becomes a draft program', true);
  const title = 'Campus Canteen Zero Waste Hack';
  await v.go('studio-design', `#details >> text=${title}`);
  await page.click('#publish-btn');
  ok('organiser: a program without dates is not published', /dates first/.test(await page.textContent('#toast')) && await page.locator('#modal').isHidden());
  const inDays = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  await page.fill('#d-deadline_registration', inDays(40)); await page.fill('#d-deadline_submission', inDays(70)); await page.fill('#d-prize_pool_rm', '5000'); await page.fill('#d-venue', 'UTeM, Melaka');
  await page.click('#publish-btn'); await page.click('#og-publish');
  await page.waitForSelector(`#ev-hero >> text=${title}`, { timeout: 15000 });
  ok('organiser: publishing opens the public page of the program', /UTeM, Melaka/.test(await page.textContent('#ev-hero')));
  await v.go('studio-manage', `#mg-db h1:has-text("${title}")`);
  ok('organiser: Manage programs shows it as open', /open/i.test(await page.textContent('#mg-db .title-tags')));
  await v.go('jury', '#og-ask');
  await page.locator('[data-sub]', { hasNotText: /AI \d/ }).first().click();
  await page.waitForSelector('#og-ask:has-text("Ask the AI jury"):not(:has-text("again"))');
  await page.click('#og-ask');
  ok('organiser: five judges and a chair read an entry', await page.waitForSelector('h3:has-text("Consensus")', { timeout: 90000 }).then(async () => await page.locator('.og-tbl tr:has(td)').count() >= 5, () => false));
  ok('organiser: the sample story needs no model call', v.seen.model === 0, String(v.seen.model));
  const bad = await v.menu(); ok('organiser: every page in the menu works', !bad, bad);
  await v.go('jira', '#jb-company'); await page.click('#jb-company');
  ok('organiser: the Jira bridge leads to the company side', await page.waitForSelector('#jb-standin', { timeout: 20000 }).then(() => true, () => false));
  ok('organiser: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.shot('organiser'); await v.done();

  }

  if (part('student')) {
  /* ---- student ---- */
  v = await visitor(); page = v.page;
  await v.pick(2, 'text=Find your next event');
  for (const [hash, text] of [['programs', 'Melaka Smart Factory AI Sprint'], ['leaderboard', 'Aina Sofea'], ['planner', 'Next submission']]) await v.go(hash, `text=${text} >> visible=true`);
  await v.go('hall', 'text=Lobby >> visible=true');
  ok('student: programs, leaderboard, planner and Meetup Hall open', true);
  await page.click('.hud-br [data-room-board]'); await page.click('[data-room-open] >> nth=0');   // the buttons must not sit under the trial bar
  ok('student: a room in the hall belongs to a program that is open', await page.waitForSelector('#room-view >> text=/Sprint|Datathon|Hack|Challenge/', { timeout: 8000 }).then(() => true, () => false));
  await v.go('planner', '#st-pdue:has-text("in ")');
  ok('student: a dialog closes with its page', await page.locator('#modal').isHidden());
  const bad = await v.menu(); ok('student: every page in the menu works', !bad, bad);
  await page.click('#linkedin-btn');
  ok('student: sharing opens LinkedIn with the address of this site', await page.getAttribute('#confirm-li', 'href') === 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(BASE));
  await page.click('#modal [data-close] >> visible=true');
  ok('student: no public problem yet, so no Industry projects in the menu', await page.locator('a[data-nav=bridge-opps]').isHidden());
  await v.go('bridge-opps', '#st-open >> text=No company has opened a problem');
  ok('student: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  // a company posts a problem as public: students see its brief
  v = await visitor(); page = v.page;
  await v.ctx.route('**/trial/data.json', async route => {
    const d = await (await route.fetch()).json(), id = '00000000-0000-4000-8000-0000000000aa';
    Object.assign(d.people.student.tables, { challenges: [{ id, code: 'CH900', title: 'Count returned trays', problem_text: 'By hand today.', confidentiality: 'public', status: 'briefed', location_state: 'Melaka', program_id: d.common.programs.find(p => p.code === 'P001').id, created_at: '2026-12-20T00:00:00Z' }],
      challenge_briefs: [{ challenge_id: id, brief_summary: 'A camera counts the trays <b>and</b> what is left.', success_kpi: '98% counted', skills: ['Python'] }] });
    await route.fulfill({ json: d });
  });
  await v.pick(2, 'a[data-nav=bridge-opps] >> visible=true'); await v.go('bridge-opps', '#st-open >> text=CH900');
  ok('student: a public problem shows its brief and leads to its hackathon', /<b>and<\/b> what is left[\s\S]*98% counted[\s\S]*Python/.test(await page.textContent('#st-open')) && await page.locator('#st-open a[href="#p-p001"]').count() === 1 && !v.seen.errors.length, await page.textContent('#st-open'));
  await v.done();

  }

  if (part('phone')) {
  /* ---- phone ---- */
  v = await visitor({ width: 390, height: 844 }); page = v.page;
  await v.pick(1, '[data-step=compare]');
  ok('phone: the page is laid out for the phone', await page.evaluate(() => innerWidth) === 390);
  const widths = [await v.wide()];
  await v.go('jira', '#jb-standin'); widths.push(await v.wide()); await page.click('#jb-setup'); await page.waitForSelector('.jb-rule'); widths.push(await v.wide());
  await page.goto(BASE + 'challenge.html?ch=CH001'); await page.waitForSelector('[data-counter]'); widths.push(await v.wide());
  ok('phone: no page is wider than the screen', widths.every(w => w <= 0), widths.join());
  await v.shot('phone'); await v.done();
  }
}
await browser.close();
console.log(fails.length ? `${fails.length} FAILED` : 'all passed');
process.exit(fails.length ? 1 : 0);
