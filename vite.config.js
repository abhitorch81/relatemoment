import { defineConfig } from "vite";
export default defineConfig({
  base: "./", // relative URLs so the build works on GitHub Pages under /<repo>/
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@huggingface/transformers"] },
});
