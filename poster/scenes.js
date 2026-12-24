// Design & publish: the poster preview. No dependencies.
// Ten painted scenes (art/scenes, three times of day each), picked from the words of the program, under three layouts.
// The pictures hold no words: every word is real text, so it stays right, and the dates and the prize come from the program.
// The pictures are drawn by poster/tools/paint-scenes.html.

export const LAYOUTS = { bold: "Bold", elegant: "Elegant", framed: "Framed" };
export const LIGHTS = { dawn: "Dawn", dusk: "Dusk", night: "Night" };
export const SCENES = {
  wok: "Street food", bridge: "Ambulance", lighthouse: "Lighthouse", road: "Forest road", shops: "Shophouses",
  terraces: "Wind and terraces", factory: "Factory robot", city: "City skyline", tree: "Campus tree", balloon: "Hot-air balloons",
};
export const SCENE_FONTS_URL = "https://fonts.googleapis.com/css2?family=Anton&family=DM+Serif+Display&family=Inter:wght@500;600&display=swap";

// the more specific subject comes first: "Health + AI" is about health
const THEMES = [
  ["wok", /food|canteen|meal|halal|restaurant|kitchen|culinary|cooking/i],
  ["bridge", /health|medic|hospital|clinic|patient|wellness|disab|elderly|ageing/i],
  ["lighthouse", /cyber|security|phishing|privacy|fraud|\bsafety\b/i],
  ["road", /logistic|deliver(y|ies)|freight|supply chain|mobility|transport|fleet|vehicle|shipping|maritime|\bports?\b|\bev\b/i],
  ["shops", /financ|fintech|\bbank|payment|savings|retail|commerce|\bsmes?\b|small business|entrepreneur|start-?up/i],
  ["terraces", /sustain|green|climate|environment|carbon|recycl|waste|energy|solar|water|flood|agri|farm|biodivers/i],
  ["factory", /\bai\b|artificial intelligence|machine learning|manufactur|factory|industr|robot|semiconductor|\biot\b|hardware|engineering/i],
  ["city", /\bdata\b|analytics|government|public sector|smart cit|\bcit(y|ies)\b|urban|property|construction/i],
  ["tree", /education|school|campus|student|learning|universit|youth|community|volunteer/i],
];
/** The scenes that fit a program, best first, and the balloons, which fit any. The track and the title decide; the tagline only when they say nothing. */
export function scenesFor(track, title, tagline) {
  for (const text of [`${track ?? ""} ${title ?? ""}`, tagline ?? ""]) {
    const hits = THEMES.filter(([, words]) => words.test(text)).map(([scene]) => scene);
    if (hits.length) return [...hits, "balloon"];
  }
  return ["balloon"];
}
export const sceneFor = (...program) => scenesFor(...program)[0];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => "#" + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** The brand colour, made lighter or darker until text in it reads on a dark picture or on paper (4.5:1). */
const onDark = (h) => { let c = h; for (let i = 0; i < 20 && lum(c) < 0.32; i++) c = mix(c, "#FFFFFF", 0.12); return c; };
const onPaper = (h) => { let c = h; for (let i = 0; i < 20 && lum(c) > 0.11; i++) c = mix(c, "#000000", 0.12); return c; };

/** Largest type size (in % of the poster's width) at which the title fits a box. em = average width of a letter. */
function fit(text, max, em, width, height, leading) {
  const words = text.split(/\s+/);
  for (let size = max; size > 4; size -= 0.25) {
    const room = width / (size * em);
    if (Math.max(...words.map((w) => w.length)) > room) continue;
    let lines = 1, used = 0;
    for (const w of words) { if (used && used + 1 + w.length > room) { lines++; used = w.length; } else used += (used ? 1 : 0) + w.length; }
    if (lines * size * leading <= height) return size;
  }
  return 4;
}

