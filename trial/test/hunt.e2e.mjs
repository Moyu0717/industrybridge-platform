// A problem that needs a company from outside the list: from the Jira label to the crew's finds, in a browser and on a phone.
//   node trial/test/hunt.e2e.mjs [http://127.0.0.1:8099/]     every answer comes from the recording: no request may leave the page
//   ONLY=desk,phone     RECORDED=file.json (another recording)     SHOTS=folder
// Serve the repo root first: python3 -m http.server 8099
import { createRequire } from 'node:module';
import { HARD, HUNTED } from '../hackathon.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8099/', SHOTS = process.env.SHOTS || '', LIB = process.env.SUPABASE_JS || '';
const part = n => !process.env.ONLY || process.env.ONLY.split(',').includes(n);
const browser = await chromium.launch(), fails = [];

async function play(name, viewport) {
  const phone = viewport.width < 500, out = [], errors = [];
  const ok = (label, cond, more = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}: ${label}${cond ? '' : ' ' + more}`); if (!cond) fails.push(label); };
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone }), page = await ctx.newPage();
  ctx.setDefaultTimeout(20000);
  page.on('pageerror', e => errors.push(String(e)));
  if (LIB) await ctx.route(/supabase-js/, r => r.fulfill({ contentType: 'text/javascript', path: LIB }));
  if (process.env.RECORDED) await ctx.route(/trial\/recorded\.json/, r => r.fulfill({ contentType: 'application/json', path: process.env.RECORDED }));
  await ctx.route(/\.supabase\.co\//, r => { if (r.request().method() !== 'OPTIONS') out.push(r.request().url()); return r.abort(); });
  let n = 0;
  const shot = async (what = null) => { if (SHOTS) { await page.waitForTimeout(400); await (what ? page.locator(what) : page).screenshot({ path: `${SHOTS}/${name}${++n}.png`, ...(what ? {} : { fullPage: true }) }); } };
  const bar = re => page.waitForFunction(s => new RegExp(s, 'i').test(document.querySelector('.tr-next').innerText), re.source, { timeout: 25000 }).then(() => true, () => false);
  const said = () => page.locator('.tr-next').innerText(), card = () => page.locator('#hu-card');
  const fits = async what => ok(`${what} fits the screen`, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0);
  const done = () => page.waitForSelector('#hu-card >> text=/looked at in|Nobody found/', { timeout: 120000 }).then(() => true, () => false);
  try {
    /* ---- nobody on the list builds floors ---- */
    await page.goto(BASE + 'index.html?trial=company#jira'); await page.click(`[data-item="${HUNTED.key}"]`); await page.click('#jb-label');
    ok('the comment in Jira offers the web search, not a hackathon', await page.waitForSelector('#jb-standin >> text=/look for a company on the web/', { timeout: 40000 }).then(async () => !/student|hackathon/i.test((await page.locator('#jb-standin .jb-text').last().innerText())), () => false));
    ok('the bar offers it too', await bar(/let the agents look on the web/), await said());
    const behind = await ctx.newPage(); behind.on('pageerror', e => errors.push(String(e)));
    await behind.goto(await page.locator('#jb-standin .jb-text a').first().getAttribute('href')); await behind.waitForSelector('#jopen');
    ok('and so does the page behind the comment', await behind.locator('#jopen button:has-text("Let the agents look on the web")').count() === 1); await behind.close();
    /* ---- the crew at work ---- */
    await page.locator('.tr-next a').click(); await page.waitForSelector('#hu-go');
    ok('the search stands right under the problem', await page.evaluate(() => [...document.querySelectorAll('#og-ch-main section')].findIndex(s => s.id === 'hu-card')) === 1); await shot();
    await page.click('#hu-go'); await page.waitForSelector('#hu-card .hu-crew');
    ok('six agents, one of them at work', await card().locator('.og-step').count() === 6 && await card().locator('.og-step.now').count() === 1);
    ok('companies show up while the crew works', await page.waitForSelector('#hu-card .og-row', { timeout: 60000 }).then(() => true, () => false)); await shot('#hu-card'); await fits('the crew');
    ok('the crew comes to an end', await done(), await card().innerText());
    /* ---- what it found ---- */
    const text = await card().innerText(), finds = await card().locator('.hu-find').count();
    ok('real companies, marked as not joined, each with an objection', finds > 0 && (text.match(/not joined/gi) || []).length >= finds && (text.match(/Against it:/g) || []).length === finds, text.slice(0, 400));
    ok('it says that nobody was contacted', /never write to them/.test(text));
    ok('no email address and no phone number', !/[\w.]+@[\w-]+\.\w|\+60[\d -]{7,}/.test(await card().innerHTML()));
    await card().locator('.hu-find details summary').first().click(); await card().locator('.hu-more summary').last().click();
    const links = await card().locator('.hu-find a').evaluateAll(a => a.map(x => [x.protocol, x.rel, x.target]));
    ok('every fact has a quote and a safe link to its page', await card().locator('.hu-find q').count() >= finds && links.every(l => l[0] === 'https:' && /noopener/.test(l[1]) && l[2] === '_blank'), JSON.stringify(links.slice(0, 3)));
    ok('the exact search words are shown, without the company name', !/Kenanga/i.test(text) && await card().locator('.hu-more li').count() > 0); await fits('the result'); await shot('#hu-card');
    ok('no button writes to anybody', !await card().locator('button', { hasText: /invite|contact|email|send/i }).count());
    await card().locator('[data-hu-to=aside]').first().click(); await page.waitForSelector('#hu-card .hu-find.off'); ok('a find can be put aside', await card().locator('[data-hu-to=found]').count() === 1);
    ok('the bar says what was found', await bar(/the crew found \d+ real compan/), await said());
    await page.evaluate(() => { location.hash = 'jira'; }); await page.waitForSelector('#jb-standin'); await page.click(`[data-item="${HUNTED.key}"]`);
    ok('the result is a comment on the work item', await page.waitForSelector('#jb-standin >> text=IndustryBridge web search for a company').then(() => true, () => false)); await shot();
    /* ---- the problem that nobody fits anywhere: students stay the way out ---- */
    await page.click(`[data-item="${HARD.key}"]`); await page.click('#jb-label'); await bar(/open it to students/); await page.locator('.tr-next a').click(); await page.waitForSelector('#hu-go');
    ok('students first, the web second', await page.evaluate(() => [...document.querySelectorAll('#og-ch-main section')].slice(1, 3).map(s => s.id).join()) === 'og-open,hu-card');
    await page.click('#hu-go'); ok('the crew looks for that one too', await done()); await fits('the second result'); await shot('#hu-card');
  } catch (e) { ok('the whole way', false, e.message.slice(0, 400)); await shot(); }
  ok('no page errors, nothing left the page', !errors.length && !out.length, [...errors, ...out].join('\n').slice(0, 600));
  await ctx.close();
}
await Promise.all([part('desk') && play('desk', { width: 1280, height: 800 }), part('phone') && play('phone', { width: 390, height: 844 })]);
await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed');
process.exit(fails.length ? 1 : 0);
