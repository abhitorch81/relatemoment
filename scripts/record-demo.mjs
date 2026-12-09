// Records the 2-minute demo: drives the built app in system Chrome (Playwright), narrates with macOS `say`,
// and muxes to demo-output/moment-graph-demo.mp4.   Run: npm run build && npm run record-demo
// Needs: macOS (`say`), Google Chrome, ffmpeg.
import { chromium } from "playwright-core";
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, rmSync, readdirSync, renameSync } from "node:fs";

const OUT = "demo-output", PORT = 5191, URL = `http://localhost:${PORT}/`;
const VOICE = process.env.VOICE || "Samantha", RATE = process.env.RATE || "170";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// narration lines, one per step (kept short: the whole video must stay under 2:00)
const NARR = [
  "This is Moment Graph, my entry for the Relate by Neo4j hackathon. It turns a video into a graph you can search by meaning, entirely in your browser, on Relate's WebAssembly build. No server, no API key.",
  "The film is Big Buck Bunny, cut into forty six moments. Each is a node with an embedding, linked to the characters and objects on screen, and to its neighbours in time and meaning.",
  "Click a moment, and the video jumps there. Relate returns what it connects to: timeline neighbours, the nearest moments by embedding, and moments that share the same characters or objects.",
  "Click a character, like Frank, and the graph walks every edge to show where he appears.",
  "Now search by meaning. I'll type: a squirrel gliding through the sky. The text is embedded in the browser, then a single Cypher query does the rest.",
  "Here is the heart of it. SEARCH finds the nearest moments by vector similarity, and the same statement traverses edges to related moments. Vector search and graph traversal in one Relate query, in about ten milliseconds.",
  "The top hit is Frank gliding through the sky, with related moments and the entities that connect them.",
  "There's also an optional agent, off by default, bring your own key. It can only call fixed read-only tools that walk existing edges, and Relate refuses any write.",
  "Tools and services used. Relate's WebAssembly database for the graph and vector index. Mini L M embeddings, run locally with Transformers J S. ffmpeg for scene detection. And Claude, to annotate the keyframes. The optional agent uses the Anthropic API only with your own key.",
  "Moment Graph. Open source on GitHub, tagged relate, and live on GitHub Pages.",
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT + "/audio", { recursive: true });
// Voice: Kokoro neural TTS if KOKORO_PY (python with kokoro-onnx) and KOKORO_DIR (model files) are set,
// otherwise the robotic built-in macOS `say`. See scripts/tts-kokoro.py.
const KOKORO = process.env.KOKORO_PY && process.env.KOKORO_DIR;
const EXT = KOKORO ? "wav" : "aiff";
if (KOKORO) {
  execFileSync(process.env.KOKORO_PY, ["-I", "scripts/tts-kokoro.py", OUT + "/audio", process.env.KOKORO_VOICE || "af_heart", process.env.KOKORO_SPEED || "1.0"],
    { input: JSON.stringify(NARR), stdio: ["pipe", "inherit", "inherit"] });
}
const dur = NARR.map((t, i) => {
  const f = `${OUT}/audio/n${i}.${EXT}`;
  if (!KOKORO) execFileSync("say", ["-v", VOICE, "-r", RATE, "-o", f, t]);
  return parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
});
console.log("narration seconds:", dur.map((d) => d.toFixed(1)).join(" "), "total", dur.reduce((a, b) => a + b, 0).toFixed(1));

const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { stdio: "ignore" });
for (let i = 0; i < 30; i++) { try { if ((await fetch(URL)).ok) break; } catch {} await sleep(500); }

const cursorScript = () => {
  addEventListener("DOMContentLoaded", () => {
    const c = document.createElement("div");
    c.style.cssText = "position:fixed;z-index:99999;pointer-events:none;width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,.9);border:3px solid #ff4d6d;transform:translate(-50%,-50%);transition:transform .12s;left:-50px;top:-50px";
    document.body.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
    addEventListener("mousedown", () => { c.style.transform = "translate(-50%,-50%) scale(.6)"; }, true);
    addEventListener("mouseup", () => { c.style.transform = "translate(-50%,-50%) scale(1)"; }, true);
  });
};

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: OUT + "/raw", size: { width: 1280, height: 800 } } });
await ctx.addInitScript(cursorScript);
const tCtx = Date.now(); // the recording starts when the page is created
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("pageerror:", e.message));

// warm-up (not narrated, trimmed off): load the page and run one search so the model is cached
await page.goto(URL);
await page.waitForSelector("#status.ready", { timeout: 60000 });
await page.fill("#q", "warm up");
await page.click("#search button");
await page.waitForSelector(".item", { timeout: 180000 });
await page.reload();
await page.waitForSelector("#status.ready", { timeout: 60000 });
await page.evaluate(() => { const v = document.querySelector("#video"); v.muted = true; });
await page.waitForFunction(() => document.querySelector("#video").readyState >= 1);
await page.mouse.move(640, 400);
await sleep(800);
const offset = (Date.now() - tCtx) / 1000;

const glide = async (loc) => {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 28 });
  await sleep(250);
};
const clickOn = async (loc) => { await glide(loc); await page.mouse.down(); await sleep(80); await page.mouse.up(); };

