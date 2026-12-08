// Relate schema, loader and queries. Environment-agnostic: every function takes
// `exec(statement, params) -> envelope`, so the same code runs in the browser
// worker and in the Node test (scripts/test-db.mjs).

export const DIM = 384;

// ---- Cypher shown in the "show the query" panel (kept as plain strings) ----

/** One statement: vector similarity (SEARCH) + graph traversal (shared entities/objects). */
export const SEARCH_QUERY = `// 1) vector similarity: top-k moments nearest to the query embedding
MATCH (m:Moment)
SEARCH m IN (VECTOR INDEX moment_embedding FOR $q LIMIT $k) SCORE AS score
// 2) graph traversal: other moments that share an entity or object with each hit
OPTIONAL MATCH (m)-[:FEATURES|SHOWS]->(x)<-[:FEATURES|SHOWS]-(r:Moment)
WHERE r <> m
WITH m, score, r, collect(DISTINCT x.name) AS via
ORDER BY size(via) DESC
WITH m, score,
     collect(CASE WHEN r IS NULL THEN null ELSE {id: r.id, via: via} END) AS rel
RETURN m.id AS id, score, rel[..3] AS related
ORDER BY score DESC`;

/** Connected moments for the clicked one: timeline, embedding neighbours, shared entities. */
export const NEIGHBOR_QUERY = `MATCH (m:Moment {id: $id})-[:NEXT]-(n:Moment)
RETURN n.id AS id, 'NEXT' AS rel, [] AS via, 1.0 AS weight
UNION ALL
MATCH (m:Moment {id: $id})-[s:SIMILAR]-(n:Moment)
RETURN n.id AS id, 'SIMILAR' AS rel, [] AS via, s.score AS weight
UNION ALL
MATCH (m:Moment {id: $id})-[:FEATURES|SHOWS]->(x)<-[:FEATURES|SHOWS]-(n:Moment)
WHERE n <> m
RETURN n.id AS id, 'SHARES' AS rel, collect(x.name) AS via, toFloat(count(x)) AS weight`;

/** Everything the graph panel draws, read back out of Relate. */
export const EDGES_QUERY = `MATCH (a:Moment)-[r:NEXT|SIMILAR|FEATURES|SHOWS|PART_OF]->(b)
RETURN a.id AS a, coalesce(b.id, b.name) AS b, type(r) AS rel, labels(b)[0] AS bLabel, r.score AS score`;

/** The only read paths the optional agent may take: fixed, parameterised edge walks. */
export const AGENT_TOOLS = {
  list_names: `MATCH (n) WHERE n:Entity OR n:Object
RETURN labels(n)[0] AS label, n.name AS name, n.kind AS kind ORDER BY label, name`,
  get_moment: `MATCH (m:Moment {id: $id})-[:PART_OF]->(s:Scene)
OPTIONAL MATCH (m)-[:FEATURES]->(e:Entity)
OPTIONAL MATCH (m)-[:SHOWS]->(o:Object)
RETURN m.id AS id, m.start AS start, m.end AS end, m.caption AS caption, s.title AS scene,
       collect(DISTINCT e.name) AS entities, collect(DISTINCT o.name) AS objects`,
  walk: NEIGHBOR_QUERY,
  moments_with: `MATCH (x {name: $name})<-[:FEATURES|SHOWS]-(m:Moment)
RETURN m.id AS id, m.start AS start, m.caption AS caption ORDER BY m.start`,
  scene_moments: `MATCH (m:Moment)-[:PART_OF]->(s:Scene)
WHERE toLower(s.title) CONTAINS toLower($scene)
RETURN m.id AS id, m.start AS start, m.caption AS caption ORDER BY m.start`,
};

// ---- loader ----

const run = async (exec, q, p) => {
  const env = await exec(q, p);
  if (env.error) throw new Error(`${env.error}\n--- statement ---\n${q}`);
  return env;
};

export async function loadGraph(exec, g) {
  await run(exec, `CREATE VECTOR INDEX moment_embedding IF NOT EXISTS
FOR (m:Moment) ON (m.embedding)
OPTIONS {indexConfig: {\`vector.dimensions\`: ${DIM}, \`vector.similarity_function\`: 'cosine'}}`);
  await run(exec, `CREATE CONSTRAINT moment_id IF NOT EXISTS FOR (m:Moment) REQUIRE m.id IS UNIQUE`);

  await run(exec, `CREATE (:Video {id: $v.id, title: $v.title, license: $v.license, credit: $v.credit})`, { v: g.video });
  await run(exec, `UNWIND $rows AS r CREATE (:Scene {id: r.id, title: r.title})`, { rows: g.scenes });
  await run(exec, `UNWIND $rows AS r CREATE (:Entity {name: r.name, kind: r.kind})`, { rows: g.entities });
  await run(exec, `UNWIND $rows AS n CREATE (:Object {name: n})`, { rows: g.objects });

  const rows = g.moments.map((m) => ({ id: m.id, idx: m.idx, start: m.start, end: m.end, caption: m.caption, scene: m.scene, e: m.embedding }));
  await run(exec, `UNWIND $rows AS r
CREATE (m:Moment {id: r.id, idx: r.idx, start: r.start, end: r.end, caption: r.caption,
                  embedding: vector(r.e, ${DIM}, FLOAT32)})
WITH m, r MATCH (s:Scene {id: r.scene}) CREATE (m)-[:PART_OF]->(s)`, { rows });
  await run(exec, `MATCH (a:Moment), (b:Moment) WHERE b.idx = a.idx + 1 CREATE (a)-[:NEXT]->(b)`);
  await run(exec, `UNWIND $rows AS r UNWIND r.entities AS n
MATCH (m:Moment {id: r.id}), (x:Entity {name: n}) CREATE (m)-[:FEATURES]->(x)`,
    { rows: g.moments.map((m) => ({ id: m.id, entities: m.entities })) });
  await run(exec, `UNWIND $rows AS r UNWIND r.objects AS n
MATCH (m:Moment {id: r.id}), (x:Object {name: n}) CREATE (m)-[:SHOWS]->(x)`,
    { rows: g.moments.map((m) => ({ id: m.id, objects: m.objects })) });
  await run(exec, `UNWIND $rows AS r
MATCH (a:Moment {id: r.a}), (b:Moment {id: r.b}) CREATE (a)-[:SIMILAR {score: r.score}]->(b)`, { rows: g.similar });
  await run(exec, `MATCH (v:Video), (m:Moment) CREATE (v)-[:HAS]->(m)`);
}

export const search = (exec, q, k = 5) => run(exec, SEARCH_QUERY, { q, k });
export const neighbors = (exec, id) => run(exec, NEIGHBOR_QUERY, { id });
export const edges = (exec) => run(exec, EDGES_QUERY);
