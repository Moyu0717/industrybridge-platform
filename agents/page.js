// The IndustryBridge agents page: starts the browser runtime, then adds the first screen, the live map and saved runs.
import { boot } from "./runtime/index.js";
import { getSelectedByokProfile, loadTabByokSetup } from "./runtime/byok.js";
import { renderMarkdown } from "./runtime/cruse-render.js";
import { displayNames } from "./runtime/turn-status.js";
import { mountAgentMap } from "./agent-map.js";

const DATA_HOST = "iobdfmahakcpimtktvbv.supabase.co";
const ROUTER = `https://${DATA_HOST}/functions/v1/agent-llm`;
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");

// Plain names for the people reading the map. The published network file keeps the technical ones.
const LABELS = {
  concierge: { name: "Concierge", about: "Takes your question and shares out the work" },
  scoper: { name: "Scoper", about: "Writes the brief" },
  matchmaker: { name: "Matchmaker", about: "Finds experts and companies" },
  program_scout: { name: "Program Scout", about: "Finds hackathons" },
  sponsor_scout: { name: "Sponsor Scout", about: "Ranks likely sponsors" },
  "ib-match": { name: "Experts and companies", about: "University experts, solution companies" },
  "ib-data": { name: "Programs and events", about: "Open programs, past hackathons" },
  [DATA_HOST]: { name: "IndustryBridge data", about: "read-only search" },
};
const ASKS = [
  { who: "Company", text: "We are a Melaka factory and need help detecting defects on our PCB line with cameras. Who could help?" },
  { who: "Student", text: "Find AI hackathons in Malaysia I can join as a student." },
  { who: "Organiser", text: "Who could sponsor an AI hackathon in Johor Bahru for 150 students?" },
];

for (const [k, v] of Object.entries(LABELS)) displayNames[k] = v.name;

const siteBase = new URL("./", location.href).href.replace(/\/$/, "");
// Visitors with no key of their own use the site's default router (agent-llm). The runtime needs a non-empty credential
// before it calls a real router, so it gets a fixed, public site token: not a secret, it only marks "site default".
// A visitor who saved their own router and key on the AI model page keeps using theirs.
const own = loadTabByokSetup(getSelectedByokProfile());
const opts = {
  originUrl: siteBase,
  sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase + "/").href,
  // Plain words for the permission prompt.
  describePeer: () => ({ peerLabel: "IndustryBridge data", title: "Let the agents search IndustryBridge data?", why: "They look up experts, companies, programs and past events. It is read-only: nothing is saved." }),
};
if (!own.key) { opts.byokKey = "ib-site-default"; opts.router = ROUTER; }

start().catch((e) => { $('[data-ns-slot="chat"]').textContent = "The agents could not start: " + e.message; console.error(e); });

