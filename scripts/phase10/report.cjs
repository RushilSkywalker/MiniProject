// Print the same report and vector charts used in the project documentation.
const fs = require("node:fs");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const m = require("../../docs/phase10/metrics.json");
const d = "docs/phase10/";
const num = (n) => n.toLocaleString("en-US");
const sec = (ms) => (Math.round(ms / 10) / 100).toFixed(2);
const ratios = (o) => o.matched + " / " + o.n;
const green = "#09644e",
  gold = "#b8622c",
  ink = "#162e2b";
function chart(file, title, description, height, body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 ${height}" width="720" height="${height}" role="img" aria-labelledby="title desc">
 <title id="title">${title}</title><desc id="desc">${description}</desc>
 <rect width="720" height="${height}" fill="#fff"/>
 <g font-family="Arial, sans-serif" font-size="15" fill="${ink}">${body}</g></svg>`;
  fs.writeFileSync(d + file + ".svg", svg + "\n");
  return svg;
}
const labels = {
  Basic: "Basic searches",
  Price: "Price and discounts",
  Reviews: "Ratings and reviews",
  Combined: "Combined filters",
  Comparison: "Comparisons",
  Ranking: "Ranked results",
  Aggregates: "Counts and averages",
  Ambiguous: "Clarification",
  Unsupported: "Outside the catalog",
};
const groups = Object.entries(m.groups);
const accuracy = chart(
  "outcomes",
  "Correct outcomes by question type",
  "Green marks correct answers and ochre marks misses. " +
    groups
      .map(([key, g]) => labels[key] + " " + g.matched + " of " + g.n)
      .join(", "),
  286,
  `<text x="0" y="14" font-size="13" fill="#4e6560">Question type</text><text x="190" y="14" font-size="13" fill="#4e6560">Each square represents one question</text><text x="717" y="14" font-size="13" text-anchor="end" fill="#4e6560">Matched / tested</text>` +
    groups
      .map(
        ([key, g], i) =>
          `<g transform="translate(0,${28 + 28.9 * i})"><text y="14">${labels[key]}</text>${Array.from({ length: g.n }, (_, j) => `<rect x="${190 + j * 21}" y="0" width="17" height="17" rx="2" fill="${j < g.matched ? green : gold}"/>`).join("")}<text x="717" text-anchor="end" y="14" font-weight="bold">${ratios(g)}</text></g>`,
      )
      .join(""),
);
const delays = [
  ["Median", m.workflowMs.median],
  ["Mean", m.workflowMs.mean],
  ["95th percentile", m.workflowMs.p95],
  ["Maximum", m.workflowMs.maximum],
];
const latency = chart(
  "latency",
  "First-pass workflow duration",
  delays.map(([k, v]) => k + " " + v + " ms").join(", "),
  112,
  delays
    .map(
      ([k, v], i) =>
        `<g transform="translate(0,${i * 28 + 4})"><text y="14">${k}</text><rect x="190" y="2" height="13" width="417" rx="2" fill="#e9efec"/><rect x="190" y="2" height="13" width="${(417 * v) / 6000}" rx="2" fill="${i < 2 ? green : "#4c7276"}"/><text x="717" text-anchor="end" y="14" font-weight="bold">${sec(v)} s</text></g>`,
    )
    .join(""),
);
const css = `
@page{size:A4;margin:0}
*{box-sizing:border-box}html,body{margin:0;padding:0}
body{font:10.2pt/1.42 Arial,sans-serif;background:#edf2ef;color:${ink};-webkit-print-color-adjust:exact;print-color-adjust:exact}
article{width:210mm;height:297mm;background:white;padding:14mm 17mm 14mm;position:relative;margin:16px auto;break-after:page}
article:last-child{break-after:auto}
header,footer{display:flex;align-items:center;justify-content:space-between;color:#45605b;font-size:9pt}
header{padding-bottom:9px;border-bottom:2px solid ${green}}
header strong{color:${green};font-size:12pt;letter-spacing:-.3px}
footer{position:absolute;bottom:11mm;left:17mm;right:17mm;padding-top:9px;border-top:1px solid #bfcfca}
h1,h2,p{margin:0}h1{font-size:25pt;line-height:1.1;letter-spacing:-.95pt;margin:17px 0 10px}
h2{font-size:13.2pt;letter-spacing:-.25pt;margin:15px 0 6px;color:${green}}
p{margin-bottom:8px}.intro{font-size:11pt;line-height:1.4;color:#2d4640}
.caption{font-size:9pt;color:#46605b;line-height:1.38;margin-top:7px}
em{font-style:normal;color:#9a461d;font-weight:bold}
.stats{display:flex;gap:22px;border-block:1px solid #c4d5cf;padding:10px 0;margin:14px 0 0}
.stats div{flex:1;font-size:9.2pt;line-height:1.3;color:#3d5851}
.stats strong{display:block;color:${green};font-size:20.5pt;letter-spacing:-.7pt;margin-bottom:3px}
svg{width:100%;height:auto;display:block;margin:9px 0 0}
table{border-collapse:collapse;width:100%;font-size:9.55pt;margin:9px 0}
th,td{text-align:right;padding:6px 8px;border-bottom:1px solid #d2dfdb;vertical-align:top}
th{color:#245c4c;background:#eef5f0;font-size:9.3pt}
td:first-child,th:first-child{text-align:left}
.source{font-size:9.2pt;color:#45605b}
a{color:${green};text-decoration:underline;text-underline-offset:2px}
.test td{text-align:left;line-height:1.36;padding-block:6px}
.test td:first-child{width:26%;font-weight:bold}
.note{padding:11px 14px;background:#eff6f2;border-left:3px solid ${green};font-size:9.8pt;line-height:1.4;margin-top:12px}
@media print{article{margin:0}body{background:white}}
`;
const page = (n, label, content) =>
  `<article><header><strong>GraphQuery</strong><span>Phase 10 &nbsp; / &nbsp; ${label}</span></header><main>${content}</main><footer><span>RVITM &nbsp; · &nbsp; Computer Science and Engineering &nbsp; · &nbsp; VTU</span><span>29 Dec 2026 &nbsp; / &nbsp; ${n} of 2</span></footer></article>`;
