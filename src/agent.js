// Optional, off-by-default, bring-your-own-key agent.
// Safety model: the model never writes Cypher. It can only call the fixed tools below, each a
// parameterised edge walk (src/db/graph-db.js AGENT_TOOLS), executed with Relate's { readOnly: true }.
// The key lives in memory only and is sent only to api.anthropic.com.
import { AGENT_TOOLS } from "./db/graph-db.js";

export const DEFAULT_MODEL = "claude-haiku-5-5";

const TOOLS = [
  { name: "list_names", description: "List every entity (characters, places) and object name in the graph. Use this to find starting points.", input_schema: { type: "object", properties: {} } },
  { name: "moments_with", description: "Walk the FEATURES/SHOWS edges backwards: all moments that feature an entity or show an object by exact name.", input_schema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
  { name: "scene_moments", description: "Walk PART_OF edges: moments in the scene whose title contains the text.", input_schema: { type: "object", properties: { scene: { type: "string" } }, required: ["scene"] } },
  { name: "get_moment", description: "Details of one moment id (e.g. m08): time range, caption, scene, entities, objects.", input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "walk", description: "Follow edges from a moment: NEXT (timeline), SIMILAR (embedding neighbours) and SHARES (shared entities/objects).", input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
];

const SYSTEM = `You answer questions about the short film "Big Buck Bunny" using ONLY a graph of its moments.
You cannot see the video and you cannot write queries. Use the tools, which walk existing edges, to find evidence.
Rules: cite moment ids and start times (seconds) for every claim; if the graph does not contain the answer, say so.
Finish with a last line exactly like: MOMENTS: m01,m02 (the ids that support your answer).`;

export async function runAgent({ apiKey, model = DEFAULT_MODEL, question, exec, onEvent, maxSteps = 8 }) {
  const messages = [{ role: "user", content: question }];
  const visited = [];
  for (let step = 0; step < maxSteps; step++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model, max_tokens: 1024, system: SYSTEM, tools: TOOLS, messages }),
    });
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const msg = await res.json();
    messages.push({ role: "assistant", content: msg.content });
    const uses = msg.content.filter((b) => b.type === "tool_use");
    if (msg.stop_reason !== "tool_use" || !uses.length) {
      const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      const ids = (text.match(/MOMENTS:\s*([\w, ]+)/)?.[1] ?? "").split(/[ ,]+/).filter((x) => /^m\d+$/.test(x));
      return { text: text.replace(/\n?MOMENTS:.*$/m, "").trim(), ids, visited };
    }
    const results = [];
    for (const u of uses) {
      const q = AGENT_TOOLS[u.name];
      let out;
      if (!q) out = { error: "unknown tool" };
      else {
        const env = await exec(q, u.input ?? {}, true); // readOnly
        out = env.error ? { error: env.error } : { rows: env.rows.slice(0, 25), truncated: env.rows.length > 25 };
        if (u.input?.id) visited.push(u.input.id);
        for (const r of env.rows ?? []) if (u.name !== "walk" && /^m\d+$/.test(r.id ?? "")) visited.push(r.id);
      }
      onEvent?.({ tool: u.name, input: u.input, rows: out.rows?.length ?? 0, error: out.error, visited: [...visited] });
      results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out) });
    }
    messages.push({ role: "user", content: results });
  }
  return { text: "(stopped: step limit reached)", ids: [], visited };
}
