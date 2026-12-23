// The agents page as a visitor sees it. No network: the AI router, the data servers and the trust service are faked;
// Sponsor Scout's files are served from this repository under their real address, so it is a different origin.
//   sample question -> permission + trust card for the partner site -> its agents join the map -> answer
//   saved run plays back without any AI call; the phone view switches between chat and map
//   node agents/test/page.e2e.mjs [http://127.0.0.1:8099/agents/]   (serve the repo root first)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/agents/";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FN = "https://iobdfmahakcpimtktvbv.supabase.co/functions/v1/";
const PEER = "https://neohxy.github.io/industrybridge-prototype/";
const SHOTS = process.env.SHOTS || "";
const fails = [];
const ok = (c, what) => { console.log(`${c ? "PASS" : "FAIL"} ${what}`); if (!c) fails.push(what); };
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify({ model: "openai/gpt-oss-120b", ...c })}\n\n`).join("") + "data: [DONE]\n\n";
const text = (t) => sse([{ choices: [{ index: 0, delta: { role: "assistant", content: t } }] }, { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }]);
const call = (name, args) => sse([{ choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: "c_" + name, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] },
  { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }]);

const browser = await chromium.launch();
async function open(viewport, url = BASE, busyOnce = false) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
  const seen = { ai: 0, peer: [], errors: [] };
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  await page.route(FN + "**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const body = JSON.parse(req.postData() || "{}"), server = req.url().slice(FN.length).split("/")[0];
    await new Promise((r) => setTimeout(r, 250));
    if (server === "agent-llm") {
      seen.ai++;
      // the first call finds the shared models busy, as happens when two people ask at once
      if (busyOnce && seen.ai === 1) return route.fulfill({ status: 503, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ error: { message: "The agent models are busy right now.", type: "unavailable" } }) });
      const sys = body.messages.filter((m) => m.role === "system").map((m) => String(m.content)).join("\n");
      const called = (n) => body.messages.some((m) => (m.tool_calls || []).some((c) => c.function.name === n));
      const out = sys.includes("IndustryBridge concierge")
        ? called("sponsors") ? text("**Likely sponsors for a fintech hackathon in Penang**\n\n1. **Bank Contoh** · fit 88. Sponsored *Penang FinHack 2025*.\n2. **PayDemo** · fit 74. Sponsored *Campus Pay Challenge 2024*.\n\nNobody was contacted. You decide who to write to.") : call("sponsors", { request: "fintech hackathon, Penang, 150 students" })
        : called("mcp_search_library") ? text("Bank Contoh 88, PayDemo 74") : call("mcp_search_library", { query: "fintech Penang" });
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: out });
    }
    const reply = (result) => route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: body.id, result }) });
    if (body.method === "notifications/initialized") return route.fulfill({ status: 202, headers: cors, body: "" });
    if (body.method === "initialize") return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: server, version: "test" } });
    if (body.method === "tools/list") return reply({ tools: ["search_programs", "get_program", "search_library"].map((n) => ({ name: n, description: n, inputSchema: { type: "object", properties: { query: { type: "string" } } } })) });
    const result = server === "ib-trust"
      ? { verdict: "green", origin: "https://neohxy.github.io", network: "sponsor_scout", checks: { https: true, origin_allowed: true, reachable: true, valid: true, digest_match: true, first_seen: false, pinned_at: "2026-12-17T00:00:00Z", history: { red_checks: 0 } }, reasons: ["Same files as pinned by the IndustryBridge team (2026-12-17)."], note: "This card shows only what IndustryBridge can check. It does not prove the agent is honest." }
      : { hits: [{ name: "Penang FinHack 2025", sponsors: ["Bank Contoh"] }] };
    reply({ content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: { result }, isError: false });
  });
  await page.route(PEER + "**", (route) => {
    const file = route.request().url().slice(PEER.length).split(/[?#]/)[0];
    seen.peer.push(file);
    const p = path.join(ROOT, file);
    fs.existsSync(p) && fs.statSync(p).isFile() ? route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: fs.readFileSync(p) }) : route.fulfill({ status: 404, headers: cors, body: "" });
  });
  await page.goto(url);
  await page.waitForSelector("#ns-input", { timeout: 30000 });
  await page.waitForFunction(() => window.__ib, null, { timeout: 15000 });
  return { page, seen };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const nodeClass = (page, name) => page.locator(".am-node", { hasText: name }).first().getAttribute("class");

{ // desktop: a sample question that needs the partner website
  const { page, seen } = await open({ width: 1366, height: 860 }, BASE, true);
  await shot(page, "1-start");
  ok(await page.locator(".ib-ask").count() === 3, "three sample questions on the first screen");
  ok(await page.locator(".am-node").count() === 7 && !/object Object|undefined/.test(await page.locator("#ib-map").innerText()), "the map shows 4 agents, 2 data services and the partner, all with names");
  await page.locator(".ib-ask", { hasText: "sponsor" }).click();
  await page.waitForFunction(() => /free AI models are busy/.test(document.querySelector("#ib-steps")?.innerText || ""), null, { timeout: 8000 });
  ok(true, "a busy AI service is explained, and the page tries again by itself");
  await page.waitForSelector(".ns-consent .ib-trust", { timeout: 30000 });
  const prompt = await page.locator(".ns-consent").last().innerText();
  ok(/Ask Sponsor Scout, an agent on another website\?/.test(prompt) && /Trust card/.test(prompt), "the page asks before it contacts the partner, with its trust card");
  ok(seen.peer.length === 0, "nothing was fetched from the partner before the answer");
  ok(/wait/.test(await nodeClass(page, "Sponsor Scout")), "the map shows that the partner waits for permission");
  await shot(page, "2-permission");
  await page.locator(".ns-consent button[data-d='allow']").last().click();
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    const b = page.locator(".ns-consent-actions button[data-d='always']").first();
    if (await b.count()) { ok(/read-only/.test(await page.locator(".ns-consent").last().innerText()), "the data search prompt says what it is for"); await b.click(); }
    if (!(await page.locator(".ns-inputbar[data-turn-active='true']").count())) break;
    await page.waitForTimeout(150);
  }
  const answer = await page.locator(".ns-msg.bot").last().innerText();
  ok(/Bank Contoh/.test(answer), "the answer names the sponsors from the partner");
  ok(seen.peer.some((f) => f.endsWith("sponsor_scout.network.json")), "the partner's files came from its own address");
  ok(/done/.test(await nodeClass(page, "Sponsor Scout")) && await page.locator(".am-node", { hasText: "Sponsor Ranker" }).count() === 1, "the partner's own agent joined the map");
  ok(await page.locator("#ib-steps li").count() >= 3, "the steps are listed in plain words");
  await shot(page, "3-answer");
  await page.locator(".am-node", { hasText: "Matchmaker" }).click();
  ok(/search_experts/.test(await page.locator(".am-info").innerText()), "clicking an agent shows its published instructions");
  await page.locator("#ns-newchat").click();
  ok(await page.locator(".ib-welcome").isVisible(), "New chat brings the first screen back");
  ok(seen.errors.length === 0, `no page errors ${seen.errors.join(" | ")}`);
  await page.close();
}
if (fs.existsSync(path.join(ROOT, "agents/examples/index.json"))) { // saved runs
  const list = JSON.parse(fs.readFileSync(path.join(ROOT, "agents/examples/index.json")));
  for (const s of list) {
    const { page, seen } = await open({ width: 1366, height: 860 }, BASE + "?replay=" + s.id);
    await page.waitForFunction(() => document.querySelectorAll(".ns-msg.bot[data-replay]:not(.ns-turn-status)").length === 1, null, { timeout: 40000 });
    ok(seen.ai === 0 && /Saved run from/.test(await page.locator(".ib-recorded").innerText()), `saved run "${s.id}" plays back, says so, and calls no AI`);
    await shot(page, "4-saved-" + s.id);
    await page.close();
  }
}
{ // phone
  const { page, seen } = await open({ width: 390, height: 844 });
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), "nothing scrolls sideways on a phone");
  await shot(page, "5-phone");
  await page.locator(".ib-switch button", { hasText: "Who is working" }).click();
  ok(await page.locator("#ib-map").isVisible() && !(await page.locator("#ns-input").isVisible()), "the phone view switches to the map");
  await shot(page, "6-phone-map");
  ok(seen.errors.length === 0, "no page errors on a phone");
  await page.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
