// Browser test for the agent network page (T2.1, #23). No network: the default router (agent-llm) and the MCP servers
// are faked with Playwright routes, so it checks our wiring: manifest -> network -> concierge -> scoper/matchmaker ->
// MCP tools -> shortlist, consent before the third-party MCP origin, no visitor key, and the registered actions.
//   node agents/test/agents.e2e.mjs [http://127.0.0.1:8099/agents/]   (serve the repo root first)
//   LIVE=1 node agents/test/agents.e2e.mjs https://neohxy.github.io/industrybridge-prototype/agents/   (real router + MCP, no fakes)
import { createRequire } from "node:module";

// Playwright is installed globally in CI images and dev machines, not as a repo dependency.
const { chromium } = createRequire(import.meta.url)("playwright");

const URL_ = process.argv[2] || "http://127.0.0.1:8099/agents/";
const LIVE = process.env.LIVE === "1";
const ROUTER = "https://iobdfmahakcpimtktvbv.supabase.co/functions/v1/agent-llm";
const MCP = "https://iobdfmahakcpimtktvbv.supabase.co/functions/v1/";
const fails = [];
const ok = (cond, what) => { console.log(`${cond ? "PASS" : "FAIL"} ${what}`); if (!cond) fails.push(what); };

// ---- fake OpenAI-compatible router: decides by which agent is talking (system prompt) and what it already did ----
const routerCalls = [];
function sse(chunks) {
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
}
function text(t) {
  return sse([{ model: "fake-groq", choices: [{ index: 0, delta: { role: "assistant", content: t } }] },
    { model: "fake-groq", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }]);
}
function toolCall(name, args) {
  return sse([{ model: "fake-groq", choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: "call_" + name, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] },
    { model: "fake-groq", choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }]);
}
function fakeLlm(body) {
  const sys = body.messages.map((m) => (m.role === "system" ? String(m.content) : "")).join("\n");
  const done = body.messages.filter((m) => m.role === "tool").map((m) => m.name || "");
  const results = body.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
  const has = (n) => (body.tools || []).some((t) => t.function.name === n);
  const called = (n) => body.messages.some((m) => m.role === "assistant" && (m.tool_calls || []).some((c) => c.function.name === n));
  if (sys.includes("IndustryBridge concierge")) {
    if (!called("scoper")) return toolCall("scoper", { problem: "Our Melaka PCB line needs camera-based solder defect detection." });
    if (!called("matchmaker")) return toolCall("matchmaker", { brief: "machine vision, solder joint inspection, PCB defect detection", state: "Melaka" });
    return text("Brief and shortlist:\n" + results.join("\n").slice(0, 1500));
  }
  if (sys.includes("build a shortlist")) {
    if (has("mcp_search_experts") && !called("mcp_search_experts")) return toolCall("mcp_search_experts", { query: "machine vision solder joint inspection", confidential: true });
    if (has("mcp_search_partners") && !called("mcp_search_partners")) return toolCall("mcp_search_partners", { query: "machine vision factory automation", state: "Melaka" });
    return text("SHORTLIST\n" + results.join("\n"));
  }
  if (sys.includes("turn a company's problem")) return text("Title: PCB solder defect detection\nKeywords: machine vision, solder joint inspection, AOI");
  return text("ok " + done.join(","));
}

// ---- fake MCP server (Streamable HTTP, JSON replies) ----
const mcpCalls = [];
function fakeMcp(server, msg) {
  mcpCalls.push({ server, method: msg.method, name: msg.params?.name, args: msg.params?.arguments });
  if (msg.method === "initialize") return { jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: server, version: "test" } } };
  if (msg.method === "notifications/initialized") return null;
  if (msg.method === "tools/list") {
    const names = server === "ib-match" ? ["search_experts", "search_partners", "get_challenge", "list_proposals", "get_offers"] : ["search_programs", "get_program", "search_library", "get_profile"];
    return { jsonrpc: "2.0", id: msg.id, result: { tools: names.map((n) => ({ name: n, description: n, inputSchema: { type: "object", properties: { query: { type: "string" } } } })) } };
  }
  if (msg.method === "tools/call") {
    const out = msg.params.name === "search_experts"
      ? { hits: [{ code: "DX01", name: "Dr. Aisyah (demo)", organisation: "UTeM", similarity: 0.82, evidence: "Deep learning for solder joint inspection" }] }
      : { hits: [{ code: "CH001-P1", name: "Lensa Automation (fictional)", state: "Melaka", score: 82, evidence: "AOI retrofits for SMT lines" }] };
    return { jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: JSON.stringify(out) }] } };
  }
  return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "no method" } };
}