export const SCENE_CSS = `
.scp{position:relative;width:100%;aspect-ratio:900/1275;container-type:inline-size;overflow:hidden;background:#0b1118;color:#fff8ea;text-align:left}
.scp *{box-sizing:border-box;margin:0}
.scp>*{position:absolute;font:500 3cqw/1.4 Inter,system-ui,sans-serif}
.scp-pic{inset:0;background-size:cover;background-position:center}
.scp-low{inset:66% 0 0;background:linear-gradient(transparent,rgba(3,6,12,.82))}
.scp-high{inset:0 0 58%;background:linear-gradient(rgba(3,6,12,.55),transparent)}
.scp[data-layout=elegant] .scp-low{inset:70% 0 0;background:linear-gradient(transparent,rgba(3,6,12,.8) 50%,rgba(3,6,12,.9))}
.scp h2{font-weight:400;letter-spacing:normal;color:inherit;overflow-wrap:break-word}
.scp-top{left:6.5cqw;right:6.5cqw;top:6.5cqw}
.scp-end{left:6.5cqw;right:6.5cqw;bottom:6.5cqw;display:flex;justify-content:space-between;align-items:flex-end;gap:4cqw}
.scp-kick{display:inline-block;font:600 2.7cqw/1.2 Inter,system-ui,sans-serif}
.scp-prize{text-align:right;flex:none}.scp-prize b{display:block;font:400 10cqw/1 Anton,Impact,sans-serif}
`;

/** HTML for one poster. d = { title, track, tagline, dates, place, prize, color, scene, light }; missing facts are left out. */
export function renderScene(d, layout = "bold") {
  const pic = new URL(`../art/scenes/${d.scene}-${d.light}.webp`, import.meta.url).href;
  const img = (style) => `<div class="scp-pic" style="background-image:url('${pic}');${style}"></div>`;
  const facts = [d.dates, d.place].filter(Boolean).map(esc).join("<br>"), tag = d.tagline ? esc(d.tagline) : "";
  const prize = d.prize ? `<div class="scp-prize"><b>${esc(d.prize)}</b>cash prizes</div>` : "";
  if (layout === "elegant") {
    const size = fit(d.title, 13, 0.5, 78, 32, 1.02), c = onDark(d.color);
    return `<div class="scp" data-layout="elegant">${img("")}<div class="scp-high"></div><div class="scp-low"></div><div style="inset:3.2cqw;border:.35cqw solid ${c}"></div>
      <div style="left:10cqw;right:10cqw;top:9cqw;text-align:center">${d.track ? `<span class="scp-kick" style="color:${c}">${esc(d.track)}</span>` : ""}
        <h2 style="font:400 ${size}cqw/1.02 'DM Serif Display',Georgia,serif;margin-top:2cqw;text-wrap:balance">${esc(d.title)}</h2></div>
      <div style="left:10cqw;right:10cqw;bottom:9cqw;text-align:center">${d.prize ? `<p style="font:400 8cqw/1.1 'DM Serif Display',Georgia,serif;color:${c}">${esc(d.prize)} cash prizes</p>` : ""}<p style="margin-top:1.5cqw">${[d.dates, d.place].filter(Boolean).map(esc).join(" · ")}</p></div></div>`;
  }
  if (layout === "framed") {
    const size = fit(d.title, 10.5, 0.5, 88, 20, 1), c = onPaper(d.color);
    return `<div class="scp" data-layout="framed" style="background:#f7f1e4;color:#1d1a16">${img("inset:5cqw 5cqw auto;height:92cqw;background-position:50% 72%")}
      <div style="left:5cqw;right:5cqw;top:100cqw;bottom:5cqw;display:flex;flex-direction:column;justify-content:space-between"><div>${d.track ? `<span class="scp-kick">${esc(d.track)}</span>` : ""}
        <h2 style="font:400 ${size}cqw/1 'DM Serif Display',Georgia,serif;color:${c};margin-top:1cqw">${esc(d.title)}</h2></div>
        <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:4cqw"><span>${facts}</span>${d.prize ? `<span style="text-align:right;flex:none"><b style="font:400 6.4cqw/1.1 'DM Serif Display',Georgia,serif;color:${c}">${esc(d.prize)}</b><br>cash prizes</span>` : ""}</div></div></div>`;
  }
  const size = fit(d.title.toUpperCase(), 16.5, 0.47, 87, 39, 1.04);
  return `<div class="scp" data-layout="bold">${img("")}<div class="scp-high"></div><div class="scp-low"></div>
    <div class="scp-top"><h2 style="font:400 ${size}cqw/1.04 Anton,Impact,sans-serif;text-transform:uppercase">${esc(d.title)}</h2>
      ${d.track ? `<span class="scp-kick" style="margin-top:2.4cqw;padding:1.1cqw 2.2cqw;background:${d.color};color:${lum(d.color) > 0.2 ? "#111" : "#fff"}">${esc(d.track)}</span>` : ""}</div>
    <div class="scp-end"><span>${tag ? `<span style="display:block;margin-bottom:1.6cqw;max-width:52cqw">${tag}</span>` : ""}<span style="font-weight:600">${facts}</span></span>${prize}</div></div>`;
}
