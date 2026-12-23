// agent-map.js · a live map of an agent network. Plain ES module, no dependencies; any site can use it.
//
//   import { mountAgentMap } from "./agent-map.js";
//   const map = mountAgentMap(element, { network, links, labels, siteLabel });
//   trace.addEventListener("event", (e) => map.apply(e.detail));     // the events of the nsDeploy browser runtime
//   map.waiting(host); map.decided(host, "allow" | "always" | "decline");   // optional: consent prompts
//   map.reset();                                                      // before a new question
//
// `network` is the published *.network.json (Open Agentic Web MVP profile). The map draws what that file says:
// agents on this website, the MCP services they may read, and partner networks on other websites. Nodes light up
// while they work. Everything comes from the page's own trace; the map sends nothing anywhere.

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const human = (s) => String(s || "").replace(/^mcp_/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const hostOf = (u) => { try { return new URL(u).host; } catch { return ""; } };
const lastPart = (u) => { try { return new URL(u).pathname.split("/").filter(Boolean).pop() || ""; } catch { return ""; } };
const clip = (s, n) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const did = (tool) => { const [, verb, what] = String(tool || "").match(/^(search|get|list|find|read)_(.+)$/) || []; return verb ? `${{ search: "Searched", get: "Read", list: "Listed", find: "Looked for", read: "Read" }[verb]} ${what.replace(/_/g, " ")}` : human(tool || "Used a tool"); };
const secs = (ms) => (ms == null ? "" : ms < 950 ? `${Math.max(0.1, ms / 1000).toFixed(1)} s` : `${(ms / 1000).toFixed(ms < 9500 ? 1 : 0)} s`);

const CSS = `
.am{--am-line:var(--line-2,#d3d3cc);--am-on:var(--moss-deep,#5c7a2c);--am-on-soft:rgba(111,138,58,.14);--am-warn:var(--warn,#a86a12);--am-bad:var(--bad,#b83a4b);
  font:13px/1.4 var(--font-body,Inter,"Segoe UI",system-ui,sans-serif);color:var(--fg,#121210);position:relative}
.am *{box-sizing:border-box}
.am-net{position:relative;display:grid;gap:26px}
.am-net>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:1}
.am-edge{fill:none;stroke:var(--am-line);stroke-width:1.5;transition:stroke .25s}
.am-edge.done{stroke:var(--am-on)}
.am-edge.on{stroke:var(--am-on);stroke-width:2.2;stroke-dasharray:5 5;animation:am-run .5s linear infinite}
.am-edge.off{stroke:var(--am-bad);stroke-dasharray:2 4}
@keyframes am-run{to{stroke-dashoffset:-10}}
.am-site{position:relative;border:1px solid var(--line,#e4e4df);border-radius:14px;background:var(--surface-2,#fafaf8);padding:12px;min-width:0}
.am-site.home{padding-right:26px}
.am-site.peer{border-style:dashed;border-color:var(--line-2,#d3d3cc);background:transparent}
.am-site.peer.seen{border-color:var(--am-on)}
.am-cap{display:flex;gap:6px;align-items:baseline;flex-wrap:wrap;margin:0 0 9px;font-size:11.5px;color:var(--muted,#7f7f78)}
.am-cap b{font-weight:600;color:var(--body-2,#3b3b36)}
.am-cap code{font:11px var(--font-mono,ui-monospace,Menlo,Consolas,monospace);overflow-wrap:anywhere}
.am-rows{display:grid;gap:26px}
.am{container-type:inline-size}
.am-row{display:grid;grid-template-columns:repeat(var(--c,3),minmax(0,1fr));gap:10px;align-items:stretch}
.am-row.one{grid-template-columns:minmax(0,220px);justify-content:center}
.am-out{display:flex;flex-wrap:wrap;gap:12px;align-items:stretch}
.am-out .am-site{flex:var(--n,1) 1 calc(var(--n,1)*124px);display:flex;flex-direction:column;justify-content:space-between;gap:10px}
.am-out .am-cap{margin:0;display:block}.am-out .am-cap b{display:block}
.am-out .am-row{gap:8px}
.am-col{display:grid;gap:8px}
.am-node{position:relative;z-index:2;display:block;width:100%;text-align:left;font:inherit;color:inherit;background:var(--surface,#fff);border:1px solid var(--line-2,#d3d3cc);
  border-radius:10px;padding:8px 10px;min-width:0;cursor:pointer;transition:border-color .2s,box-shadow .2s,background .2s}
.am-node:hover{border-color:var(--dim,#a6a69f)}
.am-node:focus-visible{outline:2px solid var(--fg,#121210);outline-offset:2px}
.am-node b{display:block;font-weight:600;font-size:13px;line-height:1.25;overflow-wrap:break-word}
@container (max-width:460px){.am-row .am-node{padding:8px}.am-row .am-node b{font-size:12px;letter-spacing:-.01em}}
.am-node span{display:block;font-size:11.5px;line-height:1.35;color:var(--muted,#7f7f78);margin-top:1px}
.am-node i{position:absolute;right:8px;top:8px;width:8px;height:8px;border-radius:50%;background:transparent;transition:background .2s}
.am-node.on{border-color:var(--am-on);box-shadow:0 0 0 3px var(--am-on-soft)}
.am-node.on i{background:var(--am-on);animation:am-pulse 1.1s ease-in-out infinite}
.am-node.done{border-color:var(--am-on)}.am-node.done i{background:var(--am-on)}
.am-node.wait{border-color:var(--am-warn);box-shadow:0 0 0 3px var(--warn-soft,rgba(214,150,40,.14))}.am-node.wait i{background:var(--am-warn);animation:am-pulse 1.1s ease-in-out infinite}
.am-node.bad{border-color:var(--am-bad)}.am-node.bad i{background:var(--am-bad)}
@keyframes am-pulse{50%{opacity:.25}}
.am-steps{list-style:none;margin:0;padding:0;display:grid;gap:0}
.am-steps li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;padding:7px 0;border-top:1px solid var(--line,#e4e4df);font-size:12.5px}
.am-steps li:first-child{border-top:0}
.am-steps b{font-weight:600}
.am-steps small{display:block;font-size:12px;color:var(--muted,#7f7f78);overflow-wrap:anywhere}
.am-steps time{font-size:12px;color:var(--muted,#7f7f78);white-space:nowrap;font-variant-numeric:tabular-nums}
.am-steps li.bad b{color:var(--am-bad)}.am-steps li.wait b{color:var(--am-warn)}
.am-info{margin-top:14px;border:1px solid var(--line-2,#d3d3cc);border-radius:12px;padding:12px 14px;background:var(--surface,#fff)}
.am-info h4{margin:0 26px 2px 0;font-size:14px}.am-info p{margin:4px 0;font-size:12.5px;color:var(--body-2,#3b3b36)}
.am-info pre{margin:8px 0 0;max-height:220px;overflow:auto;white-space:pre-wrap;font:11.5px/1.5 var(--font-mono,ui-monospace,Menlo,Consolas,monospace);color:var(--body-2,#3b3b36)}
.am-info button{float:right;border:0;background:none;font-size:18px;line-height:1;cursor:pointer;color:var(--muted,#7f7f78);padding:2px 4px}
@container (max-width:380px){.am-node{padding:8px}.am-node b{font-size:12.5px}.am-row:not(.one) .am-node span,.am-out .am-node span{display:none}.am-out{gap:8px}.am-out .am-site{padding:9px;flex-basis:calc(var(--n,1)*92px)}.am-cap code{font-size:9.5px}}
.am-steps li.sub{padding-left:14px;border-top:0;padding-top:0}.am-steps li.sub b{font-weight:500}
@media (prefers-reduced-motion:reduce){.am-edge.on,.am-node i{animation:none!important}}
`;

/** Reads a published network file into nodes and edges. Exported for tests. */
export function readNetwork(network, links = {}) {
  const cfg = network?.config || network || {};
  const tools = (cfg.tools || []).filter((t) => t && t.name);
  const byName = new Map(tools.map((t) => [t.name, t]));
  const isAgent = (n) => { const s = byName.get(n); return Boolean(s && s.instructions && !s.class && !s.toolbox); };
  const front = tools.find((t) => t.instructions && !tools.some((o) => (o.tools || []).includes(t.name)))?.name || tools[0]?.name;
  const agents = new Map(), services = new Map(), peers = new Map(), edges = [];
  const visit = (name, depth) => {
    if (agents.has(name)) return;
    const spec = byName.get(name);
    agents.set(name, { id: "a:" + name, name, depth, about: spec.function?.description || "", instructions: spec.instructions || "" });
    for (const ref of spec.tools || []) {
      const url = typeof ref === "object" ? ref.url : /^https?:/i.test(ref) ? ref : null;
      if (typeof ref === "object" && url) {
        const id = "s:" + url;
        if (!services.has(url)) services.set(url, { id, url, host: hostOf(url), name: lastPart(url), tools: [] });
        for (const t of ref.tools || []) if (!services.get(url).tools.includes(t)) services.get(url).tools.push(t);
        edges.push({ from: "a:" + name, to: id });
      } else if (url || cfg.link_slots?.[ref]) {
        const target = url || links[ref] || "";
        const id = "p:" + (url || ref);
        if (!peers.has(id)) peers.set(id, { id, slot: ref, url: target, host: hostOf(target), name: cfg.link_labels?.[ref] || human(url ? lastPart(url) : ref), about: cfg.link_slots?.[ref]?.description || "" });
        edges.push({ from: "a:" + name, to: id });
      } else if (isAgent(ref)) {
        edges.push({ from: "a:" + name, to: "a:" + ref });
        visit(ref, depth + 1);
      }
    }
  };
  if (front) visit(front, 0);
  return { front, agents: [...agents.values()], services: [...services.values()], peers: [...peers.values()], edges };
}

export function mountAgentMap(el, { network, links = {}, labels = {}, siteLabel = "This website", stepsEl = null, onChange = null } = {}) {
  const doc = el.ownerDocument;
  if (!doc.getElementById("agent-map-css")) { const s = doc.createElement("style"); s.id = "agent-map-css"; s.textContent = CSS; doc.head.appendChild(s); }
  const g = readNetwork(network, links);
  const nameOf = (key, fallback) => labels[key]?.name || fallback;
  const aboutOf = (key, fallback) => labels[key]?.about ?? clip(fallback, 56);

  // what the map shows about each node: idle | on | done | wait | bad
  const state = new Map();
  const edgeState = new Map();
  const inner = new Map();             // peer host -> Map(agent name -> state): agents that only appear once a peer is loaded
  const spans = new Map();             // span id -> { agent, host, node }
  const stats = { agents: 0, searches: 0, partners: 0, ms: null, model: "" };
  let steps = [];

  el.classList.add("am");
  el.innerHTML = `<div class="am-net"><svg aria-hidden="true"></svg><div data-am="site"></div><div class="am-out" data-am="out"></div></div><div data-am="info"></div>`;
  const net = el.firstElementChild, svg = net.querySelector("svg"), site = net.querySelector('[data-am="site"]'), out = net.querySelector('[data-am="out"]'), info = el.querySelector('[data-am="info"]');

  // long one-word names may break only where it reads well (a narrow map broke "Matchmake|r")
  const wrapName = (t) => t.replace(/\bMatchmaker\b/g, "Match<wbr>maker");
  const node = (id, key, name, about) => `<button type="button" class="am-node" data-id="${esc(id)}"><b>${wrapName(esc(nameOf(key, name)))}</b>${aboutOf(key, about) ? `<span>${esc(aboutOf(key, about))}</span>` : ""}<i></i></button>`;
  const depths = [...new Set(g.agents.map((a) => a.depth))].sort();
  site.className = "am-site home";
  site.innerHTML = `<p class="am-cap"><b>${esc(siteLabel)}</b> agents run in this browser</p><div class="am-rows">${depths.map((d) => {
    const row = g.agents.filter((a) => a.depth === d);
    return `<div class="am-row${row.length === 1 ? " one" : ""}" style="--c:${Math.min(4, row.length)}">${row.map((a) => node(a.id, a.name, human(a.name), a.about)).join("")}</div>`;
  }).join("")}</div>`;
  const hosts = [...new Set(g.services.map((s) => s.host))];
  out.innerHTML = hosts.map((h) => `<div class="am-site" data-host="${esc(h)}" style="--n:${Math.min(3, g.services.filter((s) => s.host === h).length)}"><div class="am-row" style="--c:${Math.min(3, g.services.filter((s) => s.host === h).length)}">${
    g.services.filter((s) => s.host === h).map((s) => node(s.id, s.name, human(s.name), s.tools.map(human).join(", "))).join("")}</div><p class="am-cap"><b>${esc(nameOf(h, "Data service"))}</b> ${esc(labels[h]?.about ?? "read only")}</p></div>`).join("") +
    g.peers.map((p) => `<div class="am-site peer" data-peer="${esc(p.id)}"><div class="am-col">${
      node(p.id, p.slot, p.name.replace(/\s*\(.*\)$/, ""), p.about)}<div class="am-col" data-inner="${esc(p.host)}"></div></div><p class="am-cap"><b>Another website</b> ${p.host ? `<code>${esc(p.host)}</code>` : ""}</p></div>`).join("");

  const maxDepth = Math.max(0, ...g.agents.map((a) => a.depth));
  const depthOf = (id) => g.agents.find((a) => a.id === id)?.depth ?? 0;
  const nodeEl = (id) => net.querySelector(`[data-id="${CSS_escape(id)}"]`);
  function CSS_escape(s) { return String(s).replace(/["\\]/g, "\\$&"); }

  function draw() {
    const box = net.getBoundingClientRect();
    if (!box.width) return;
    svg.innerHTML = g.edges.map((e) => {
      const a = nodeEl(e.from)?.getBoundingClientRect(), b = nodeEl(e.to)?.getBoundingClientRect();
      if (!a || !b) return "";
      const x1 = a.left + a.width / 2 - box.left, y1 = a.bottom - box.top, x2 = b.left + b.width / 2 - box.left, y2 = b.top - box.top;
      const f = (n) => n.toFixed(1);
      let d;
      if (!e.to.startsWith("a:") && depthOf(e.from) < maxDepth) {
        // jumps past the agents below: leave from the side and go down the gutter, not behind their cards
        const ys = a.top + a.height / 2 - box.top, home = site.getBoundingClientRect(), gx = home.right - box.left - 12, yb = home.bottom - box.top, r = 10;
        const mid = (yb + y2) / 2;
        d = `M${f(a.right - box.left)} ${f(ys)}H${f(gx - r)}q${r} 0 ${r} ${r}V${f(yb)}C${f(gx)} ${f(mid + 4)} ${f(x2)} ${f(mid - 4)} ${f(x2)} ${f(y2)}`;
      } else {
        const mid = Math.max(10, (y2 - y1) / 2);
        d = `M${f(x1)} ${f(y1)}C${f(x1)} ${f(y1 + mid)} ${f(x2)} ${f(y2 - mid)} ${f(x2)} ${f(y2)}`;
      }
      return `<path class="am-edge ${edgeState.get(e.from + ">" + e.to) || ""}" data-e="${esc(e.from + ">" + e.to)}" d="${d}"/>`;
    }).join("");
  }
  function paint() {
    for (const n of net.querySelectorAll(".am-node")) n.className = "am-node " + (state.get(n.dataset.id) || "");
    for (const p of g.peers) net.querySelector(`[data-peer="${CSS_escape(p.id)}"]`)?.classList.toggle("seen", ["on", "done"].includes(state.get(p.id)));
    draw();
    if (stepsEl) stepsEl.innerHTML = steps.map((s) => `<li class="${s.cls || ""}"><div><b>${esc(s.title)}</b>${s.detail ? `<small>${esc(s.detail)}</small>` : ""}</div><time>${esc(s.time || "")}</time></li>`).join("");
    onChange?.({ ...stats, steps: steps.length });
  }
  const set = (id, s) => { if (id) state.set(id, s); };
  const setEdge = (from, to, s) => edgeState.set(from + ">" + to, s);
  const step = (s) => { steps.push(s); return s; };

  const serviceFor = (url) => g.services.find((s) => s.url === url) || g.services.find((s) => s.host === hostOf(url) && s.name === lastPart(url));
  const peerFor = (host) => g.peers.find((p) => p.host === host);
  // the nearest agent above a span
  const agentAbove = (id) => { for (let i = 0; id && i < 40; i++) { const s = spans.get(id); if (!s) return null; if (s.agent) return s; id = s.parent; } return null; };

  function apply(ev) {
    if (!ev) return;
    if (ev.phase === "update") {
      // the shared free models have a per-minute limit: say why nothing moves for a few seconds
      if (ev.kind === "model_call" && ev.waitingMs && spans.get(ev.id)?.waited !== ev.waitingMs) {
        const sp = spans.get(ev.id); if (sp) sp.waited = ev.waitingMs;
        step({ title: "The free AI models are busy", detail: `Trying again in ${Math.round(ev.waitingMs / 1000)} seconds`, cls: "sub" });
        paint();
      }
      return;
    }
    const { phase, kind } = ev;
    if (kind === "run" && phase === "start") reset();
    if (phase === "start" && ev.id) spans.set(ev.id, { parent: ev.parent, kind, agent: kind === "agent" ? ev.agent : null, host: ev.origin });
    const known = kind === "agent" && g.agents.find((a) => a.name === ev.agent && !peerFor(ev.origin));

    if (kind === "agent") {
      const above = agentAbove(ev.parent);
      if (known) {
        if (phase === "start") {
          set(known.id, "on");
          if (above) setEdge("a:" + above.agent, known.id, "on");
          if (known.name !== g.front) { stats.agents++; spans.get(ev.id).step = step({ title: nameOf(known.name, human(known.name)), time: "working" }); }
        } else if (phase === "end") {
          set(known.id, ev.status === "error" ? "bad" : "done");
          if (above) setEdge("a:" + above.agent, known.id, ev.status === "error" ? "off" : "done");
          const s = spans.get(ev.id)?.step;
          if (s) { s.time = ev.status === "error" ? "failed" : secs(ev.durationMs); if (ev.status === "error") s.cls = "bad"; }
        }
      } else if (peerFor(ev.origin)) {
        // an agent of a partner website: it shows up inside that website's box
        const host = ev.origin, box = net.querySelector(`[data-inner="${CSS_escape(host)}"]`), id = `i:${host}:${ev.agent}`;
        if (!inner.has(host)) inner.set(host, new Set());
        if (box && !inner.get(host).has(ev.agent)) { inner.get(host).add(ev.agent); box.insertAdjacentHTML("beforeend", node(id, `${host}/${ev.agent}`, human(ev.agent), "")); }
        set(id, phase === "end" ? (ev.status === "error" ? "bad" : "done") : "on");
        if (phase === "start") spans.get(ev.id).step = step({ title: `${human(ev.agent)}, on ${host}`, time: "working" });
        else { const s = spans.get(ev.id)?.step; if (s) { s.time = ev.status === "error" ? "failed" : secs(ev.durationMs); } }
      }
    } else if (kind === "mcp_call" && ev.method === "tools/call") {
      const svc = serviceFor(ev.url), above = agentAbove(ev.parent);
      const from = above && !peerFor(above.host) ? "a:" + above.agent : null;
      if (svc) { set(svc.id, phase === "start" ? "on" : ev.status === "error" ? "bad" : "done"); if (from) setEdge(from, svc.id, phase === "start" ? "on" : ev.status === "error" ? "off" : "done"); }
      if (phase === "end") {
        stats.searches++;
        const a = typeof ev.args === "string" ? safe(ev.args) : ev.args;
        const q = a?.arguments?.query || a?.arguments?.topic || Object.values(a?.arguments || {}).find((v) => typeof v === "string") || "";
        step({ title: did(a?.name), detail: q ? `“${clip(q, 90)}”` : "", time: secs(ev.durationMs), cls: ev.status === "error" ? "sub bad" : "sub" });
      }
    } else if (kind === "remote_fetch" || kind === "remote_call") {
      const p = peerFor(ev.peerOrigin) || g.peers.find((x) => x.url && ev.url && ev.url.startsWith(x.url));
      if (p) {
        const above = agentAbove(ev.parent);
        const s = phase === "start" ? "on" : phase === "end" ? (ev.status === "error" ? "bad" : kind === "remote_fetch" ? "on" : "done") : null;
        if (s) { set(p.id, s); setEdge("a:" + (above?.agent || g.front), p.id, s === "bad" ? "off" : s); }
        if (phase === "end" && kind === "remote_fetch") { stats.partners++; step({ title: `Loaded the agents published at ${ev.peerOrigin}`, time: secs(ev.durationMs), cls: ev.status === "error" ? "bad" : "" }); }
      }
    } else if (kind === "model_call" && phase === "end") {
      if (ev.respModel || ev.model) stats.model = ev.respModel || ev.model;
    } else if (kind === "run" && phase === "end") {
      stats.ms = ev.durationMs;
      for (const [k, v] of state) if (v === "on" || v === "wait") state.set(k, "done");
      for (const [k, v] of edgeState) if (v === "on") edgeState.set(k, "done");
    }
    paint();
  }
  const safe = (s) => { try { return JSON.parse(s); } catch { return null; } };

  function reset() {
    state.clear(); edgeState.clear(); spans.clear(); inner.clear(); steps = [];
    Object.assign(stats, { agents: 0, searches: 0, partners: 0, ms: null, model: "" });
    for (const b of net.querySelectorAll("[data-inner]")) b.innerHTML = "";
    info.innerHTML = "";
    paint();
  }
  /** A consent prompt is open for this host. */
  function waiting(host) {
    const ids = [...g.services.filter((s) => s.host === host).map((s) => s.id), ...g.peers.filter((p) => p.host === host).map((p) => p.id)];
    ids.forEach((id) => { if (!state.get(id)) set(id, "wait"); });
    paint();
  }
  function decided(host, d) {
    const p = peerFor(host);
    for (const id of [...g.services.filter((s) => s.host === host).map((s) => s.id), ...(p ? [p.id] : [])]) if (state.get(id) === "wait") d === "decline" ? set(id, "bad") : state.delete(id);
    if (d === "decline") { step({ title: `You did not allow ${labels[host]?.name || p?.name || host}`, cls: "bad" }); if (p) setEdge("a:" + g.front, p.id, "off"); }
    paint();
  }

  net.addEventListener("click", (e) => {
    const b = e.target.closest(".am-node"); if (!b) return;
    const id = b.dataset.id;
    const a = g.agents.find((x) => x.id === id), s = g.services.find((x) => x.id === id), p = g.peers.find((x) => x.id === id);
    const title = b.querySelector("b").textContent;
    const body = a ? `<p>${esc(a.about)}</p><pre>${esc(a.instructions)}</pre>`
      : s ? `<p>A read-only search service (MCP) at <code>${esc(s.host)}</code>. These agents may use: ${esc(s.tools.map(human).join(", "))}.</p>`
      : p ? `<p>${esc(p.about)}</p><p>Its files live on <code>${esc(p.host)}</code> and are loaded only after you allow it.</p>`
      : `<p>An agent published by the partner website. It runs in your browser with the partner's instructions.</p>`;
    info.innerHTML = `<div class="am-info"><button type="button" aria-label="Close">×</button><h4>${esc(title)}</h4>${body}</div>`;
    info.querySelector("button").onclick = () => { info.innerHTML = ""; };
  });
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(draw) : null;
  ro?.observe(net);
  paint();
  return { apply, reset, waiting, decided, stop: () => ro?.disconnect(), graph: g };
}
