// Build the standalone classroom backup from the actual demo adapters.
// Keep all server code and private settings out of the browser artifact.
import { build } from "vite";
import { buildCatalog } from "../../frontend/catalog-build.ts";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../backend/src/app.ts";
import { loadConfig } from "../../backend/src/config.ts";

const { app, close } = createApp(loadConfig({ APP_MODE: "demo" }));
const { body: health } = await request(app).get("/api/health").expect(200);
const questions = [...health.examples, ...health.specialExamples];
const answers = [];
for (const question of [...questions, "Outside the sample catalog"]) {
  const { body: r } = await request(app)
    .post("/api/query")
    .send({ question })
    .expect(200);
  answers.push({ ...r, elapsedMs: 0 });
}
await close();
assert.deepEqual(
  answers.map((r) => r.status),
  [
    ...Array(5).fill("success"),
    "empty",
    "clarification_required",
    "unsupported",
  ],
);

const output = await build({
  mode: "offline",
  publicDir: false,
  envFile: false,
  define: {
    __OFFLINE_DEMO__: JSON.stringify({
      health,
      questions,
      answers,
      listings: buildCatalog(),
    }),
  },
  build: {
    write: false,
    assetsInlineLimit: Infinity,
    cssCodeSplit: false,
    rollupOptions: {
      input: resolve("scripts/phase8/offline-entry.tsx"),
      output: { format: "iife", inlineDynamicImports: true },
    },
  },
});
const files = output.output;
assert.equal(files.length, 2);
const js = files.find((f) => f.type === "chunk").code;
const css = files.find((f) => f.fileName.endsWith(".css")).source;
assert(!/api\.openai\.com|OPENAI_API_KEY|NEO4J_PASSWORD/.test(js));
const html = readFileSync("frontend/index.html", "utf8")
  .replace(/<link rel="icon"[^>]+>/, '<link rel="icon" href="data:,">')
  .replace(
    "<title>GraphQuery · Product search</title>",
    () => `<title>GraphQuery · Offline Demo</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<style>${css}</style>`,
  )
  .replace(
    /<script type="module"[^>]*><\/script>/,
    () => "<script>" + js.replace(/<\/script/gi, "<\\/script") + "</script>",
  );
assert(!html.includes('src="/src/main.tsx"'));
mkdirSync("output/offline", { recursive: true });
writeFileSync("output/offline/GraphQuery.html", html);
console.log(
  "Saved output/offline/GraphQuery.html with five searches, two special examples and no remote resources.",
);