const browser = await chromium.launch();
const page = await browser.newPage();
const consoleErrors = [];
page.on("pageerror", (e) => consoleErrors.push(String(e)));
const routerAuth = [];
const otherHosts = new Set();
const pageHost = new URL(URL_).host;
page.on("request", (r) => { const h = new URL(r.url()).host; if (h !== pageHost && !h.endsWith(".supabase.co")) otherHosts.add(h); });

if (!LIVE) {
  await page.route(ROUTER + "/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
    const body = JSON.parse(req.postData() || "{}");
    routerCalls.push(body);
    routerAuth.push(req.headers()["authorization"] || "");
    route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" }, body: fakeLlm(body) });
  });
  for (const server of ["ib-match", "ib-data"]) {
    await page.route(MCP + server, async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
      const reply = fakeMcp(server, JSON.parse(req.postData() || "{}"));
      route.fulfill(reply ? { status: 200, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: JSON.stringify(reply) }
        : { status: 202, headers: { "access-control-allow-origin": "*" }, body: "" });
    });
  }
}

const consoleLines = [];
page.on("console", (m) => consoleLines.push(`${m.type()}: ${m.text()}`.slice(0, 300)));
page.on("requestfailed", (r) => consoleLines.push(`request failed: ${r.url()} ${r.failure()?.errorText}`));
await page.goto(URL_);
try {
  await page.waitForSelector("#ns-input", { timeout: 30000 });
} catch (e) {
  console.log("page did not start. #app says:", (await page.locator("#app").innerText().catch(() => "?")).slice(0, 500));
  console.log(consoleLines.join("\n"));
  await page.screenshot({ path: process.env.SHOT || "/tmp/agents-e2e.png" }).catch(() => {});
  throw e;
}
const intro = await page.locator(".ns-msg.bot").first().innerText();
ok(!/add an AI provider key/i.test(intro), "a visitor with no key is not asked for one");
const catalog = await page.evaluate(() => window.__nsweb.engine.actions.catalog({ base: window.__nsweb.engine.top.base, network: "industrybridge" }).map((a) => `${a.name}:${a.effect}`));
ok(catalog.length === 6 && catalog.includes("invite_candidates:irreversible"), `6 registered actions (${catalog.join(", ")})`);

await page.fill("#ns-input", "We are a Melaka factory and need help detecting defects on our PCB line with cameras. Who could help?");
await page.keyboard.press("Enter");

// Approve each new third-party origin (the MCP servers) when the runtime asks.
const t0 = Date.now();
let consents = 0;
while (Date.now() - t0 < (LIVE ? 150000 : 30000)) {
  const btn = page.locator(".ns-consent-actions button[data-d='always']").first();
  if (await btn.count()) { consents++; await btn.click(); }
  const busy = await page.locator(".ns-inputbar[data-turn-active='true']").count();
  if (!busy && Date.now() - t0 > 3000) break;
  await page.waitForTimeout(500);
}
const last = await page.locator(".ns-msg.bot").last().innerText();
console.log("--- final answer ---\n" + last.slice(0, 1200) + "\n---");
ok(consents >= 1, `asked before contacting the MCP origin (${consents} prompt(s))`);
if (LIVE) {
  ok(/[A-Z]{2}\d|Dr\.|Prof|Sdn|Bhd|Automation|expert/i.test(last), "live run returned a shortlist");
} else {
  ok(/DX01|Aisyah/.test(last) && /Lensa/.test(last), "shortlist reached the visitor (expert + partner from MCP)");
  const agents = routerCalls.map((b) => (b.messages.find((m) => m.role === "system")?.content || "").slice(0, 40));
  ok(agents.some((a) => a.includes("concierge")) && agents.some((a) => a.includes("shortlist")), "concierge handed off to matchmaker");
  ok(routerCalls.every((b) => b.model === "ib-agent"), "every call names the network's model hint");
  ok(routerAuth.every((a) => a === "Bearer ib-site-default"), "router gets only the public site token, no visitor key");
  const toolNames = new Set(routerCalls.flatMap((b) => (b.tools || []).map((t) => t.function.name)));
  ok(!toolNames.has("mcp_list_proposals") && !toolNames.has("mcp_get_offers"), "MCP descriptor limits the tools an agent sees");
  ok(mcpCalls.some((c) => c.name === "search_experts" && c.args?.confidential === true), "matchmaker searched experts as confidential");
}
ok(otherHosts.size === 0, `no other hosts contacted (${[...otherHosts].join(", ") || "none"})`);
ok(consoleErrors.length === 0, `no page errors ${consoleErrors.join(" | ")}`);
await page.screenshot({ path: process.env.SHOT || "/tmp/agents-e2e.png", fullPage: false });
await browser.close();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
