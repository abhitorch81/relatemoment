// Vite emits ORT's default 27 MB asyncify wasm because transformers.js references it, but we point
// ORT at the 14 MB plain build in public/ort/ (src/embed.js), so the emitted copy is dead weight.
import { readdirSync, rmSync } from "node:fs";
for (const f of readdirSync("dist/assets")) if (f.endsWith(".wasm")) { rmSync("dist/assets/" + f); console.log("removed unused", f); }
