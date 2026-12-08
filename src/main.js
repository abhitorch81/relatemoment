import { createDb } from "./db/client.js";
import { loadGraph, search, neighbors, edges, SEARCH_QUERY, AGENT_TOOLS } from "./db/graph-db.js";
import { createGraphView, SCENE_COLORS } from "./graph-view.js";
import { embedText } from "./embed.js";
import { runAgent } from "./agent.js";

const $ = (id) => document.getElementById(id);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const base = import.meta.env.BASE_URL;
const thumb = (id) => `${base}thumbs/${id}.jpg`;

const statusEl = $("status"), statusText = $("status-text");
const setStatus = (text, kind = "") => { statusText.textContent = text; statusEl.className = "status " + kind; };

let db, exec, graph, M = new Map(), view, selected = null, hits = [];

async function boot() {
  db = createDb();
  exec = db.exec;
  setStatus("starting Relate (WASM)…");
  const init = await db.init();
  if (init.error) throw new Error(init.error);
  setStatus("loading graph…");
  graph = await (await fetch(base + "data/graph.json")).json();
  graph.moments.forEach((m) => M.set(m.id, m));
  const t0 = performance.now();
  await loadGraph(exec, graph);
  const e = await edges(exec);
  const ms = Math.round(performance.now() - t0);

  const video = $("video");
  video.src = base + graph.video.src;

  view = createGraphView($("graph"), {
    onSelectMoment: (id) => selectMoment(id, { seek: true }),
    onSelectName: focusName,
    onHover: showTip,
  });
  view.setData({ moments: graph.moments, entities: graph.entities, objects: graph.objects, edges: e.rows });
  buildTimeline(); buildLegend(); buildLayers(); buildExamples();
  setStatus(`Relate ready · ${graph.moments.length} moments, ${e.rows.length} edges loaded in ${ms} ms`, "ready");
  selectMoment(graph.moments.find((m) => m.idx === 8).id, { seek: false });
}

// ---------- timeline & playback ----------
function buildTimeline() {
  const tl = $("timeline");
  tl.innerHTML = "";
  const D = graph.video.duration;
  for (const m of graph.moments) {
    const s = document.createElement("div");
    s.className = "seg"; s.dataset.id = m.id;
    s.style.left = (m.start / D) * 100 + "%"; s.style.width = ((m.end - m.start) / D) * 100 + "%";
    s.style.background = SCENE_COLORS[m.scene];
    s.title = `#${m.idx} ${fmt(m.start)} — ${m.caption}`;
    tl.appendChild(s);
  }
  tl.addEventListener("click", (e) => {
    const r = tl.getBoundingClientRect();
    const t = ((e.clientX - r.left) / r.width) * D;
    const m = momentAt(t);
    if (m) selectMoment(m.id, { seek: true, at: t });
  });
  const video = $("video");
  let cur = null;
  video.addEventListener("timeupdate", () => {
    const m = momentAt(video.currentTime);
    if (!m || m.id === cur) return;
    cur = m.id;
    view.setCurrent(m.id);
    for (const s of tl.children) s.classList.toggle("cur", s.dataset.id === m.id);
    $("now").innerHTML = `Now playing <b>#${m.idx}</b> · ${fmt(m.start)}–${fmt(m.end)} · ${esc(m.caption)}`;
    if (!video.paused) selectMoment(m.id, { seek: false });
  });
}
const momentAt = (t) => graph.moments.find((m) => t >= m.start && t < m.end) ?? graph.moments.at(-1);

function markTimeline() {
  for (const s of $("timeline").children) {
    s.classList.toggle("sel", s.dataset.id === selected);
    s.classList.toggle("hit", hits.includes(s.dataset.id));
  }
}

