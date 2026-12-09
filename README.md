# Moment Graph

A browser-only explorer for **video moments**, built on [Relate](https://relatedb.ai) (Relate by Neo4j) and its WebAssembly build, `@relate/relate-wasm`.

Pick a moment and the video jumps there while the graph shows what it connects to. Type a sentence and **one Cypher query** finds the nearest moments by vector similarity *and* walks the graph to related moments — all inside your browser tab. **No server. No API key.**

> Built for the *Relate by Neo4j* hackathon. The demo film is Blender Foundation's *Big Buck Bunny* (CC BY 3.0).

## What you can do

- **Play the film and watch the graph follow along.** The timeline is cut into 46 moments, colored by scene.
- **Click any moment** (timeline, graph node, or search result) to jump the video and see its connected moments: `NEXT` (timeline), `SIMILAR` (embedding neighbours) and `SHARES` (same character/object).
- **Search by meaning**, e.g. *"a squirrel gliding through the sky"*. Toggle **Show the query** to see the exact Cypher, its parameters and the engine time.
- **Click a character or object** in the graph to see every moment it appears in.
- **Optional agent** (off by default, bring your own Anthropic key): ask a question and Claude answers by walking existing edges only.

## Quick start

Requires Node 18+.

```bash
git clone https://github.com/abhitorch81/relatemoment
cd relatemoment
npm install
npm run dev        # http://localhost:5173
```

Other commands:

```bash
npm test           # loads the graph into Relate WASM (Node) and checks every query + the read-only guard
npm run build      # static site in dist/ (deployable to any static host; GitHub Pages workflow included)
npm run preview    # serve dist/
```

`npm run dev` / `build` first run `npm run vendor`, which copies the Relate engine and the ONNX Runtime wasm from `node_modules` into `public/` as static files (the [documented](https://relatedb.ai/docs/get-started/browser/) way to serve the engine so a bundler does not rename it).

Everything the demo needs ships in the repo: the video (21 MB), the graph (`public/data/graph.json`), thumbnails, and the 23 MB embedding model used to embed your search text in the browser. Nothing is fetched from a third party at runtime, so the built site also works offline once served.

## How Relate is used

**Relate mode: in memory.** The saved graph is `public/data/graph.json` (regenerate with `npm run build:graph`); on every page load the browser seeds a fresh in-memory Relate database from it, inside a module worker (`src/db/worker.js`). Nothing is written to disk.

**Schema**

```
(:Video)-[:HAS]->(:Moment {id, idx, start, end, caption, embedding: VECTOR<FLOAT32>(384)})
(:Moment)-[:PART_OF]->(:Scene {id, title})
(:Moment)-[:NEXT]->(:Moment)                         timeline
(:Moment)-[:SIMILAR {score}]->(:Moment)              top-3 embedding neighbours (precomputed offline)
(:Moment)-[:FEATURES]->(:Entity {name, kind})        characters, places
(:Moment)-[:SHOWS]->(:Object {name})                 things on screen
CREATE VECTOR INDEX moment_embedding FOR (m:Moment) ON (m.embedding)  -- cosine, 384 dims
```

**The search query** — vector similarity and graph traversal in one statement (`src/db/graph-db.js`):

```cypher
MATCH (m:Moment)
SEARCH m IN (VECTOR INDEX moment_embedding FOR $q LIMIT $k) SCORE AS score
OPTIONAL MATCH (m)-[:FEATURES|SHOWS]->(x)<-[:FEATURES|SHOWS]-(r:Moment)
WHERE r <> m
WITH m, score, r, collect(DISTINCT x.name) AS via
ORDER BY size(via) DESC
WITH m, score,
     collect(CASE WHEN r IS NULL THEN null ELSE {id: r.id, via: via} END) AS rel
RETURN m.id AS id, score, rel[..3] AS related
ORDER BY score DESC
```

`$q` is the 384-d embedding of your text, computed in the browser by the same MiniLM weights used offline. The result is each hit plus the moments connected to it through shared entities, with the entities that connect them.

**Other Relate features used:** `UNWIND` bulk loading with typed `vector()` values; a uniqueness constraint; the graph panel itself is drawn from Relate (`MATCH (a)-[r]->(b) RETURN …`), not from the JSON; the agent runs through Relate's `{ readOnly: true }` access mode.

### The optional agent can only walk existing edges

The model never writes Cypher. It can call five fixed tools (`list_names`, `moments_with`, `scene_moments`, `get_moment`, `walk`); each is a parameterised statement in `AGENT_TOOLS` and runs with `readOnly: true`, so Relate itself refuses writes. `npm test` asserts both that a write is refused and that a hostile argument is treated as data. The API key stays in the tab's memory and is sent only to `api.anthropic.com`. The agent is off until you switch it on.

## How the graph was made (offline)

1. `scripts/fetch-source.sh` — downloads the film from Blender's server, runs ffmpeg scene detection, and re-encodes a small web copy.
2. `scripts/segment.mjs` — merges the 124 raw cuts into 46 moments of at least 7 s.
3. `scripts/keyframes.mjs` — extracts one keyframe per moment (thumbnails + contact sheets).
4. **Annotation** — the film has no dialogue, so there is no transcript. Claude looked at each moment's keyframe and wrote `data/annotations.json`: a caption, the entities (characters/places) and objects visible, and the scene. See *AI used* below.
5. `scripts/build-graph.mjs` (`npm run build:graph`) — embeds each moment with MiniLM-L6 (caption + entity descriptions, so “squirrel” finds Frank), computes `SIMILAR` edges, writes `public/data/graph.json`.

`npm run preprocess` re-runs steps 1–3; `data/annotations.json` is the committed, hand-reviewable result of step 4, and `npm run build:graph` regenerates the graph from it.

## Tools and AI used

- **Relate / `@relate/relate-wasm` 1.6.0** — the graph database and vector index (Apache-2.0).
- **Claude Code (Claude Sonnet 5.5)** — wrote the application code, the preprocessing scripts and this README, and **annotated the video**: it viewed one keyframe per moment and wrote the captions, entities and objects. Those annotations are model-generated from a single frame per moment: they can miss events between keyframes, and character names (Frank, Rinky, Gimera) come from the film's public credits, not from the video. Treat them as a good first pass, not ground truth.
- **`all-MiniLM-L6-v2`** (via `Xenova/all-MiniLM-L6-v2`, ONNX, quantized) with **Transformers.js** and **ONNX Runtime Web** — sentence embeddings, run offline in Node for the graph and in the browser for search.
- **ffmpeg** — scene detection, keyframes, video re-encode.
- **Vite** and **d3-force** — build tooling and graph layout.
- **Optional agent**: if you enable it and supply your own key, it calls the Anthropic Messages API (default `claude-haiku-5-5`). Nothing is sent anywhere unless you do this.

## Credits and licenses

- Code: Apache-2.0 (see `LICENSE`).
- Video: *Big Buck Bunny* © 2008 Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), https://peach.blender.org. The shipped copy is re-encoded (smaller, lower bitrate) from Blender's 640×360 release.
- Model: `sentence-transformers/all-MiniLM-L6-v2` (Apache-2.0), ONNX conversion by Xenova.

## Known limits

- One film, 46 moments: the point is the pattern (moments + entities + vectors in one graph), not scale.
- The embedding model is English-only and small; search is meaning-based but not perfect (the top hit for *rabbit eating an apple* can be the moment with the apple scraps rather than the bite).
- First search loads the 23 MB model plus a 14 MB runtime (cached afterwards).
- Tested only in a Chromium-based browser (the Claude desktop app's in-app browser); other browsers are untried.

## Demo video

Watch the demo (under 2 minutes): https://youtu.be/TvhSppIaqt8

Live app: https://abhitorch81.github.io/relatemoment/
