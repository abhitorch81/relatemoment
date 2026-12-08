// Smoke test: load graph.json into Relate WASM (Node) and run every query.
// Run: npm test
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { pipeline, env } from "@huggingface/transformers";
import { loadGraph, search, neighbors, edges, AGENT_TOOLS } from "../src/db/graph-db.js";

initSync({ module: readFileSync("node_modules/@relate/relate-wasm/relate_bg.wasm") });
const db = new RelateDb();
const exec = async (q, p) => JSON.parse(db.execute(q, p ? JSON.stringify(p) : null));

const g = JSON.parse(readFileSync("public/data/graph.json", "utf8"));
await loadGraph(exec, g);

const count = (await exec("MATCH (m:Moment) RETURN count(m) AS n")).rows[0].n;
assert.equal(count, g.moments.length);
const e = await edges(exec);
console.log("edges:", e.rows.length);
assert.ok(e.rows.length > 200);

env.allowRemoteModels = false; env.localModelPath = "public/models/";
const ex = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8" });
const embed = async (t) => Array.from((await ex(t, { pooling: "mean", normalize: true })).data);

for (const [text, expectIn] of [["a squirrel gliding through the sky", ["m36", "m40", "m45", "m41"]], ["rabbit eating an apple", ["m08"]], ["booby traps made of vines in the forest", ["m23", "m25", "m26", "m32"]]]) {
  const r = await search(exec, await embed(text), 5);
  console.log(`\n"${text}"`);
  for (const x of r.rows) console.log(" ", x.id, x.score.toFixed(3), JSON.stringify(x.related));
  assert.ok(r.rows.some((x) => expectIn.includes(x.id)), `none of ${expectIn} in top 5`);
}

const n = await neighbors(exec, "m08");
console.log("\nneighbors m08:", n.rows.map((x) => `${x.id}:${x.rel}`).join(" "));
assert.ok(n.rows.some((x) => x.rel === "NEXT") && n.rows.some((x) => x.rel === "SIMILAR") && n.rows.some((x) => x.rel === "SHARES"));

for (const [name, p] of [["get_moment", { id: "m08" }], ["moments_with", { name: "Frank" }], ["scene_moments", { scene: "payback" }]]) {
  const r = await exec(AGENT_TOOLS[name], p);
  assert.ok(!r.error && r.rows.length, `${name}: ${r.error}`);
  console.log(name, "rows:", r.rows.length);
}
// agent safety: Relate must refuse writes under the readOnly access mode
const w = JSON.parse(db.execute("CREATE (:Injected {x: 1})", null, { readOnly: true }));
assert.ok(w.error, "readOnly write should be refused");
console.log("readOnly write refused:", w.error.slice(0, 80));
assert.equal((await exec("MATCH (n:Injected) RETURN count(n) AS c")).rows[0].c, 0);
// agent tools take parameters only: a hostile "name" is data, never Cypher
const evil = await exec(AGENT_TOOLS.moments_with, { name: "x'}) DETACH DELETE (m) //" });
assert.ok(!evil.error && evil.rows.length === 0);
assert.equal((await exec("MATCH (m:Moment) RETURN count(m) AS c")).rows[0].c, g.moments.length);
console.log("\nOK");