// ---------- selection & connected moments ----------
async function selectMoment(id, { seek = false, at } = {}) {
  const m = M.get(id);
  if (!m) return;
  selected = id;
  if (seek) { const v = $("video"); v.currentTime = at ?? m.start + 0.05; }
  const r = await neighbors(exec, id);
  // aggregate rows per neighbour
  const next = [], sim = [], shares = [];
  for (const row of r.rows) (row.rel === "NEXT" ? next : row.rel === "SIMILAR" ? sim : shares).push(row);
  sim.sort((a, b) => b.weight - a.weight);
  shares.sort((a, b) => b.weight - a.weight);
  const topShares = shares.slice(0, 8);
  const nbr = new Map();
  for (const x of [...next, ...sim, ...topShares]) nbr.set(x.id, x.rel);
  view.setSelection(id, nbr);
  markTimeline();
  document.querySelectorAll(".item").forEach((el) => el.classList.toggle("on", el.dataset.id === id));

  const mini = (x, extra) => { const n = M.get(x.id); return `<div class="mini" data-go="${x.id}" title="${esc(n.caption)}"><img src="${thumb(x.id)}" alt="" />#${n.idx} ${fmt(n.start)}${extra ? " · " + extra : ""}</div>`; };
  $("sel-head").innerHTML = `<b>#${m.idx}</b> · ${fmt(m.start)}–${fmt(m.end)} · <span style="color:${SCENE_COLORS[m.scene]}">${esc(graph.scenes.find((s) => s.id === m.scene).title)}</span><div class="cap">${esc(m.caption)}</div>
    <div class="subitems" style="margin-top:6px">${m.entities.map((e) => `<span class="chip" data-name="${esc(e)}">${esc(e)}</span>`).join("")}${m.objects.map((o) => `<span class="chip" data-name="${esc(o)}">${esc(o)}</span>`).join("")}</div>`;
  $("connected").innerHTML =
    `<div class="sub"><span class="badge NEXT">NEXT</span> timeline neighbours</div><div class="subitems">${next.map((x) => mini(x)).join("") || "<span class='hint'>none</span>"}</div>` +
    `<div class="sub"><span class="badge SIMILAR">SIMILAR</span> nearest by embedding</div><div class="subitems">${sim.map((x) => mini(x, x.weight.toFixed(2))).join("") || "<span class='hint'>none</span>"}</div>` +
    `<div class="sub"><span class="badge SHARES">SHARES</span> same entities / objects${shares.length > 8 ? ` · top 8 of ${shares.length}` : ""}</div><div class="subitems">${topShares.map((x) => mini(x, x.via.join(", "))).join("")}</div>`;
}

document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]");
  if (go) return selectMoment(go.dataset.go, { seek: true });
  const nm = e.target.closest("[data-name]");
  if (nm) return focusName(nm.dataset.name);
  const item = e.target.closest(".item");
  if (item) selectMoment(item.dataset.id, { seek: true });
});

async function focusName(name) {
  const r = await exec(AGENT_TOOLS.moments_with, { name }, true);
  const ids = r.rows.map((x) => x.id);
  view.setFocusName(name);
  hits = ids; markTimeline();
  $("sel-head").innerHTML = `<b>${esc(name)}</b> appears in ${ids.length} moment${ids.length === 1 ? "" : "s"} <span class="hint">(walked the FEATURES/SHOWS edges)</span>`;
  $("connected").innerHTML = `<div class="subitems">${r.rows.map((x) => `<div class="mini" data-go="${x.id}" title="${esc(x.caption)}"><img src="${thumb(x.id)}" alt=""/>#${M.get(x.id).idx} ${fmt(x.start)}</div>`).join("")}</div>`;
}

// ---------- search ----------
const EXAMPLES = ["a squirrel gliding through the sky", "rabbit eating an apple", "booby traps made of vines in the forest", "a bird singing at sunrise", "the three bullies plotting together"];
function buildExamples() {
  $("examples").innerHTML = EXAMPLES.map((q) => `<span class="chip" data-q="${esc(q)}">${esc(q)}</span>`).join("");
  $("examples").addEventListener("click", (e) => { const c = e.target.closest("[data-q]"); if (c) { $("q").value = c.dataset.q; $("search").requestSubmit(); } });
}

$("toggle-query").addEventListener("click", () => {
  const p = $("query-panel"), open = p.hidden;
  p.hidden = !open;
  $("toggle-query").textContent = open ? "Hide the query" : "Show the query";
  $("toggle-query").setAttribute("aria-expanded", String(open));
});
$("query-text").textContent = SEARCH_QUERY;