const c = m.usage.combined;
const report =
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>GraphQuery | Phase 10 evaluation</title><style>${css}</style></head><body>` +
  page(
    1,
    "Search quality",
    `
<h1>How well did single-call search work?</h1>
<p class="intro">GraphQuery matched the expected outcome on <b>${m.first.matched} of ${m.first.n} questions</b>. It asked for clarification once when the catalog could answer and returned an empty list once when ten cameras qualified.</p>
<div class="stats">
<div><strong>${ratios(m.answerable)}</strong>Correct answers to<br>answerable questions</div>
<div><strong>${ratios(m.early)}</strong>Correct clarifications<br>or unsupported decisions</div>
<div><strong>${m.executed} / ${m.planned}</strong>Successful reads among<br>queries sent to Neo4j</div>
</div>
<h2>Which questions did it miss?</h2>
${accuracy}
<p class="caption">Green squares show matches. The <em>two orange squares</em> mark the brand and camera questions. The sample sizes differ across groups. The first pass used one GPT-6 Luna call per question.</p>
<h2>How long did a search take?</h2>
${latency}
<p class="caption">All 100 questions, including early stops. Each bar starts at zero and spans up to six seconds. The 95th percentile is the 95th fastest recorded time. Timing includes generation, checks and any local database work. It excludes browser rendering, connection setup and hosted startup.</p>
<h2>How we scored the answers</h2>
<p>We checked the original 100 questions against the same synthetic catalog of 1,000 products. A separate SQLite calculation supplied the expected rows. The scorer checked product or review IDs in order, required fields and result limits. Counts had to match exactly. Average prices could differ by less than half a paisa.</p>
<p class="caption">The benchmark measures results on this catalog. Different queries can return the same rows. Earlier prompt revisions used this question set. The score does not predict accuracy on unseen shopping requests.</p>`,
  ) +
  page(
    2,
    "Corrections and verification",
    `
