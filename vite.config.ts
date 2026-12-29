import { createHash } from "node:crypto";
import { buildCatalog } from "./frontend/catalog-build";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Keep the snapshot cacheable independently of the application code. The
// single-file backup embeds the same listings instead of making a request.
function catalogPlugin(): Plugin {
  const data = JSON.stringify(buildCatalog());
  const version = createHash("sha256").update(data).digest("hex").slice(0, 12);
  const fileName = `assets/catalog-${version}.json`;
  return {
    name: "shopping-catalog",
    config() {
      return { define: { __CATALOG_URL__: JSON.stringify("/" + fileName) } };
    },
    configureServer(server) {
      server.middlewares.use("/" + fileName, (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(data);
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName, source: data });
    },
  };
}
export default defineConfig(({ mode }) => ({
  root: "frontend",
  plugins: [react(), tailwindcss(), mode !== "offline" && catalogPlugin()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:3001" },
  },
  build: { assetsInlineLimit: 0, outDir: "../dist/client", emptyOutDir: true },
}));
