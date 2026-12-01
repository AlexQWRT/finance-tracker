import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Single-file build (`npm run build:single`): inlines all JS/CSS/assets into one
// index.html that can be opened directly from disk (no server, no service worker).
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  define: {
    // Marks this build as the standalone single-file bundle so the router uses
    // hash-based navigation (works when opened from disk via `file://`).
    "import.meta.env.VITE_SINGLE_FILE": JSON.stringify("true"),
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    outDir: "dist-single",
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 100000000,
    cssCodeSplit: false,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
