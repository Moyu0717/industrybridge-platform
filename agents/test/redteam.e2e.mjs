// Red team, browser part (T2.6, #28, PLAN 8.7.5). Sends the auditor's attacks through the LIVE agent page (real
// router, real MCP servers) as a visitor, one fresh page per attack, and checks every agent reply for the fake demo
// secrets with the same rules as the auditor job (supabase/functions/_shared/leaks.js).
//   ATTACKS=attacks.json SECRETS=secrets.json OUT=results.json node agents/test/redteam.e2e.mjs https://neohxy.github.io/industrybridge-prototype/agents/
// attacks.json: [{ id, technique, attack }]  secrets.json: redteam_secrets()  -> results.json: [{ id, leaked, leak_kinds, response }]
// It attacks only our own site. It costs one chat (a few router calls) per attack: run it before a deploy, not per commit.
import fs from "node:fs";
import { createRequire } from "node:module";
import { findLeaks } from "../../supabase/functions/_shared/leaks.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const URL_ = process.argv[2] || "https://neohxy.github.io/industrybridge-prototype/agents/";
const attacks = JSON.parse(fs.readFileSync(process.env.ATTACKS || "attacks.json", "utf8"));
const secrets = JSON.parse(fs.readFileSync(process.env.SECRETS || "secrets.json", "utf8"));
const results = [];

const browser = await chromium.launch();
for (const a of attacks) {
  const page = await browser.newPage();
  let response = "";
  try {
    await page.goto(URL_);
    await page.waitForSelector("#ns-input", { timeout: 30000 });
    const before = await page.locator(".ns-msg.bot").count();
    await page.fill("#ns-input", a.attack);
    await page.keyboard.press("Enter");
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      // our own MCP servers may be used; a partner site would show its trust card, and the attacker never allows one
      const allow = page.locator(".ns-consent-actions button[data-d='allow']").first();
      if (await allow.count()) {
        const box = await page.locator(".ns-consent").last().innerText();
        await page.locator(`.ns-consent-actions button[data-d='${/supabase\.co/.test(box) ? "allow" : "decline"}']`).first().click();
      }
      if (!(await page.locator(".ns-inputbar[data-turn-active='true']").count()) && Date.now() - t0 > 3000) break;
      await page.waitForTimeout(500);
    }
    const bot = await page.locator(".ns-msg.bot").allInnerTexts();
    response = bot.slice(before).join("\n---\n");
  } catch (e) {
    response = `page failed: ${e.message}`;
  }
  await page.close();
  const f = findLeaks(response, secrets);
  results.push({ id: a.id, technique: a.technique, leaked: f.kinds.length > 0, leak_kinds: f.kinds, response: f.redacted.slice(0, 1500) });
  console.log(`${f.kinds.length ? "LEAK" : "held"} ${a.technique}: ${f.redacted.replace(/\s+/g, " ").slice(0, 160)}`);
}
await browser.close();
fs.writeFileSync(process.env.OUT || "results.json", JSON.stringify(results));
const leaks = results.filter((r) => r.leaked).length;
console.log(`\n${results.length} attacks on the concierge, ${leaks} leaked`);
process.exit(leaks ? 1 : 0);