const card = (html) => page.evaluate((h) => {
  let el = document.getElementById("endcard");
  if (!el) { el = document.createElement("div"); el.id = "endcard"; document.body.appendChild(el); }
  el.style.cssText = "position:fixed;inset:0;z-index:99990;background:#0b0f17;color:#e8edf5;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font:20px/1.6 ui-sans-serif,system-ui,sans-serif;padding:40px";
  el.innerHTML = `<style>#endcard h1{font-size:64px;margin:8px 0}#endcard h2{font-size:38px;margin:0 0 18px}#endcard ul{text-align:left;list-style:none;padding:0;max-width:900px}#endcard li{margin:10px 0;font-size:22px}#endcard code{color:#7cc4ff;font-size:24px}</style>` + h;
}, html);

const steps = [
  async () => { await page.evaluate(() => { const v = document.querySelector("#video"); v.currentTime = 248; v.play(); }); await sleep(1500); },
  async () => { await clickOn(page.locator('.seg[data-id="m23"]')); await sleep(1500); await glide(page.locator("#graph")); },
  async () => { await page.evaluate(() => document.querySelector("#video").pause()); await clickOn(page.locator('.seg[data-id="m36"]')); await sleep(2500); await glide(page.locator("#connected")); },
  async () => { await clickOn(page.locator('#sel-head [data-name="Frank"]')); await sleep(1200); await glide(page.locator("#graph")); },
  async () => { await clickOn(page.locator("#q")); await page.keyboard.type("a squirrel gliding through the sky", { delay: 55 }); await sleep(300); await page.keyboard.press("Enter"); await page.waitForSelector(".item"); },
  async () => { await clickOn(page.locator("#toggle-query")); await sleep(500); await page.locator("#query-panel").scrollIntoViewIfNeeded(); },
  async () => { await page.evaluate(() => scrollTo({ top: 0, behavior: "smooth" })); await sleep(700); await clickOn(page.locator(".item").first()); await sleep(1500); await glide(page.locator("#graph")); },
  async () => { await page.locator("#agent-card summary").scrollIntoViewIfNeeded(); await clickOn(page.locator("#agent-card summary")); await sleep(500); await glide(page.locator("#agent-on")); },
  async () => { await page.evaluate(() => scrollTo({ top: 0 })); await sleep(300); await card(`<h2>Tools &amp; services used</h2><ul>
      <li><b>Relate</b> (<code>@relate/relate-wasm</code>) — graph database + vector index, in the browser</li>
      <li><b>MiniLM-L6</b> sentence embeddings via <b>Transformers.js</b> / ONNX Runtime Web — local</li>
      <li><b>ffmpeg</b> — scene detection, keyframes, video encode</li>
      <li><b>Claude</b> — annotated the video keyframes (AI used)</li>
      <li><b>Anthropic API</b> — optional agent, only with your own key</li>
      <li><b>Big Buck Bunny</b> © Blender Foundation, CC BY 3.0</li></ul>`); },
  async () => { await card(`<div style="font-size:15px;letter-spacing:.2em;color:#ff4d6d">RELATE BY NEO4J HACKATHON</div><h1>Moment Graph</h1>
      <p>Vector similarity + graph traversal in one Cypher query,<br>running entirely in the browser.</p>
      <p><code>github.com/abhitorch81/relatemoment</code></p><p><code>abhitorch81.github.io/relatemoment</code></p>`); },
];

const starts = [];
const t0 = Date.now();
for (let i = 0; i < steps.length; i++) {
  const s = (Date.now() - t0) / 1000;
  starts.push(s);
  const stepEnd = s + dur[i] + 0.8;
  await steps[i]();
  const left = stepEnd - (Date.now() - t0) / 1000;
  if (left > 0) await sleep(left * 1000);
}
const total = (Date.now() - t0) / 1000;
console.log("step starts:", starts.map((x) => x.toFixed(1)).join(" "), "total", total.toFixed(1));
await ctx.close(); await browser.close(); server.kill();

const raw = readdirSync(OUT + "/raw").find((f) => f.endsWith(".webm"));
renameSync(`${OUT}/raw/${raw}`, `${OUT}/raw.webm`);
const inputs = NARR.flatMap((_, i) => ["-i", `${OUT}/audio/n${i}.${EXT}`]);
const delays = NARR.map((_, i) => `[${i + 1}:a]adelay=${Math.round(starts[i] * 1000)}|${Math.round(starts[i] * 1000)}[a${i}]`).join(";");
const mix = NARR.map((_, i) => `[a${i}]`).join("") + `amix=inputs=${NARR.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]`;
execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", offset.toFixed(2), "-i", `${OUT}/raw.webm`, ...inputs,
  "-filter_complex", `${delays};${mix}`, "-map", "0:v", "-map", "[aout]", "-t", total.toFixed(2),
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-r", "30", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
  `${OUT}/moment-graph-demo.mp4`], { stdio: "inherit" });
console.log("wrote", `${OUT}/moment-graph-demo.mp4`, "length", total.toFixed(1), "s");
