// Builds demo-output/thumbnail.png (1280x720) from real screenshots of the built app.
// Run: npm run build && node scripts/make-thumbnail.mjs     Needs Google Chrome.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const PORT = 5192, URL = `http://localhost:${PORT}/`, OUT = "demo-output";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { stdio: "ignore" });
for (let i = 0; i < 30; i++) { try { if ((await fetch(URL)).ok) break; } catch {} await sleep(500); }
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await page.goto(URL);
  await page.waitForSelector("#status.ready", { timeout: 60000 });
  await page.fill("#q", "a squirrel gliding through the sky");
  await page.click("#search button");
  await page.waitForSelector(".item", { timeout: 180000 });
  await page.evaluate(() => { const v = document.querySelector("#video"); v.muted = true; v.currentTime = 400; });
  await sleep(2500); // let the seek land and the frame decode
  const shot = async (sel) => "data:image/png;base64," + (await page.locator(sel).first().screenshot()).toString("base64");
  const graph = await shot("#graph"), video = await shot("#video"), card = await shot(".item");

  const html = `<!doctype html><meta charset=utf-8><style>
  *{box-sizing:border-box;margin:0} body{width:1280px;height:720px;overflow:hidden;position:relative;color:#e8edf5;
    font:16px ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
    background:radial-gradient(900px 600px at 85% 20%,#2a2f66 0,transparent 60%),radial-gradient(700px 500px at 0% 100%,#4a1d3a 0,transparent 60%),#0b0f17}
  .left{position:absolute;left:64px;top:92px;width:610px}
  .tag{font-size:20px;letter-spacing:.22em;font-weight:700;color:#ff4d6d}
  h1{font-size:92px;line-height:1.0;font-weight:800;letter-spacing:-.02em;margin:18px 0 22px}
  h1 span{background:linear-gradient(90deg,#7cc4ff,#c29bff);-webkit-background-clip:text;color:transparent}
  .sub{font-size:31px;line-height:1.3;color:#cfd8e8;margin-bottom:30px}
  .sub b{color:#fff}
  .chips{display:flex;gap:12px;flex-wrap:wrap}
  .chip{font-size:21px;font-weight:600;padding:9px 18px;border-radius:99px;background:#1b2440;border:1px solid #34426b;color:#e8edf5}
  .chip.g{background:#0f3a2c;border-color:#1f7a5a;color:#6ee7b7}
  .shot{position:absolute;border-radius:16px;border:2px solid #34426b;box-shadow:0 24px 60px rgba(0,0,0,.55);overflow:hidden;background:#0a0d14}
  .shot img{display:block;width:100%}
  .g1{left:650px;top:60px;width:580px;transform:rotate(2deg)}
  .v1{left:610px;top:380px;width:360px;transform:rotate(-3deg);border-color:#ff4d6d}
  .c1{left:760px;top:530px;width:470px;transform:rotate(1.2deg)}
  .logo{position:absolute;left:64px;bottom:44px;font-size:26px;font-weight:700}
  .logo i{color:#ff4d6d;font-style:normal}
  </style>
  <div class=left>
    <div class=tag>RELATE BY NEO4J HACKATHON</div>
    <h1>Search video<br>by <span>meaning</span></h1>
    <div class=sub><b>Vector search + graph traversal</b><br>in one Cypher query</div>
    <div class=chips><span class=chip>100% in the browser</span><span class="chip g">no server</span><span class="chip g">no API key</span></div>
  </div>
  <div class="shot g1"><img src="${graph}"></div>
  <div class="shot v1"><img src="${video}"></div>
  <div class="shot c1"><img src="${card}"></div>
  <div class=logo><i>◈</i> Moment Graph</div>`;
  const tp = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await tp.setContent(html);
  await sleep(300);
  await tp.screenshot({ path: `${OUT}/thumbnail.png` });
  console.log("wrote", `${OUT}/thumbnail.png`);
} finally { await browser.close(); server.kill(); }
