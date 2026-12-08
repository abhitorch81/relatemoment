# 2-minute demo script

Target: ≤ 2:00. Record the browser tab at 1280×800 or larger, mic on.

| Time | On screen | Say |
|---|---|---|
| 0:00 | Page loaded, status pill reads "Relate ready · 46 moments, 348 edges" | "Moment Graph turns a video into a graph you can search by meaning. It runs entirely in the browser on Relate's WebAssembly build — no server, no API key." |
| 0:12 | Play the film for a few seconds; the graph highlights follow the playhead | "The film is cut into 46 moments. Each is a node with a vector embedding, linked to the characters and objects it shows, and to its neighbours in time and in meaning." |
| 0:30 | Click a graph node (e.g. Frank); matching timeline segments light up | "Clicking a character walks the graph: here's every moment Frank appears in." |
| 0:42 | Click a moment in the timeline; the video jumps; the *Connected* panel lists NEXT / SIMILAR / SHARES | "Click a moment and the video jumps there. Relate returns what it connects to: the timeline neighbours, the nearest moments by embedding, and moments that share the same entities." |
| 1:00 | Type **a squirrel gliding through the sky** → Search | "Now search by meaning. The text is embedded in the browser, then one Cypher query does the rest." |
| 1:12 | Click **Show the query** | "This single statement uses Relate's SEARCH clause for vector similarity, then traverses FEATURES and SHOWS edges to related moments. About ten milliseconds in WebAssembly." |
| 1:35 | Click the top result; video jumps to Frank gliding | "Top hit: Frank gliding, with related moments and the entities that connect them." |
| 1:45 | Scroll to the *Agent* panel (collapsed, off) | "There's also an optional agent, off by default and bring-your-own-key. It can only call fixed read-only tools that walk existing edges; Relate refuses writes." |
| 1:55 | Title card with the repo URL | "Moment Graph — open source, on GitHub." |

Tips: use the example chips under the search box to avoid typing; do one dry run so the 23 MB model is cached and the first search is instant.
