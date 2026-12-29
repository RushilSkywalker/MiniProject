import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const site = "https://miniproject-one-pink.vercel.app";

// A classroom link uses a slow shared connection. Only offload versioned
// public UI assets when the deployed bytes match the local build exactly.
// The query and the tester code always stay on the presentation origin.
export async function presentationPage() {
  const html = readFileSync("dist/client/index.html", "utf8");
  const files = Array.from(
    html.matchAll(/(src|href)="(\/assets\/index-[\w-]+\.(?:js|css))"/g),
  );
  if (files.length !== 2) return;
  const digest = (file: Buffer) =>
    "sha384-" + createHash("sha384").update(file).digest("base64");
  try {
    const assets = await Promise.all(
      files.map(async ([tag, attr, path]) => {
        const local = readFileSync("dist/client" + path);
        const hash = digest(local);
        const response = await fetch(site + path, {
          redirect: "error",
          signal: AbortSignal.timeout(8000),
        });
        if (
          !response.ok ||
          response.headers.get("access-control-allow-origin") !== "*" ||
          hash !== digest(Buffer.from(await response.arrayBuffer()))
        )
          throw Error("Asset mismatch");
        return {
          tag,
          replacement: attr + '="' + site + path + '" integrity="' + hash + '"',
        };
      }),
    );
    let result = html.replace(
      '<link rel="icon" type="image/svg+xml" href="/favicon.svg"/>',
      '<link rel="icon" href="data:,">',
    );
    for (const asset of assets)
      result = result.replace(asset.tag, asset.replacement);
    return {
      html: result,
      policy:
        "default-src 'self'; script-src " +
        site +
        "; style-src " +
        site +
        "; font-src " +
        site +
        "; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    };
  } catch {
    return undefined;
  }
}