<h1>What changed after testing?</h1>
<h2>Two targeted fixes</h2>
<p><b>E010 · Headphones from Timbrix.</b> The model asked whether Timbrix was a brand or a seller. The updated guidance distinguishes a named maker from an explicit shop or seller. The retest returned the expected 22 headphones.</p>
<p><b>E047 · Full-frame cameras.</b> The query used “Full Frame” where the graph stores “Full frame”. The translator now receives the exact sensor vocabulary. Server checks reject a known spelling mismatch before a read. The retest found all 10 cameras.</p>
<div class="note"><b>Both retests passed.</b> The first-pass score remains 98/100. We replayed 98 saved translations and the two corrected ones through both database builds. Each replay produced 90 correct reads and 10 correct early decisions without additional model calls.</div>
<h2>API usage and estimated cost</h2>
<table><thead><tr><th>Run</th><th>Calls</th><th>Input</th><th>Cached subset</th><th>Output</th><th>Total tokens</th></tr></thead><tbody>
${[
  ["First pass", m.usage.first],
  ["Targeted retest", m.usage.targeted],
  ["Combined", c],
]
  .map(
    ([name, v]) =>
      `<tr><td>${name}</td>${[v.calls, v.input, v.cached, v.output, v.total].map((n) => "<td>" + num(n) + "</td>").join("")}</tr>`,
  )
  .join("")}
</tbody></table>
<p>Estimated total cost was <b>US$${c.estimatedUSD[0].toFixed(4)}–$${c.estimatedUSD[1].toFixed(4)}</b>. The range treats uncached input as ordinary input at the low end and as cache writes at the high end. Actual billing may differ.</p>
<p class="source">Source &nbsp; <a href="${m.pricingSource}">OpenAI GPT-6 Luna standard pricing</a>. Rates per million tokens were $0.10 input, $0.01 cached input, $0.125 cache writes and $0.50 output. Input already includes the cached subset.</p>
<h2>Release checks</h2>
<table class="test"><tbody>
<tr><td>Automated tests</td><td>219 TypeScript and 36 Python tests passed. All 13 invalid query cases in the new validation suite stopped before database access.</td></tr>
<tr><td>Shopping interface</td><td>Chromium, Firefox and WebKit passed at 390 and 1,366 pixels. The offline shopping checks also passed at 320, 390, 820 and 1,440 pixels.</td></tr>
<tr><td>Displayed results</td><td>All 100 replayed views matched the expected presentation in Chromium. Counts and averages no longer suggest that more rows may exist.</td></tr>
<tr><td>Access and failure</td><td>Tests simulated a shared 100-search daily cap, timeouts, failed connections and retries. No production search slots were consumed.</td></tr>
</tbody></table>
<h2>How this relates to the paper</h2>
<p>The earlier paired study scored 85/100 both with and without AI review. The model and translation guidance have since changed. This run cannot isolate the effect of removing review.</p>
<p class="caption">Pending human work includes an independent sample check and hands-on usability feedback. Public deployment and physical-device verification belong to Phase 11.</p>`,
  ) +
  "</body></html>";
fs.writeFileSync(d + "report.html", report);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  try {
    const p = await b.newPage();
    await p.emulateMedia({ media: "print" });
    await p.goto(pathToFileURL(resolve(d + "report.html")).href);
    const space = await p.evaluate(() =>
      Array.from(document.querySelectorAll("article"), (a) =>
        Math.round(
          a.querySelector("footer").getBoundingClientRect().top -
            a.querySelector("main").getBoundingClientRect().bottom,
        ),
      ),
    );
    console.log("Clearance above footers in pixels", space);
    assert(
      space.every((s) => s > 6),
      "Body overlaps footer",
    );
    await p.pdf({
      path: "output/pdf/GraphQuery_Phase_10_Evaluation.pdf",
      preferCSSPageSize: true,
      printBackground: true,
      tagged: true,
    });
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
