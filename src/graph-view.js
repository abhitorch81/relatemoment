// Canvas graph panel. Nodes/edges are read back out of Relate (EDGES_QUERY) and laid out
// once with d3-force; interaction layers (selection, hits, trail, playback) are drawn on top.
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, forceX, forceY } from "d3-force";

export const SCENE_COLORS = { s1: "#7cc4ff", s2: "#ffb86b", s3: "#ff7a90", s4: "#7be0a8", s5: "#c29bff", s6: "#9aa5b1" };
const KIND_COLOR = { character: "#ffd166", place: "#4fd1c5", object: "#e2e8f0" };
const EDGE_STYLE = {
  NEXT: { color: "120,140,170", alpha: 0.18, w: 1, layout: [26, 0.5] },
  SIMILAR: { color: "194,155,255", alpha: 0.22, w: 1, dash: [3, 3], layout: [70, 0.05] },
  FEATURES: { color: "255,209,102", alpha: 0.2, w: 1, layout: [75, 0.08] },
  SHOWS: { color: "200,210,225", alpha: 0.13, w: 1, layout: [85, 0.04] },
};

export function createGraphView(canvas, { onSelectMoment, onSelectName, onHover }) {
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1;
  let nodes = [], links = [], byKey = new Map();
  let view = { x: 0, y: 0, k: 1 };
  const st = { selected: null, nbr: new Map(), hits: new Set(), trail: [], current: null, focusName: null, hover: null, layers: { NEXT: true, SIMILAR: true, FEATURES: true, SHOWS: true } };
  let raf = 0, fitted = false;
  const draw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };

  function resize() {
    dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    if (!fitted && nodes.length && W) fit(); else draw();
  }
  new ResizeObserver(resize).observe(canvas);

  function setData({ moments, entities, objects, edges, sceneOf }) {
    nodes = [
      ...moments.map((m) => ({ key: m.id, type: "moment", id: m.id, label: "#" + m.idx, scene: m.scene, m, r: 6 })),
      ...entities.map((e) => ({ key: "e:" + e.name, type: "entity", name: e.name, kind: e.kind, label: e.name, r: 9 })),
      ...objects.map((o) => ({ key: "o:" + o, type: "object", name: o, kind: "object", label: o, r: 4.5 })),
    ];
    byKey = new Map(nodes.map((n) => [n.key, n]));
    links = [];
    for (const e of edges) {
      if (!EDGE_STYLE[e.rel]) continue; // PART_OF drives colour, not layout
      const a = byKey.get(e.a);
      const b = byKey.get(e.bLabel === "Moment" ? e.b : e.bLabel === "Entity" ? "e:" + e.b : "o:" + e.b);
      if (a && b) links.push({ source: a, target: b, rel: e.rel, score: e.score });
    }
    const sim = forceSimulation(nodes)
      .force("link", forceLink(links).distance((l) => EDGE_STYLE[l.rel].layout[0]).strength((l) => EDGE_STYLE[l.rel].layout[1]))
      .force("charge", forceManyBody().strength(-70))
      .force("center", forceCenter(0, 0))
      .force("x", forceX(0).strength(0.03)).force("y", forceY(0).strength(0.03))
      .force("collide", forceCollide((n) => n.r + 3))
      .stop();
    for (let i = 0; i < 400; i++) sim.tick();
    fit();
  }

  function fit() {
    if (!nodes.length || !W) { draw(); return; }
    fitted = true;
    const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.min((W - 60) / (x1 - x0 || 1), (H - 60) / (y1 - y0 || 1));
    view = { k, x: W / 2 - ((x0 + x1) / 2) * k, y: H / 2 - ((y0 + y1) / 2) * k };
    draw();
  }

  const toScreen = (n) => [n.x * view.k + view.x, n.y * view.k + view.y];
  const incident = (l, key) => l.source.key === key || l.target.key === key;

  function focusSet() {
    const s = new Set();
    if (st.selected) {
      s.add(st.selected);
      for (const id of st.nbr.keys()) s.add(id);
      for (const l of links) if (incident(l, st.selected) && l.rel !== "NEXT" && l.rel !== "SIMILAR") s.add(l.source.key === st.selected ? l.target.key : l.source.key);
    }
    if (st.focusName) {
      for (const l of links) if (l.target.name === st.focusName || l.source.name === st.focusName) { s.add(l.source.key); s.add(l.target.key); }
    }
    for (const h of st.hits) s.add(h);
    for (const t of st.trail) s.add(t);
    return s;
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const focus = focusSet();
    const dim = focus.size > 0;
    ctx.lineCap = "round";

    // edges
    for (const l of links) {
      if (!st.layers[l.rel]) continue;
      const es = EDGE_STYLE[l.rel];
      const hot = focus.has(l.source.key) && focus.has(l.target.key) && (incident(l, st.selected ?? "") || st.hits.has(l.source.key) || st.hits.has(l.target.key) || (st.focusName && (l.target.name === st.focusName || l.source.name === st.focusName)));
      const [ax, ay] = toScreen(l.source), [bx, by] = toScreen(l.target);
      ctx.strokeStyle = `rgba(${es.color},${hot ? 0.9 : dim ? es.alpha * 0.35 : es.alpha})`;
      ctx.lineWidth = hot ? 1.8 : es.w;
      ctx.setLineDash(es.dash ?? []);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    ctx.setLineDash([]);

    // trail (agent walk)
    if (st.trail.length > 1) {
      ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.beginPath();
      st.trail.forEach((id, i) => { const n = byKey.get(id); if (!n) return; const [x, y] = toScreen(n); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke(); ctx.setLineDash([]);
    }

    // nodes
    const labelAlways = view.k > 1.6;
    for (const n of nodes) {
      const [x, y] = toScreen(n);
      const inFocus = !dim || focus.has(n.key);
      const a = inFocus ? 1 : 0.25;
      const r = n.r * Math.min(1.6, Math.max(0.8, view.k * 0.8));
      ctx.globalAlpha = a;
      if (n.type === "moment") {
        ctx.fillStyle = SCENE_COLORS[n.scene] ?? "#999";
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
      } else if (n.type === "entity") {
        ctx.fillStyle = KIND_COLOR[n.kind] ?? "#fff";
        ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = KIND_COLOR.object;
        ctx.fillRect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
      }
      // rings
      const ring = (color, w, pad) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, r + pad, 0, 6.283); ctx.stroke(); };
      if (st.hits.has(n.key)) ring("#34d399", 2.5, 4);
      if (st.trail.includes(n.key)) ring("#fff", 1.5, 6);
      if (st.current === n.key) ring("#ffffff", 1.5, 3);
      if (st.selected === n.key) ring("#ff4d6d", 3, 5);
      // labels
      const showLabel = n.type === "entity" || (n.type === "object" && (labelAlways || focus.has(n.key) || st.hover === n.key)) || (n.type === "moment" && (focus.has(n.key) || st.hover === n.key || st.current === n.key));
      if (showLabel && a > 0.5) {
        ctx.font = (n.type === "entity" ? "600 12px" : "11px") + " ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = n.type === "moment" ? "#e8edf5" : n.type === "entity" ? KIND_COLOR[n.kind] : "#b8c2d0";
        ctx.textAlign = "center";
        ctx.fillText(n.label, x, y - r - 6);
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---- interaction ----
  const pick = (mx, my) => {
    let best = null, bd = 1e9;
    for (const n of nodes) { const [x, y] = toScreen(n); const d = Math.hypot(x - mx, y - my); if (d < bd && d < Math.max(11, n.r * view.k + 5)) { best = n; bd = d; } }
    return best;
  };
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; });
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.moved) { view.x = drag.vx + dx; view.y = drag.vy + dy; draw(); return; }
    }
    const n = pick(e.clientX - r.left, e.clientY - r.top);
    const k = n?.key ?? null;
    canvas.style.cursor = n ? "pointer" : "grab";
    if (k !== st.hover) { st.hover = k; onHover?.(n, e.clientX - r.left, e.clientY - r.top); draw(); }
  });
  canvas.addEventListener("pointerup", (e) => {
    const was = drag; drag = null;
    if (was?.moved) return;
    const r = canvas.getBoundingClientRect();
    const n = pick(e.clientX - r.left, e.clientY - r.top);
    if (!n) return;
    if (n.type === "moment") onSelectMoment?.(n.id); else onSelectName?.(n.name, n.type);
  });
  canvas.addEventListener("pointerleave", () => { if (st.hover) { st.hover = null; onHover?.(null); draw(); } });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const f = Math.exp(-e.deltaY * 0.0015);
    const k = Math.min(6, Math.max(0.4, view.k * f));
    view.x = mx - ((mx - view.x) / view.k) * k; view.y = my - ((my - view.y) / view.k) * k; view.k = k;
    draw();
  }, { passive: false });

  return {
    setData, fit, draw,
    resize,
    setSelection(id, nbr = new Map()) { st.selected = id; st.nbr = nbr; if (id) st.focusName = null; draw(); },
    setHits(ids) { st.hits = new Set(ids); draw(); },
    setTrail(ids) { st.trail = ids; draw(); },
    setCurrent(id) { st.current = id; draw(); },
    setFocusName(name) { st.focusName = name; if (name) { st.selected = null; st.nbr = new Map(); } draw(); },
    setLayer(rel, on) { st.layers[rel] = on; draw(); },
    nodeAt: (key) => byKey.get(key),
  };
}
