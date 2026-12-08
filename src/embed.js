// Query embedding in the browser: the same MiniLM weights used offline, served from
// public/models/ and run with ONNX Runtime Web (wasm). Lazy: loaded on first search.
let extractor;

export async function loadEmbedder(onStatus = () => {}) {
  if (extractor) return extractor;
  onStatus("loading embedding model (23 MB, cached after first load)…");
  const { pipeline, env } = await import("@huggingface/transformers");
  const base = new URL(import.meta.env.BASE_URL, document.baseURI).href;
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  // Must be a path, not an absolute http(s) URL: transformers.js only treats non-URL paths as
  // "local" when checking that tokenizer files exist (get_file_metadata), so a full URL
  // makes it conclude the tokenizer is missing.
  env.localModelPath = new URL("models/", base).pathname;
  env.useBrowserCache = true;
  // plain CPU build (14 MB) instead of the default asyncify build (27 MB)
  env.backends.onnx.wasm.wasmPaths = { mjs: base + "ort/ort-wasm-simd-threaded.mjs", wasm: base + "ort/ort-wasm-simd-threaded.wasm" };
  env.backends.onnx.wasm.numThreads = 1; // no cross-origin isolation required
  extractor = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8", device: "wasm" });
  onStatus("");
  return extractor;
}

export async function embedText(text, onStatus) {
  const ex = await loadEmbedder(onStatus);
  const out = await ex(text, { pooling: "mean", normalize: true });
  return Array.from(out.data);
}
