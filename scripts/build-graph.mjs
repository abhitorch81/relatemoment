// Offline step: annotations.json + moments.json -> public/data/graph.json
//   - embeds every moment with the SAME vendored MiniLM files the browser uses
//   - precomputes SIMILAR edges (top-3 cosine neighbours per moment)
// Run: npm run build:graph
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pipeline, env } from "@huggingface/transformers";

env.allowRemoteModels = false;
env.localModelPath = "public/models/";

const ann = JSON.parse(readFileSync("data/annotations.json", "utf8"));
const seg = JSON.parse(readFileSync("data/moments.json", "utf8"));
if (seg.length !== ann.moments.length) throw new Error(`segment count ${seg.length} != annotation count ${ann.moments.length}`);

const extract = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8" });
const embed = async (t) => Array.from((await extract(t, { pooling: "mean", normalize: true })).data);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const r5 = (v) => v.map((x) => Math.round(x * 1e5) / 1e5);

const sceneOf = (idx) => ann.scenes.find((s) => idx >= s.from && idx <= s.to).id;
const moments = [];
for (const a of ann.moments) {
  const s = seg[a.idx];
  // Enrich the caption with entity descriptions so "squirrel" finds Frank, "rabbit" finds Bunny, etc.
  const feat = [...a.entities.map((e) => ann.descriptions[e] ? `${e} (${ann.descriptions[e]})` : e), ...a.objects];
  const text = `${a.caption} Featuring: ${feat.join(", ")}.`;
  moments.push({
    id: "m" + String(a.idx).padStart(2, "0"),
    idx: a.idx, start: s.start, end: s.end,
    caption: a.caption, scene: sceneOf(a.idx),
    entities: a.entities, objects: a.objects,
    embedding: r5(await embed(text)),
  });
}

// SIMILAR edges: top-3 neighbours per moment, undirected-deduped, score = cosine
const seen = new Set(), similar = [];
for (const m of moments) {
  const ranked = moments.filter((o) => o !== m)
    .map((o) => ({ o, score: dot(m.embedding, o.embedding) }))
    .sort((x, y) => y.score - x.score).slice(0, 3);
  for (const { o, score } of ranked) {
    const key = [m.id, o.id].sort().join("|");
    if (score < 0.45 || seen.has(key)) continue;
    seen.add(key);
    similar.push({ a: m.id, b: o.id, score: Math.round(score * 1000) / 1000 });
  }
}

const objectNames = [...new Set(moments.flatMap((m) => m.objects))].sort();
const graph = {
  video: {
    id: "bbb", title: "Big Buck Bunny", src: "media/bbb.mp4", duration: 596.46,
    license: "CC BY 3.0", credit: "(c) copyright 2008, Blender Foundation / www.bigbuckbunny.org",
    url: "https://peach.blender.org/",
  },
  model: { name: "Xenova/all-MiniLM-L6-v2", dim: 384 },
  scenes: ann.scenes,
  entities: Object.entries(ann.entities).map(([name, kind]) => ({ name, kind })),
  objects: objectNames,
  moments, similar,
};
mkdirSync("public/data", { recursive: true });
writeFileSync("public/data/graph.json", JSON.stringify(graph));
console.log(`moments=${moments.length} entities=${graph.entities.length} objects=${objectNames.length} similar=${similar.length}`);
