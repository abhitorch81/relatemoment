// Copy the Relate engine and the ONNX runtime wasm next to the app as static files
// (a bundler must not rename them; see https://relatedb.ai/docs/get-started/browser/).
import { cpSync, mkdirSync } from "node:fs";
const rel = "node_modules/@relate/relate-wasm/", ort = "node_modules/onnxruntime-web/dist/";
mkdirSync("public/relate", { recursive: true });
mkdirSync("public/ort", { recursive: true });
for (const f of ["relate.js", "relate_bg.wasm", "trap.js"]) cpSync(rel + f, "public/relate/" + f);
cpSync(rel + "snippets", "public/relate/snippets", { recursive: true });
for (const f of ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) cpSync(ort + f, "public/ort/" + f);
console.log("vendored relate + ort into public/");