async function start() {
  const { engine, trace } = await boot(app, opts);
  const links = await fetch("./links.json", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
  const steps = $("#ib-steps"), stats = $("#ib-stats");
  const map = mountAgentMap($("#ib-map"), {
    network: engine.top.network.config, links: links.networks?.industrybridge || {}, labels: LABELS, siteLabel: "This website", stepsEl: steps,
    onChange: (s) => {
      $("#ib-nosteps").hidden = s.steps > 0;
      stats.textContent = [s.ms ? `${(s.ms / 1000).toFixed(s.ms < 9500 ? 1 : 0)} s` : "", s.model ? `Model: ${s.model.split("/").pop()}` : ""].filter(Boolean).join(" · ");
    },
  });
  let replaying = false;
  trace.addEventListener("event", (e) => { if (!replaying) map.apply(e.detail); });
  const ask = engine.onConsent;
  // Only the IndustryBridge data services are open in this version: any other website is refused without a prompt.
  engine.onConsent = async (info) => { if (info.kind !== "mcp" || info.peerOrigin !== DATA_HOST) return "decline"; map.waiting(info.peerOrigin); const d = await ask(info); map.decided(info.peerOrigin, d); return d; };

  // Our sample experts and companies are made up and carry "(demo …)" in the data. A model sometimes leaves that out, so the
  // page puts it back wherever such a name appears in an answer.
  const MADE_UP = /(Lensa Automation|Pintar Vision Integrators|Lim Shu Fen|Ravi Chandran|Amirul Hakim)(?!\s*\((?:demo|fictional))/g;
  new MutationObserver((list) => {
    for (const el of new Set(list.map((m) => (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest(".ns-msg.bot") || null).concat([...$("#ns-msgs").querySelectorAll(".ns-msg.bot:last-child")]))) {
      if (!el) continue;
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
      while (w.nextNode()) nodes.push(w.currentNode);
      nodes.forEach((n, i) => {
        const next = nodes[i + 1]?.data ?? "";
        const t = n.data.replace(MADE_UP, (name, _x, at) => (at + name.length === n.data.length && /^\s*\((demo|fictional)/.test(next) ? name : name + " (demo)"));
        if (t !== n.data) n.data = t;
      });
    }
  }).observe($("#ns-msgs"), { childList: true, subtree: true, characterData: true });

  // --- first screen ---------------------------------------------------------
  const msgs = $("#ns-msgs"), input = $("#ns-input"), send = $("#ns-send");
  input.placeholder = "Describe a problem, or ask about hackathons";
  input.setAttribute("aria-label", "Ask the agents");
  const welcome = document.createElement("div");
  welcome.className = "ib-welcome"; welcome.dataset.welcome = "true";
  welcome.innerHTML = `<h1>Bring a problem. The agents find who can solve it.</h1>
    <p>Five AI agents work together in your browser. No account and no key needed, and they ask before they search.</p>
    <div class="ib-asks">${ASKS.map((a, i) => `<button type="button" class="ib-ask" data-ask="${i}"><em>${a.who}</em><span>${a.text}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>`).join("")}</div>
    <p class="ib-replays" hidden></p>`;
  msgs.append(welcome);
  const run = (text) => { stopReplay(); input.value = text; send.click(); };
  welcome.addEventListener("click", (e) => { const b = e.target.closest("[data-ask]"); if (b) run(ASKS[b.dataset.ask].text); });
  $("#ns-newchat").addEventListener("click", () => { stopReplay(); map.reset(); });

  // --- saved runs: a real run recorded earlier, played back without calling any AI ----------------------------------
  const saved = await fetch("./examples/index.json").then((r) => (r.ok ? r.json() : [])).catch(() => []);
  let timers = [];
  function stopReplay() {
    timers.forEach(clearTimeout); timers = []; replaying = false;
    msgs.querySelectorAll("[data-replay]").forEach((n) => n.remove());
  }
  async function replay(entry) {
    stopReplay(); replaying = true;
    const rec = await fetch("./examples/" + entry.file).then((r) => r.json());
    const add = (cls, fill) => { const d = document.createElement("div"); d.className = cls; d.dataset.replay = "1"; fill(d); msgs.append(d); msgs.scrollTop = msgs.scrollHeight; return d; };
    add("ns-msg user", (d) => { d.textContent = rec.question; });
    add("ib-recorded", (d) => {
      d.innerHTML = `<span>Saved run from ${new Date(rec.recorded_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}, played back. No AI is called.</span><button type="button">Run it live</button>`;
      d.querySelector("button").onclick = () => { $("#ns-newchat").click(); run(rec.question); };
    });
    const status = add("ns-msg bot ns-turn-status", (d) => { d.innerHTML = `<span class="ns-turn-status-spinner"></span><span class="ns-turn-status-text">Working…</span>`; });
    // the real run took longer; pauses are shortened to at most 0.9 s
    let at = 0, last = rec.events[0]?.t ?? 0;
    for (const ev of rec.events) {
      at += Math.min(900, Math.max(0, ev.t - last) / 3); last = ev.t;
      timers.push(setTimeout(() => map.apply(ev), at));
    }
    timers.push(setTimeout(() => { status.remove(); add("ns-msg bot", (d) => renderMarkdown(d, rec.answer)); }, at + 250));
  }
  if (saved.length) {
    const p = welcome.querySelector(".ib-replays"); p.hidden = false;
    p.append("In a hurry? Watch a saved run: ");
    saved.forEach((s, i) => { const b = document.createElement("button"); b.type = "button"; b.textContent = s.title; b.onclick = () => replay(s); p.append(i ? " · " : "", b); });
    const wanted = new URLSearchParams(location.search).get("replay");
    if (wanted) { const hit = saved.find((s) => s.id === wanted) || saved[0]; replay(hit); }
  }

  // --- switches -------------------------------------------------------------
  const log = $("#ib-log");
  const paintLog = () => { log.textContent = app.dataset.dev === "true" ? "Hide the technical log" : "Show the technical log"; };
  log.addEventListener("click", () => { $("#ns-devtoggle").click(); paintLog(); });
  paintLog();
  $(".ib-switch").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-pane]"); if (!b) return;
    app.dataset.pane = b.dataset.pane;
    document.querySelectorAll(".ib-switch button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  });
  window.__ib = { map, replay: (id) => replay(saved.find((s) => s.id === id) || saved[0]) };
}
