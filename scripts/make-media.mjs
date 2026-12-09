// Generates devpost gallery images (1500x1000, 3:2) into demo-output/media/:
//   real app screenshots + architecture / schema / query-flow diagrams.
// Run: npm run build && node scripts/make-media.mjs     Needs Google Chrome.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

const PORT = 5193, URL = `http://localhost:${PORT}/`, OUT = "demo-output/media";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

// ---------------- diagrams ----------------
const C = { bg: "#0b0f17", panel: "#121826", line: "#34426b", text: "#e8edf5", mute: "#93a0b6", pink: "#ff4d6d", blue: "#7cc4ff", purple: "#c29bff", green: "#6ee7b7", gold: "#ffd166" };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const text = (x, y, lines, { size = 20, color = C.text, weight = 400, anchor = "start", gap = 1.3, mono = false, halo = false } = {}) =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}"${halo ? ` stroke="${C.bg}" stroke-width="7" stroke-linejoin="round" paint-order="stroke"` : ""}${mono ? ' font-family="ui-monospace,Menlo,monospace"' : ""}>` +
  [].concat(lines).map((l, i) => `<tspan x="${x}" dy="${i ? size * gap : 0}">${esc(l)}</tspan>`).join("") + `</text>`;
const box = (x, y, w, h, title, sub = [], { stroke = C.line, dashed = false, fill = C.panel, tc = C.text, step } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${fill}" stroke="${stroke}" stroke-width="2.5"${dashed ? ' stroke-dasharray="9 7"' : ""}/>` +
  (step ? `<circle cx="${x + 26}" cy="${y + 26}" r="15" fill="${stroke}"/>${text(x + 26, y + 32, String(step), { size: 18, weight: 700, anchor: "middle", color: C.bg })}` : "") +
  text(x + (step ? 52 : 22), y + 36, title, { size: 24, weight: 700, color: tc }) +
  text(x + 22, y + 72, sub, { size: 18, color: C.mute });
const arrow = (x1, y1, x2, y2, label = "", { color = C.blue, lx, ly, dashed = false, anchor = "middle" } = {}) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="3" marker-end="url(#a-${color.slice(1)})"${dashed ? ' stroke-dasharray="8 6"' : ""}/>` +
  (label ? text(lx ?? (x1 + x2) / 2, ly ?? (y1 + y2) / 2 - 10, label, { size: 17, color, anchor, weight: 600, halo: true }) : "");
const page = (title, subtitle, body) => `<!doctype html><meta charset=utf-8><body style="margin:0;background:${C.bg}"><svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1000" viewBox="0 0 1500 1000" font-family="ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif">
<defs>${[C.blue, C.purple, C.green, C.pink, C.gold].map((c) => `<marker id="a-${c.slice(1)}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>`).join("")}
<radialGradient id="g1" cx="85%" cy="0%" r="80%"><stop offset="0" stop-color="#262c60"/><stop offset="1" stop-color="${C.bg}" stop-opacity="0"/></radialGradient></defs>
<rect width="1500" height="1000" fill="${C.bg}"/><rect width="1500" height="1000" fill="url(#g1)"/>
${text(50, 70, title, { size: 40, weight: 800 })}${text(50, 108, subtitle, { size: 21, color: C.mute })}
${body}
${text(50, 975, "◈ Moment Graph · Relate by Neo4j Hackathon · github.com/abhitorch81/relatemoment", { size: 17, color: C.mute })}</svg>`;

const architecture = page("Architecture", "From a video to a graph (offline), then everything runs in the browser tab", `
<rect x="40" y="140" width="1420" height="270" rx="20" fill="none" stroke="${C.purple}" stroke-width="2" stroke-dasharray="3 9"/>
${text(62, 175, "OFFLINE · build time, run once", { size: 19, weight: 700, color: C.purple })}
${box(60, 205, 238, 170, "Big Buck Bunny", ["CC BY 3.0", "9:56 film,", "Blender Foundation"], { step: 1, stroke: C.purple })}
${box(334, 205, 238, 170, "ffmpeg", ["scene detection", "→ 46 moments", "+ one keyframe each"], { step: 2, stroke: C.purple })}
${box(608, 205, 238, 170, "Annotation", ["caption, characters,", "places, objects per", "keyframe (AI-assisted)"], { step: 3, stroke: C.purple })}
${box(882, 205, 238, 170, "MiniLM-L6", ["384-d embedding per", "moment + top-3", "SIMILAR edges"], { step: 4, stroke: C.purple })}
${box(1156, 205, 284, 170, "graph.json", ["46 moments · 11 entities", "25 objects · 89 similar", "edges (163 KB)"], { step: 5, stroke: C.gold })}
${arrow(298, 290, 334, 290, "", { color: C.purple })}${arrow(572, 290, 608, 290, "", { color: C.purple })}${arrow(846, 290, 882, 290, "", { color: C.purple })}${arrow(1120, 290, 1156, 290, "", { color: C.purple })}

<rect x="40" y="450" width="1420" height="490" rx="20" fill="none" stroke="${C.green}" stroke-width="2" stroke-dasharray="3 9"/>
${text(62, 485, "BROWSER · runtime — no server, no API key", { size: 19, weight: 700, color: C.green })}
${box(60, 520, 340, 250, "Page UI", ["video player + timeline", "graph canvas (d3-force)", "search box · results", "“show the query” toggle", "Vite static site (Pages)"], { stroke: C.blue })}
${box(60, 810, 340, 100, "Embedder (local)", ["MiniLM · Transformers.js · ORT Web"], { stroke: C.green })}
${box(580, 520, 400, 390, "Worker · Relate WASM", ["@relate/relate-wasm", "", "• in-memory property graph", "• cosine vector index (384-d)", "• Cypher engine:", "   SEARCH + traversal", "• readOnly access mode"], { stroke: C.pink, tc: C.pink })}
${box(1130, 740, 310, 170, "Optional agent", ["off by default · BYO key", "5 fixed read-only tools", "→ Anthropic API"], { stroke: C.gold, dashed: true })}
${arrow(400, 600, 580, 600, "Cypher + $params", { color: C.blue, ly: 588 })}
${arrow(580, 690, 400, 690, "rows (hits + related)", { color: C.blue, ly: 678 })}
${arrow(230, 770, 230, 810, "", { color: C.green })}
${text(246, 795, "search text", { size: 16, color: C.green, weight: 600, halo: true })}
${arrow(400, 860, 580, 860, "$q (384-d)", { color: C.green, ly: 848 })}
${arrow(1130, 825, 980, 825, "readOnly walks", { color: C.gold, ly: 813 })}
<path d="M 1298 410 V 470 H 780 V 520" fill="none" stroke="${C.gold}" stroke-width="3" marker-end="url(#a-${C.gold.slice(1)})"/>
${text(1040, 497, "load once (UNWIND)", { size: 17, color: C.gold, anchor: "middle", weight: 600, halo: true })}`);

const schema = page("Graph schema", "Moments, the things they show, and how they connect — all queried in Relate", `
${box(80, 160, 270, 110, "Video", ["id, title, license"], { stroke: C.gold })}
${box(80, 780, 270, 110, "Scene", ["id, title  (6 scenes)"], { stroke: C.blue })}
${box(1150, 160, 270, 110, "Entity", ["name, kind  (11)", "characters, places"], { stroke: C.pink })}
${box(1150, 780, 270, 110, "Object", ["name  (25)", "things on screen"], { stroke: C.green })}
<rect x="500" y="380" width="500" height="290" rx="22" fill="${C.panel}" stroke="${C.purple}" stroke-width="4"/>
${text(750, 428, "Moment", { size: 34, weight: 800, anchor: "middle", color: C.purple })}
${text(750, 470, ["id, idx, start, end, caption", "embedding: VECTOR&lt;FLOAT32&gt;(384)".replace("&lt;", "<").replace("&gt;", ">"), "", "46 nodes", "VECTOR INDEX moment_embedding", "(cosine, 384 dims)"], { size: 20, color: C.mute, anchor: "middle", gap: 1.45 })}
${arrow(300, 270, 540, 380, "HAS", { color: C.gold, lx: 420, ly: 331 })}
${arrow(540, 670, 300, 780, "PART_OF", { color: C.blue, lx: 420, ly: 731 })}
${arrow(960, 380, 1200, 270, "FEATURES", { color: C.pink, lx: 1080, ly: 331 })}
${arrow(960, 670, 1200, 780, "SHOWS", { color: C.green, lx: 1080, ly: 731 })}
<path d="M 600 380 C 560 290, 700 290, 690 380" fill="none" stroke="${C.blue}" stroke-width="3" marker-end="url(#a-${C.blue.slice(1)})"/>
${text(600, 300, "NEXT (timeline)", { size: 17, color: C.blue, weight: 600, anchor: "middle" })}
<path d="M 810 380 C 800 290, 940 290, 900 380" fill="none" stroke="${C.purple}" stroke-width="3" stroke-dasharray="8 6" marker-end="url(#a-${C.purple.slice(1)})"/>
${text(890, 300, "SIMILAR {score}", { size: 17, color: C.purple, weight: 600, anchor: "middle" })}
${text(750, 750, ["348 edges loaded into Relate in ~100 ms", "SIMILAR = top-3 embedding neighbours, precomputed offline"], { size: 20, color: C.mute, anchor: "middle" })}`);

const queryFlow = page("One query: vector similarity + graph traversal", "What happens when you press Search", `
${box(50, 150, 250, 150, "Your text", ["“a squirrel gliding", "through the sky”"], { step: 1, stroke: C.blue })}
${box(340, 150, 250, 150, "Embed (local)", ["MiniLM in the", "browser → $q", "384 numbers"], { step: 2, stroke: C.green })}
${box(630, 150, 250, 150, "SEARCH", ["vector index →", "top-k nearest", "moments + score"], { step: 3, stroke: C.pink })}
${box(920, 150, 250, 150, "Traverse", ["follow FEATURES /", "SHOWS to moments", "sharing entities"], { step: 4, stroke: C.purple })}
${box(1210, 150, 240, 150, "Results", ["hits + related", "+ the entities", "that connect them"], { step: 5, stroke: C.gold })}
${arrow(300, 225, 340, 225)}${arrow(590, 225, 630, 225)}${arrow(880, 225, 920, 225)}${arrow(1170, 225, 1210, 225)}
<rect x="50" y="350" width="1400" height="450" rx="18" fill="#0a0d14" stroke="${C.line}" stroke-width="2"/>
<rect x="50" y="396" width="8" height="66" fill="${C.pink}"/><rect x="50" y="496" width="8" height="270" fill="${C.purple}"/>
${text(78, 372, "Cypher (one Relate statement)", { size: 17, color: C.mute, weight: 700 })}
${text(80, 420, [
  "MATCH (m:Moment)",
  "SEARCH m IN (VECTOR INDEX moment_embedding FOR $q LIMIT $k) SCORE AS score",
], { size: 24, mono: true, color: C.pink })}
${text(80, 520, [
  "OPTIONAL MATCH (m)-[:FEATURES|SHOWS]->(x)<-[:FEATURES|SHOWS]-(r:Moment)",
  "WHERE r <> m",
  "WITH m, score, r, collect(DISTINCT x.name) AS via",
  "ORDER BY size(via) DESC",
  "WITH m, score, collect(CASE WHEN r IS NULL THEN null",
  "                       ELSE {id: r.id, via: via} END) AS rel",
  "RETURN m.id AS id, score, rel[..3] AS related",
  "ORDER BY score DESC",
], { size: 24, mono: true, color: C.purple })}
${text(1430, 420, ["① vector similarity"], { size: 21, color: C.pink, anchor: "end", weight: 700 })}
${text(1430, 520, ["② graph traversal"], { size: 21, color: C.purple, anchor: "end", weight: 700 })}
${text(750, 850, "Both halves run inside the same statement in Relate's WebAssembly engine, typically in 5–30 ms.", { size: 22, color: C.text, anchor: "middle" })}`);

// ---------------- run ----------------
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { stdio: "ignore" });
for (let i = 0; i < 30; i++) { try { if ((await fetch(URL)).ok) break; } catch {} await sleep(500); }
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  // diagrams
  const dp = await (await browser.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
  for (const [name, html] of [["06-architecture", architecture], ["07-graph-schema", schema], ["08-query-flow", queryFlow]]) {
    await dp.setContent(html); await sleep(200);
    await dp.screenshot({ path: `${OUT}/${name}.png` });
  }
  // app screenshots
  const page1 = await (await browser.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
  await page1.goto(URL);
  await page1.waitForSelector("#status.ready", { timeout: 60000 });
  await page1.evaluate(() => { document.querySelector("#video").muted = true; });
  const snap = async (name, wait = 1200) => { await sleep(wait); await page1.screenshot({ path: `${OUT}/${name}.png` }); };
  const top = () => page1.evaluate(() => scrollTo(0, 0));

  await page1.fill("#q", "a squirrel gliding through the sky");
  await page1.click("#search button");
  await page1.waitForSelector(".item", { timeout: 180000 });
  await top(); await snap("01-search-results", 2500);

  await page1.click("#toggle-query");
  await page1.evaluate(() => scrollTo(0, document.querySelector("#search").getBoundingClientRect().top + scrollY - 20));
  await snap("02-show-the-query");

  await top();
  await page1.click('#sel-head [data-name="Frank"]');
  await snap("03-character-in-graph");

  await page1.click("#toggle-query"); // close again for a clean timeline shot
  await page1.click('.seg[data-id="m23"]');
  await top(); await snap("04-connected-moments", 2000);

  await page1.locator("#agent-card summary").click();
  await page1.check("#agent-on");
  await page1.evaluate(() => scrollTo(0, document.querySelector("#agent-card").getBoundingClientRect().top + scrollY - 500));
  await snap("05-optional-agent");
  console.log("done");
} finally { await browser.close(); server.kill(); }
