// A problem nobody fits, from the Jira label to the decision, played in a browser from both sides and on a phone.
//   node trial/test/open.e2e.mjs [http://127.0.0.1:8099/]     every answer comes from the recording: no request may leave the page
//   ONLY=desk,phone                                           just one of the two (they do not depend on each other)
// Serve the repo root first: python3 -m http.server 8099
import { createRequire } from 'node:module';
import { ENTRIES, HARD, SAMPLE_ENTRY } from '../hackathon.js';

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
  await ctx.route(/\.supabase\.co\//, r => { if (r.request().method() !== 'OPTIONS') out.push(r.request().url()); return r.abort(); });
  let n = 0;
  const shot = async () => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${name}${++n}.png`, fullPage: true }); } };
  const bar = re => page.waitForFunction(s => new RegExp(s, 'i').test(document.querySelector('.tr-next').innerText), re.source, { timeout: 25000 }).then(() => true, () => false);
  const said = () => page.locator('.tr-next').innerText();
  const fits = async what => ok(`${what} fits the screen`, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0);
  try {
    /* ---- the company: a label in Jira, nobody fits ---- */
    await page.goto(BASE + 'index.html?trial=company#jira'); await page.click(`[data-item="${HARD.key}"]`); await page.click('#jb-label');
    const comment = await page.waitForSelector('#jb-standin >> text=/Nobody (on IndustryBridge )?fits/', { timeout: 40000 }).then(() => true, () => false);
    ok('the comment in Jira says that nobody fits', comment); await shot();
    ok('the bar says so too', await bar(/nobody fits this problem well/), await said());
    const link = await page.locator('#jb-standin .jb-text a').first().getAttribute('href'), behind = await ctx.newPage();
    behind.on('pageerror', e => errors.push(String(e))); await behind.goto(link); await behind.waitForSelector('#jopen');
    ok('the page behind the comment offers the hackathon', await behind.locator('#jopen [data-site]').count() === 1); await behind.close();
    /* ---- the text is approved, the agents write the hackathon, one press publishes it ---- */
    await page.evaluate(() => { location.hash = 'challenges'; }); await page.locator('#og-ch .og-row', { hasText: 'CH001' }).click(); await page.waitForSelector('#og-ch .og-row.on:has-text("CH001")');   // looks at the other problem first
    await page.locator('.tr-next a').click(); await page.waitForSelector('#og-o-open', { timeout: 10000 }).catch(() => {});
    ok('the bar opens the problem it talks about', await page.locator('#og-o-open').count() === 1);
    const top = await page.evaluate(() => [...document.querySelectorAll('#og-ch-main section')].findIndex(s => s.id === 'og-open'));
    ok('Open it to students stands above the brief and the shortlist', top === 1, String(top)); await shot();
    await page.click('#og-o-open'); await page.waitForSelector('#og-o-pub');
    const text = await page.inputValue('#og-o-pub');
    ok('the text for students does not name the company', text.length >= 40 && !/Kenanga/i.test(text), text);
    await page.locator('#og-o-text button[type=submit]').click(); await page.waitForSelector('#og-o-form', { timeout: 60000 });
    ok('the plan has nothing left to fill in', !/\[[A-Za-z]/.test(await page.inputValue('#og-o-form textarea'))); await fits('the plan'); await shot();
    await page.fill('#og-o-prize', '5000'); await page.click('#og-o-go');
    await page.waitForSelector('#og-o-jury:has-text("2 entries")', { timeout: 30000 });
    ok('two demo teams hand in', await page.locator(`#og-open >> text=${ENTRIES[0].title}`).count() > 0); await fits('the open hackathon');
    await page.click('#og-o-jury'); await page.waitForSelector('[data-ojury] >> nth=1', { timeout: 60000 }); ok('the AI jury reads both', true); await shot();
    ok('the name of an entry has room', await page.locator('.og-entry > div:first-child').first().evaluate(x => x.offsetWidth) > 180);
    /* ---- the student sees the same hackathon ---- */
    ok('the bar offers the student side', await bar(/switch to student/), await said());
    await page.click('.tr-next [data-do=student]'); await page.waitForSelector('#ev-hero'); await bar(/sign up/);
    ok('the student does not see the company name', !/Kenanga/i.test(await page.locator('#view-event').innerText())); await fits('the student page'); await shot();
    await page.locator('[data-register]:visible').first().click(); await page.fill('#reg-name', 'Team Kawan'); await page.click('[data-db-reg]');
    ok('signed up', await bar(/you are in/), await said());
    await page.click('.tr-next [data-do=fill]'); await page.waitForFunction(t => { const x = document.querySelector('#ws-sub-title'); return x && x.offsetParent && x.value === t; }, SAMPLE_ENTRY.title);
    await page.locator('#ws-sub-form [type=submit]').click(); ok('handed in', await bar(/handed in/), await said()); await shot();
    /* ---- back to the company: jury, decision, Jira ---- */
    await page.click('.tr-next [data-do=company]'); await page.waitForSelector('#og-o-jury'); await page.click('#og-o-jury');
    await page.waitForSelector('[data-ojury] >> nth=2', { timeout: 60000 });
    ok('the jury reads the student\'s own entry', await page.locator(`#og-open >> text=${SAMPLE_ENTRY.title}`).count() > 0); await shot();
    await page.evaluate(() => { location.hash = 'jira'; }); await page.waitForSelector('#jb-standin'); await page.click(`[data-item="${HARD.key}"]`);
    const story = await page.waitForSelector('#jb-standin >> text=IndustryBridge jury result').then(() => page.locator('#jb-standin').innerText(), () => ''), about = story.match(/IndustryBridge (student hackathon|jury result|expert shortlist)/g) || [];
    ok('the work item tells the whole story', about.length === 5, about.join()); await fits('the Jira page'); await shot();
    /* ---- and the student reads the scores ---- */
    await page.click('[data-t=switch], .tr-bar button:has-text("Switch")'); await page.click('dialog.tr-dlg [data-kind=student]'); await page.waitForSelector('.tr-next a');
    ok('the student can read the scores', await bar(/the jury has read your entry/), await said());
  } catch (e) { ok('the whole way', false, e.message.slice(0, 400)); await shot(); }
  ok('no page errors, nothing left the page', !errors.length && !out.length, [...errors, ...out].join('\n').slice(0, 600));
  await ctx.close();
}
await Promise.all([part('desk') && play('desk', { width: 1280, height: 800 }), part('phone') && play('phone', { width: 390, height: 844 })]);
await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed');
process.exit(fails.length ? 1 : 0);