$("search").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("q").value.trim();
  if (!text) return;
  const k = +$("k").value;
  const btn = e.submitter ?? $("search").querySelector("button"); btn.disabled = true;
  try {
    const t0 = performance.now();
    const q = await embedText(text, (s) => s && setStatus(s));
    const tEmb = performance.now() - t0;
    if (statusEl.classList.contains("ready") === false) setStatus("Relate ready", "ready");
    const r = await search(exec, q, k);
    $("query-params").textContent = `$q = [${q.slice(0, 4).map((x) => x.toFixed(4)).join(", ")}, … ${q.length - 4} more]   // "${text}" embedded in-browser with MiniLM\n$k = ${k}\n// engine time: ${r.clientMs?.toFixed(1)} ms · embedding time: ${tEmb.toFixed(0)} ms · rows: ${r.rows.length}`;
    $("search-meta").textContent = `${r.rows.length} hits · query ${r.clientMs?.toFixed(1)} ms`;
    hits = r.rows.map((x) => x.id);
    view.setHits(hits); markTimeline();
    $("results").innerHTML = r.rows.map((x) => {
      const m = M.get(x.id);
      return `<div class="item" data-id="${x.id}"><img src="${thumb(x.id)}" alt="" /><div>
        <div class="meta"><span class="badge score">${x.score.toFixed(3)}</span><b>#${m.idx}</b> ${fmt(m.start)}–${fmt(m.end)}</div>
        <div class="cap">${esc(m.caption)}</div>
        <div class="subitems">${(x.related ?? []).map((rel) => `<span class="chip via" data-go="${rel.id}" style="cursor:pointer" title="via ${esc(rel.via.join(', '))}">↳ #${M.get(rel.id).idx} via ${esc(rel.via.slice(0, 2).join(", "))}</span>`).join("")}</div>
      </div></div>`;
    }).join("");
    if (hits[0]) selectMoment(hits[0], { seek: true });
  } catch (err) {
    setStatus("search failed: " + err.message, "error");
  } finally { btn.disabled = false; }
});

// ---------- legend / layers / tooltip ----------
function buildLegend() {
  $("legend").innerHTML = graph.scenes.map((s) => `<span><i style="background:${SCENE_COLORS[s.id]}"></i>${esc(s.title)}</span>`).join("") +
    `<span>◆ character/place</span><span>■ object</span><span>● moment</span>`;
}
function buildLayers() {
  const L = { NEXT: "timeline", SIMILAR: "similar", FEATURES: "features", SHOWS: "shows" };
  $("layers").innerHTML = Object.entries(L).map(([k, v]) => `<label><input type="checkbox" data-layer="${k}" checked />${v}</label>`).join("");
  $("layers").addEventListener("change", (e) => view.setLayer(e.target.dataset.layer, e.target.checked));
  $("refit").addEventListener("click", () => { view.fit(); view.setFocusName(null); hits = []; view.setHits([]); markTimeline(); });
}
function showTip(n, x, y) {
  const tip = $("tip");
  if (!n) { tip.hidden = true; return; }
  tip.hidden = false;
  tip.style.left = Math.min(x + 12, $("graph").clientWidth - 270) + "px"; tip.style.top = y + 12 + "px";
  tip.innerHTML = n.type === "moment" ? `<b>#${n.m.idx}</b> ${fmt(n.m.start)}<br>${esc(n.m.caption)}` : `<b>${esc(n.name)}</b> <span class="hint">${n.kind}</span>`;
}

// ---------- agent (optional) ----------
$("agent-on").addEventListener("change", (e) => { $("agent-body").hidden = !e.target.checked; });
$("agent-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const key = $("agent-key").value.trim(), question = $("agent-q").value.trim();
  const log = $("agent-log");
  if (!key || !question) { log.innerHTML = `<div class="err">Enter an API key and a question.</div>`; return; }
  log.innerHTML = `<div class="step">asking…</div>`;
  const btn = e.submitter ?? $("agent-form").querySelector("button"); btn.disabled = true;
  try {
    const res = await runAgent({
      apiKey: key, model: $("agent-model").value.trim(), question, exec,
      onEvent: (ev) => {
        log.insertAdjacentHTML("beforeend", `<div class="step">→ ${ev.tool}(${esc(JSON.stringify(ev.input))}) ${ev.error ? "ERROR " + esc(ev.error) : ev.rows + " rows"}</div>`);
        view.setTrail([...new Set(ev.visited)].filter((id) => M.has(id)));
      },
    });
    log.insertAdjacentHTML("beforeend", `<div class="answer">${esc(res.text)}</div>`);
    if (res.ids.length) { hits = res.ids; view.setHits(hits); markTimeline(); }
  } catch (err) {
    log.insertAdjacentHTML("beforeend", `<div class="err">${esc(err.message)}</div>`);
  } finally { btn.disabled = false; }
});

boot().catch((err) => { console.error(err); setStatus("failed: " + err.message, "error"); });
