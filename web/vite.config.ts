import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));

// `--mode demo` builds the static, read-only demo that GitHub Pages serves from /buildguide/.
export default defineConfig(({ mode }) => ({
  root,
  base: mode === "demo" ? "/buildguide/" : "/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        // Keep the browser's Host header: the server compares it with Origin.
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: mode === "demo" ? "dist-demo" : "dist",
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
}));
