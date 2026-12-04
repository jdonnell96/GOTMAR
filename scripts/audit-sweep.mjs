// Runs the audit against a spread of real sites and prints a compact table.
//   node scripts/audit-sweep.mjs [url ...]
import { runAudit } from "../packages/audit/dist/index.js";

const DEFAULT_SITES = [
  "vercel.com", // Next.js, well optimised
  "stripe.com", // large marketing site
  "clerk.com", // the product we're modelled on
  "supabase.com",
  "plausible.io", // privacy analytics competitor
  "posthog.com",
  "news.ycombinator.com", // minimal HTML, no meta
  "excalidraw.com", // client-rendered app
  "app.netlify.com", // client-rendered dashboard SPA
  "nytimes.com", // known to block AI crawlers
  "http://github.com", // http -> https redirect
  "example.com",
  "this-domain-should-not-exist-gotmar-test.dev", // unreachable
  "https://vercel.com/this-page-does-not-exist-404", // 404
  "https://api.github.com/", // JSON, not HTML
];

const sites = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_SITES;
const results = await Promise.all(
  sites.map(async (site) => {
    const started = Date.now();
    try {
      const r = await runAudit(site, { timeoutMs: 20000 });
      return { site, r, ms: Date.now() - started };
    } catch (err) {
      return { site, err: err.message, ms: Date.now() - started };
    }
  }),
);

for (const { site, r, err, ms } of results) {
  if (err) {
    console.log(`\n✖ ${site}: THREW ${err}`);
    continue;
  }
  const by = (s) => r.issues.filter((i) => i.severity === s).map((i) => i.id);
  console.log(`\n${site} → ${r.finalUrl}  HTTP ${r.status}  score ${r.score} (${r.grade})  ${ms}ms`);
  if (by("critical").length) console.log(`  critical: ${by("critical").join(", ")}`);
  if (by("warning").length) console.log(`  warning:  ${by("warning").join(", ")}`);
  if (by("info").length) console.log(`  info:     ${by("info").join(", ")}`);
  if (r.facts) {
    const f = r.facts;
    const blocked = Object.entries(f.robotsTxt.blocked).filter(([, b]) => b).map(([k]) => k);
    console.log(
      `  facts: words=${f.wordCount} h1=${f.h1.length} jsonld=[${f.jsonLdTypes.join(",")}] sitemap=${f.sitemap.found ? f.sitemap.urlCount : "no"} llms=${f.llmsTxt.found} robots=${f.robotsTxt.found}${blocked.length ? ` blocked=[${blocked.join(",")}]` : ""}`,
    );
  }
}
