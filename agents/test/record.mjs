// Records real runs of the agents page for "Watch a saved run" (agents/examples/). Calls the live AI router and data
// servers, so it uses a little of the shared daily quota. Run it from the "Record saved runs" workflow, or by hand:
//   python3 -m http.server 8099 &  node agents/test/record.mjs [http://127.0.0.1:8099/agents/] [ids]
// Only what the map needs is kept: event types, agent and tool names, search words, times. No model prompts.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/agents/";
const only = (process.argv[3] || "").split(",").filter(Boolean);
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../examples");
const RUNS = [
  { id: "pcb", title: "a factory looks for experts", question: "We are a Melaka factory and need help detecting defects on our PCB line with cameras. Who could help?", needs: ["search_experts", "search_partners"] },
  { id: "sponsors", title: "an organiser looks for sponsors", question: "Who could sponsor an AI hackathon in Johor Bahru for 150 students?", needs: ["search_library"] },
  { id: "student", title: "a student looks for a hackathon", question: "Find AI hackathons in Malaysia I can join as a student.", needs: ["search_programs"] },
];
const KEEP = ["phase", "kind", "id", "parent", "origin", "peerOrigin", "agent", "method", "url", "status", "durationMs", "brand", "network", "respModel", "tool", "toolKind", "error"];

fs.mkdirSync(OUT, { recursive: true });
const index = fs.existsSync(path.join(OUT, "index.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "index.json"))) : [];
const browser = await chromium.launch();
let failed = 0;
for (const run of RUNS.filter((r) => !only.length || only.includes(r.id))) {
  let done = false;
  for (let attempt = 1; attempt <= 3 && !done; attempt++) {
    const page = await browser.newPage();
    const lines = [];
    page.on("console", (m) => lines.push(m.text().slice(0, 200)));
    await page.goto(BASE);
    await page.waitForFunction(() => window.__ib, null, { timeout: 30000 });
    await page.fill("#ns-input", run.question);
    await page.keyboard.press("Enter");
    const t0 = Date.now();
    while (Date.now() - t0 < 170000) {
      const b = page.locator(".ns-consent-actions button[data-d='always']").first();
      if (await b.count()) { console.log("   prompt:", (await page.locator(".ns-consent").last().innerText()).replace(/\s+/g, " ").slice(0, 260)); await b.click(); }
      if (Date.now() - t0 > 3000 && !(await page.locator(".ns-inputbar[data-turn-active='true']").count())) break;
      await page.waitForTimeout(400);
    }
    const { events, answer } = await page.evaluate((keep) => {
      const evs = window.__nsweb.trace.events.filter((e) => e.phase !== "update" && ["run", "agent", "mcp_call", "remote_fetch", "remote_call", "model_call"].includes(e.kind) && !(e.kind === "mcp_call" && e.method !== "tools/call"));
      return {
        events: evs.map((e) => { const o = { t: Math.round(e.t) }; for (const k of keep) if (e[k] !== undefined && e[k] !== null) o[k] = typeof e[k] === "number" ? Math.round(e[k]) : e[k];
          if (e.kind === "mcp_call") { const a = typeof e.args === "string" ? JSON.parse(e.args) : e.args; o.args = { name: a?.name, arguments: a?.arguments }; }
          return o; }),
        answer: window.__nsweb.trace.events.filter((e) => e.kind === "agent_result").pop()?.text || "",
      };
    }, KEEP);
    const tools = events.filter((e) => e.kind === "mcp_call" && e.phase === "end" && e.status !== "error").map((e) => e.args?.name);
    const shown = (await page.locator(".ns-msg.bot").last().innerText()).trim();
    const broken = events.some((e) => e.phase === "end" && e.status === "error");
    const good = !broken && run.needs.every((n) => tools.includes(n)) && answer.length > 120 && !/^Problem:/.test(shown);
    console.log(`${run.id} try ${attempt}: ${good ? "kept" : "not kept"}; tools ${tools.join(", ")}; ${events.length} events; ${Math.round((Date.now() - t0) / 1000)} s\n${shown.slice(0, 1800)}\n`);
    if (!good) console.log(lines.slice(-8).join("\n"));
    if (good) {
      fs.writeFileSync(path.join(OUT, run.id + ".json"), JSON.stringify({ id: run.id, title: run.title, question: run.question, recorded_at: new Date().toISOString(), answer, events }, null, 1) + "\n");
      const row = { id: run.id, title: run.title, file: run.id + ".json" }, i = index.findIndex((x) => x.id === run.id);
      i < 0 ? index.push(row) : (index[i] = row);
      done = true;
    }
    await page.close();
    await new Promise((r) => setTimeout(r, 65000)); // the free models count per minute: start each run with a fresh minute
  }
  if (!done) failed++;
}
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index, null, 1) + "\n");
await browser.close();
process.exit(failed ? 1 : 0);
