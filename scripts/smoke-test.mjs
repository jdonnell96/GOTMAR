// Gotmar smoke test.
//   npm test                -> unit checks (no servers needed)
//   npm test -- --live      -> also sends traffic to the demo (:3001) and checks what the collector (:3000) stored
// Run `npm run build:packages` first.
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { classifyBot, classifySource } from "../packages/next/dist/classify.js";
import { isAllowed, parseRobots } from "../packages/audit/dist/index.js";

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`  ✔ ${name}`);
};

console.log("Unit checks");
check("classifies AI crawlers by purpose", () => {
  assert.equal(classifyBot("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)").type, "ai-training");
  assert.equal(classifyBot("Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)").type, "ai-search");
  assert.equal(classifyBot("Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)").type, "ai-training");
  assert.equal(classifyBot("Mozilla/5.0 (compatible; PerplexityBot/1.0)").type, "ai-search");
  assert.equal(classifyBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)").name, "Googlebot");
});
check("treats real browsers as people", () => {
  assert.equal(classifyBot("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15"), null);
  assert.equal(classifyBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"), null);
});
check("classifies traffic sources", () => {
  assert.deepEqual(classifySource("www.google.com", null, "app.com"), { name: "Google", type: "search" });
  assert.deepEqual(classifySource(null, "chatgpt.com", "app.com"), { name: "ChatGPT", type: "ai" });
  assert.deepEqual(classifySource("chatgpt.com", null, "app.com"), { name: "ChatGPT", type: "ai" });
  assert.deepEqual(classifySource("gemini.google.com", null, "app.com"), { name: "Gemini", type: "ai" });
  assert.deepEqual(classifySource("old.reddit.com", null, "app.com"), { name: "Reddit", type: "social" });
  assert.equal(classifySource("www.app.com", null, "app.com"), null, "internal navigation is not a source");
});
check("robots.txt matching follows RFC 9309", () => {
  const r = parseRobots("User-agent: *\nDisallow: /api/\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: PerplexityBot\nAllow: /\nDisallow: /private$\n");
  assert.equal(isAllowed(r, "Googlebot", "/"), true);
  assert.equal(isAllowed(r, "Googlebot", "/api/x"), false);
  assert.equal(isAllowed(r, "GPTBot", "/"), false);
  assert.equal(isAllowed(r, "PerplexityBot", "/private"), false);
  assert.equal(isAllowed(r, "PerplexityBot", "/private/ok"), true);
  assert.equal(isAllowed(r, "PerplexityBot", "/api/x"), true, "a specific group replaces the * group");
});

const { cleanLabel } = await import("../packages/next/dist/label.js");
check("click labels are scrubbed of emails and long numbers before they leave the browser", () => {
  assert.equal(cleanLabel("Sign in as jane.doe@example.com"), "Sign in as [email]");
  assert.equal(cleanLabel("Call +1 (555) 123-4567 now"), "Call +[number] now");
  assert.equal(cleanLabel("Invoice 2024-001234"), "Invoice [number]");
  assert.equal(cleanLabel("  Start   free\n trial  "), "Start free trial");
  assert.equal(cleanLabel("Save 20% on 12 months"), "Save 20% on 12 months");
  assert.equal(cleanLabel("x".repeat(80)).length, 40);
});

{
  // Outside a Next.js app, Node's ESM loader needs the file name for next/server (Next's bundler doesn't).
  const { register } = await import("node:module");
  register(
    "data:text/javascript," +
      encodeURIComponent("export async function resolve(s, c, next) { return next(s === 'next/server' ? 'next/server.js' : s, c); }"),
    import.meta.url,
  );
  const { buildHit, handleRelay } = await import("../packages/next/dist/track.js");
  const opts = { siteKey: "gm_" + "0".repeat(30), endpoint: "http://collector.test", ignore: ["/d/", /^\/secret/] };
  const page = (path, referer) =>
    new Request(`https://app.test${path}`, { headers: { host: "app.test", "user-agent": "Mozilla/5.0 Chrome/130", "sec-fetch-dest": "document", ...(referer ? { referer } : {}) } });
  const views = {
    dashboard: buildHit(page("/d/gmd_abc"), opts),
    regex: buildHit(page("/secret-plan"), opts),
    fromIgnored: buildHit(page("/pricing", "https://app.test/d/gmd_abc"), opts),
    fromDocs: buildHit(page("/pricing", "https://app.test/docs"), opts),
  };
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => (sent.push(JSON.parse(init.body)), new Response(null, { status: 204 }));
  const relay = (body) =>
    handleRelay(
      new Request("https://app.test/_gotmar", {
        method: "POST",
        headers: { host: "app.test", origin: "https://app.test", "user-agent": "Mozilla/5.0 Chrome/130" },
        body: JSON.stringify(body),
      }),
      opts,
    );
  let droppedOnIgnored;
  try {
    await relay({ t: "click", p: "/d/gmd_abc", tag: "a", label: "Settings" });
    await relay({ t: "scroll", p: "/d/gmd_abc?tab=traffic", d: 50 });
    droppedOnIgnored = sent.length === 0;
    await relay({ t: "nav", p: "/docs", from: "/d/gmd_abc", to: "/docs" });
  } finally {
    globalThis.fetch = realFetch;
  }
  check("ignored paths are never sent: not as the page, the previous page, or in click reports", () => {
    assert.equal(views.dashboard, null);
    assert.equal(views.regex, null);
    assert.equal(views.fromIgnored.path, "/pricing");
    assert.equal(views.fromIgnored.from, undefined, "an ignored previous page is dropped");
    assert.equal(views.fromDocs.from, "/docs");
    assert.ok(droppedOnIgnored, "clicks and scrolls on ignored pages are dropped");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].from, undefined, "an ignored path in from is blanked");
    assert.equal(sent[0].to, "/docs");
  });
}

// ---------------------------------------------------------------------------
// Fixture sites: a healthy "production" and a regressed "preview", served locally.
console.log("\nCrawl + CI guard (local fixture sites)");
const words = "Tidy Invoice sends invoices for freelancers, chases late payments politely, and shows who owes what in one clear list that anyone can read.";
const pageHtml = ({ title, desc, path, prod, links = [], noindex = false }) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
  `<title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${prod}${path}">` +
  (noindex ? `<meta name="robots" content="noindex">` : "") +
  `</head><body><h1>${title}</h1><p>${words}</p>${links.map((l) => `<a href="${l}">${l}</a>`).join(" ")}</body></html>`;

function fixtureSite({ prodOrigin, regressed }) {
  const nav = ["/", "/pricing", "/blog", "/about", ...(regressed ? ["/contact"] : [])];
  const pages = {
    "/": { title: "Tidy Invoice: invoicing for freelancers", desc: "Send invoices and chase late payments without the awkward emails. Free for your first ten clients." },
    "/pricing": { title: "Pricing | Tidy Invoice", desc: "Free for ten clients, then nine dollars a month. No per-invoice fees and no contracts.", noindex: regressed },
    "/blog": { title: regressed ? "Pricing | Tidy Invoice" : "Blog | Tidy Invoice", desc: "Guides on getting paid on time as a freelancer, from payment terms to reminder emails." },
    "/about": { title: "About | Tidy Invoice", desc: "Who builds Tidy Invoice and why, plus how to get in touch with the two-person team." },
  };
  if (regressed) delete pages["/about"]; // in the sitemap, now a 404
  return (req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (regressed) res.setHeader("x-robots-tag", "noindex"); // what Vercel sends on every preview
    if (path === "/robots.txt") return res.end(`User-agent: *\nAllow: /\nSitemap: ${prodOrigin}/sitemap.xml\n`);
    if (path === "/llms.txt") return res.end("# Tidy Invoice\n> Invoicing for freelancers.\n");
    if (path === "/sitemap.xml") {
      res.setHeader("content-type", "application/xml");
      return res.end(`<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["/", "/pricing", "/blog", "/about"].map((p) => `<url><loc>${prodOrigin}${p}</loc></url>`).join("")}</urlset>`);
    }
    const p = pages[path];
    res.setHeader("content-type", "text/html; charset=utf-8");
    if (!p) {
      res.statusCode = 404;
      return res.end("<!doctype html><title>Not found</title><h1>Not found</h1>");
    }
    res.end(pageHtml({ ...p, path, prod: prodOrigin, links: nav }));
  };
}

const { createServer } = await import("node:http");
const { spawn } = await import("node:child_process");
const { mkdtempSync, writeFileSync, readFileSync: rf, existsSync: ex, mkdirSync } = await import("node:fs");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const { runAudit } = await import("../packages/audit/dist/index.js");

const listen = (handler) =>
  new Promise((resolve) => {
    const s = createServer(handler).listen(0, "127.0.0.1", () => resolve(s));
  });
const prodServer = await listen(() => {});
const prodOrigin = `http://127.0.0.1:${prodServer.address().port}`;
prodServer.removeAllListeners("request").on("request", fixtureSite({ prodOrigin, regressed: false }));
const previewServer = await listen(fixtureSite({ prodOrigin, regressed: true }));
const previewOrigin = `http://127.0.0.1:${previewServer.address().port}`;
// Async on purpose: spawnSync would block this process, and with it the fixture servers.
const { fileURLToPath } = await import("node:url");
const CLI = fileURLToPath(new URL("../packages/cli/dist/index.js", import.meta.url));
// Never read or write the developer's real ~/.gotmar sign-in.
const CLI_HOME = mkdtempSync(join(tmpdir(), "gotmar-home-"));
const cli = (args, cwd, env = {}) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd,
      env: { ...process.env, NO_COLOR: "1", GITHUB_STEP_SUMMARY: "", GOTMAR_CONFIG_DIR: CLI_HOME, GOTMAR_NO_BROWSER: "1", ...env },
    });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });

try {
  const prod = await runAudit(prodOrigin, { maxPages: 20 });
  check("healthy production: crawl finds no page problems", () => {
    assert.ok(prod.facts.pagesCrawled >= 3, `crawled ${prod.facts.pagesCrawled}`);
    const pageIssues = prod.issues.filter((i) => /^(pages|links|sitemap-missing)/.test(i.id));
    assert.deepEqual(pageIssues.map((i) => i.id), []);
  });

  const preview = await runAudit(previewOrigin, { maxPages: 20, preview: true });
  const ids = preview.issues.map((i) => i.id);
  check("preview crawl catches 404 sitemap page, noindex page, broken link, duplicate title", () => {
    for (const id of ["pages-broken", "pages-noindex", "links-broken", "pages-duplicate-title"]) assert.ok(ids.includes(id), `${id} missing from ${ids}`);
    assert.deepEqual(preview.issues.find((i) => i.id === "pages-broken").urls, ["/about"]);
    assert.deepEqual(preview.issues.find((i) => i.id === "pages-noindex").urls, ["/pricing"]);
    assert.ok(preview.issues.find((i) => i.id === "links-broken").urls.includes("/contact"));
  });
  check("--preview ignores Vercel's X-Robots-Tag: noindex on the homepage", () => {
    assert.ok(!ids.includes("noindex"), "homepage flagged noindex from the preview header");
    assert.ok(!ids.includes("sitemap-host"), "sitemap host mismatch should be ignored in preview");
  });

  const fail = await cli(["audit", previewOrigin, "--preview", "--against", prodOrigin, "--fail-on", "critical"]);
  check("gotmar audit --against --fail-on critical exits 1 and lists only new issues", () => {
    assert.equal(fail.status, 1, fail.stdout + fail.stderr);
    assert.match(fail.stdout, /\/about/);
    assert.match(fail.stdout, /\/pricing/);
  });
  const same = await cli(["audit", prodOrigin, "--against", prodOrigin, "--fail-on", "critical"]);
  check("production audited against itself passes (exit 0)", () => {
    assert.equal(same.status, 0, same.stdout + same.stderr);
  });

  const repo = mkdtempSync(join(tmpdir(), "gotmar-ci-"));
  writeFileSync(join(repo, "package.json"), JSON.stringify({ name: "fixture-app", dependencies: { next: "16.0.0", stripe: "^18.0.0" } }));
  mkdirSync(join(repo, "app"));
  const ciOut = await cli(["ci", "--site", "https://tidyinvoice.example"], repo);
  check("gotmar ci writes the workflow with the production URL filled in", () => {
    assert.equal(ciOut.status ?? 0, 0, ciOut.stderr);
    const yml = rf(join(repo, ".github/workflows/gotmar-check.yml"), "utf8");
    assert.match(yml, /https:\/\/tidyinvoice\.example/);
    assert.ok(!yml.includes("{{PRODUCTION_URL}}"), "unfilled placeholder"); // ${{ }} is GitHub's own syntax
    assert.match(yml, /deployment_status/);
    assert.match(yml, /--fail-on critical/);
  });

  const launchOut = await cli(["launch", "--site", "https://tidyinvoice.example"], repo);
  check("gotmar launch writes LAUNCH.md with tracked links Gotmar can attribute", () => {
    assert.equal(launchOut.status ?? 0, 0, launchOut.stderr);
    const md = rf(join(repo, "launch/LAUNCH.md"), "utf8");
    const utms = [...md.matchAll(/utm_source=([a-z0-9.\-]+)/g)].map((m) => m[1]);
    assert.ok(utms.length >= 6, `only ${utms.length} tracked links`);
    for (const u of utms) assert.notEqual(classifySource(null, u, "tidyinvoice.example").type, "campaign", `${u} is not recognised as a named source`);
    assert.equal(classifySource(null, "betalist.com", "x.com").name, "BetaList");
    assert.match(md, /AGENT:/);
  });
  const launchMd = rf(join(repo, "launch/LAUNCH.md"), "utf8");
  writeFileSync(join(repo, "launch/LAUNCH.md"), launchMd + "\nOwner's edits.\n");
  await cli(["launch", "--site", "https://tidyinvoice.example"], repo);
  check("gotmar launch never overwrites an edited LAUNCH.md without --force", () => {
    assert.match(rf(join(repo, "launch/LAUNCH.md"), "utf8"), /Owner's edits\./);
  });

  const initOut = await cli(["init", "--site", "https://tidyinvoice.example", "--endpoint", "http://127.0.0.1:9"], repo);
  check("gotmar init detects Stripe and writes the revenue step", () => {
    assert.equal(initOut.status ?? 0, 0, initOut.stdout + initOut.stderr);
    const md = rf(join(repo, "GOTMAR.md"), "utf8");
    assert.match(md, /checkout\.session\.completed/);
    assert.match(md, /gotmarEvent\("purchase"/);
    assert.doesNotMatch(md, /\{\{[A-Z_]+\}\}/, "unfilled template token in GOTMAR.md"); // JSX {{ }} is fine
    assert.doesNotMatch(md, /YOUR-PRODUCTION-DOMAIN/, "the known domain is filled in");
    assert.match(md, /new URL\("https:\/\/tidyinvoice\.example"\)/);
  });

  check("gotmar ci before init leaves out the IndexNow job (no key yet)", () => {
    const yml = rf(join(repo, ".github/workflows/gotmar-check.yml"), "utf8");
    assert.doesNotMatch(yml, /indexnow|INDEXNOW_KEY|>>>/);
  });
  const ciAgain = await cli(["ci", "--force"], repo);
  check("gotmar ci after init sends pages to IndexNow on each production deploy", () => {
    assert.equal(ciAgain.status ?? 0, 0, ciAgain.stderr);
    const yml = rf(join(repo, ".github/workflows/gotmar-check.yml"), "utf8");
    const key = JSON.parse(rf(join(repo, "gotmar.config.json"), "utf8")).indexNowKey;
    assert.match(yml, /startsWith\(github\.event\.deployment_status\.environment, 'Production'\)/);
    assert.ok(yml.includes(`INDEXNOW_KEY: ${key}`));
    assert.ok(yml.includes("PRODUCTION_URL: https://tidyinvoice.example"), "domain from gotmar.config.json");
    assert.doesNotMatch(yml, /\{\{[A-Z_]+\}\}|>>>|<<</);
  });
} finally {
  prodServer.close();
  previewServer.close();
}

if (process.argv.includes("--live")) {
  console.log("\nLive traffic test (demo :3001 -> collector :3000)");
  const config = JSON.parse(readFileSync(new URL("../examples/demo/gotmar.config.json", import.meta.url), "utf8"));
  const file = new URL(`../apps/web/.data/events/${config.siteKey}.ndjson`, import.meta.url);
  const lines = () => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);
  const before = lines().length;

  const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
  const page = { "user-agent": chrome, "sec-fetch-dest": "document", accept: "text/html" };
  const requests = [
    // [path, headers, counted?]
    ["/", { ...page, referer: "https://www.google.com/" }, "view Google"],
    ["/pricing?utm_source=chatgpt.com", page, "view ChatGPT"],
    ["/blog", { ...page, referer: "https://old.reddit.com/r/freelance/" }, "view Reddit"],
    ["/", page, "view direct"],
    ["/pricing", { "user-agent": chrome, "sec-fetch-dest": "empty" }, null], // client-side navigation fetch
    ["/blog", { ...page, "sec-purpose": "prefetch" }, null], // browser speculative prefetch
    ["/", { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" }, "bot GPTBot"],
    ["/llms.txt", { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" }, "bot GPTBot"],
    ["/robots.txt", { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" }, "bot GPTBot"],
    ["/pricing", { "user-agent": "Mozilla/5.0 (compatible; PerplexityBot/1.0)" }, "bot PerplexityBot"],
    ["/blog", { "user-agent": "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)" }, "bot ClaudeBot"],
    ["/sitemap.xml", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }, "bot Googlebot"],
    ["/", { "user-agent": "Mozilla/5.0 (compatible; GotmarAudit/0.1)" }, null], // our own audits are not traffic
    ["/dashboard", page, null], // the wrapped proxy redirects this (like Clerk's sign-in redirect): not a landing
  ];
  for (const [path, headers] of requests) {
    const res = await fetch(`http://localhost:3001${path}`, { headers, redirect: "manual" });
    assert.ok(res.status < 500, `${path} -> ${res.status}`);
    if (path === "/dashboard") assert.equal(res.status, 307, "wrapped proxy's redirect must survive");
    else if (headers["user-agent"] === chrome && headers["sec-fetch-dest"] === "document") {
      assert.equal(res.headers.get("x-existing-proxy"), "ran", "wrapped proxy must still run");
    }
    await res.arrayBuffer();
  }
  // A sign-up, as gotmarEvent() sends it from a Clerk webhook.
  await fetch("http://localhost:3000/api/collect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ v: 1, k: config.siteKey, ts: Date.now(), kind: "event", name: "signup" }),
  });
  await new Promise((r) => setTimeout(r, 2500));

  const added = lines().slice(before).map((l) => JSON.parse(l));
  const expected = requests.filter((r) => r[2]).length + 1;
  check(`stored ${expected} hits (4 people, 6 crawler requests, 1 sign-up); skipped prefetch, client nav, audit and redirect`, () => {
    assert.equal(added.length, expected, JSON.stringify(added, null, 1));
  });
  check("attributed sources correctly", () => {
    const names = added.filter((h) => h.kind === "view").map((h) => h.src?.name ?? "direct").sort();
    assert.deepEqual(names, ["ChatGPT", "Google", "Reddit", "direct"]);
  });
  check("stored no IP, cookie or user agent", () => {
    for (const h of added) for (const k of Object.keys(h)) assert.ok(!["ip", "ua", "userAgent", "cookie"].includes(k), k);
  });
  check("logged crawl-file reads by AI crawlers", () => {
    assert.ok(added.some((h) => h.kind === "bot" && h.path === "/llms.txt" && h.bot.name.startsWith("GPTBot")));
  });

  // <GotmarScript /> relay: aggregate clicks/navs/scroll through the site's own /_gotmar.
  const mark = lines().length;
  const relay = (body, headers = {}) =>
    fetch("http://localhost:3001/_gotmar", {
      method: "POST",
      headers: { "user-agent": chrome, origin: "http://localhost:3001", "content-type": "text/plain", ...headers },
      body: JSON.stringify(body),
    }).then((r) => r.status);
  const relayStatuses = [
    await relay({ t: "click", p: "/pricing", tag: "button", label: "Start free trial" }),
    await relay({ t: "nav", from: "/", to: "/pricing" }),
    await relay({ t: "scroll", p: "/pricing", d: 75 }),
    await relay({ t: "click", p: "/", tag: "a", label: "Bot click" }, { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2)" }),
    await relay({ t: "click", p: "/", tag: "a", label: "Cross-site" }, { origin: "https://evil.example" }),
    await relay({ t: "click", p: "/", tag: "a", label: "x", visitorId: "abc123", ip: "1.2.3.4" }),
  ];
  // Document loads: the owner viewing a click map is not a visit; same-site referrer records the previous page.
  await (await fetch("http://localhost:3001/blog?gotmar_view=whatever", { headers: page })).arrayBuffer();
  await (await fetch("http://localhost:3001/pricing", { headers: { ...page, referer: "http://localhost:3001/blog" } })).arrayBuffer();
  await new Promise((r) => setTimeout(r, 2000));
  const relayed = lines().slice(mark).map((l) => JSON.parse(l));
  check("relays clicks, in-app navigation and scroll depth from the page", () => {
    assert.deepEqual(relayStatuses.slice(0, 3), [204, 204, 204]);
    assert.ok(relayed.some((h) => h.kind === "click" && h.label === "Start free trial" && h.tag === "button"));
    assert.ok(relayed.some((h) => h.kind === "nav" && h.from === "/" && h.to === "/pricing"));
    assert.ok(relayed.some((h) => h.kind === "scroll" && h.path === "/pricing" && h.depth === 75));
  });
  check("ignores bot and cross-site reports, and drops any identifier a page tries to send", () => {
    assert.ok(!relayed.some((h) => h.label === "Bot click" || h.label === "Cross-site"));
    const x = relayed.find((h) => h.kind === "click" && h.label === "x");
    assert.ok(x, "plain click stored");
    assert.deepEqual(Object.keys(x).sort(), ["device", "kind", "label", "path", "tag", "ts"]);
  });
  check("click-map views are not counted; same-site page moves record the previous page", () => {
    assert.ok(!relayed.some((h) => h.kind === "view" && h.path === "/blog"), "gotmar_view load was counted");
    const moved = relayed.find((h) => h.kind === "view" && h.path === "/pricing");
    assert.equal(moved?.from, "/blog");
    assert.equal(moved?.src, undefined);
  });
  const { createHmac } = await import("node:crypto");
  const secret = readFileSync(new URL("../apps/web/.data/secret", import.meta.url), "utf8").trim();
  const exp = Date.now() + 30 * 60 * 1000;
  const token = `${exp}.${createHmac("sha256", secret).update(`clickmap.${config.siteKey}.${exp}`).digest("base64url")}`;
  const bad = await fetch("http://localhost:3001/_gotmar?view=123.forged&path=/pricing");
  const good = await fetch(`http://localhost:3001/_gotmar?view=${encodeURIComponent(token)}&path=/pricing`);
  const map = await good.json();
  check("click map data needs a valid signed token and returns counts for that page", () => {
    assert.equal(bad.status, 403);
    assert.equal(good.status, 200);
    assert.ok(map.clicks.some((c) => c.label === "Start free trial" && c.count >= 1));
    assert.ok(map.views >= 1);
  });

  // Stripe: two purchases and a renewal, as gotmarEvent() sends them from the webhook GOTMAR.md asks for.
  const dashKey = readFileSync(new URL("../examples/demo/.env.local", import.meta.url), "utf8").match(/GOTMAR_DASHBOARD_KEY=(\S+)/)[1];
  const money = (name, amount) =>
    fetch("http://localhost:3000/api/collect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ v: 1, k: config.siteKey, ts: Date.now(), kind: "event", name, props: { amount, currency: "usd" } }),
    }).then((r) => r.status);
  const statuses = [await money("purchase", 19), await money("purchase", 19), await money("renewal", 9.5), await money("purchase", -5)];
  const note = await (await fetch(`http://localhost:3000/d/${dashKey}/note`)).text();
  const dash = await (await fetch(`http://localhost:3000/d/${dashKey}`)).text();
  check("purchase events reach the Monday note and dashboard as revenue", () => {
    assert.ok(statuses.slice(0, 3).every((s) => s < 300), `collector statuses ${statuses}`);
    assert.match(note, /new purchases?, \$[\d,.]+ collected last week/);
    assert.match(dash, /Revenue, last 7 days/);
    assert.doesNotMatch(note, /-\$5|\$-5/, "negative amounts must be ignored");
  });

  // Launch is free-only: Pro is a waitlist. Research points there; the form stores only what it asks for.
  const research = await fetch("http://localhost:3000/api/research", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "invoice software" }),
  });
  const researchBody = await research.json();
  const join = (body) =>
    fetch("http://localhost:3000/api/waitlist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const joined = await join({ email: "Smoke-Test@Example.com", site: "tidyinvoice.example/pricing", want: "briefs", from: "cli", plan: "free-forever", ip: "1.2.3.4" });
  const badEmail = await join({ email: "not-an-email" });
  const botFill = await join({ email: "bot@example.com", company: "Spam Inc" });
  const form = await fetch("http://localhost:3000/api/waitlist", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email: "smoke-test@example.com", want: "ai-check", from: "pricing" }),
    redirect: "manual",
  });
  const list = JSON.parse(readFileSync(new URL("../apps/web/.data/waitlist.json", import.meta.url), "utf8"));
  check("Pro research points to the waitlist; the waitlist stores one clean entry per email", () => {
    assert.equal(research.status, 402);
    assert.equal(researchBody.error, "pro_waitlist");
    assert.match(researchBody.waitlistUrl, /\/pro\?from=cli$/);
    assert.equal(joined.status, 200);
    assert.equal(badEmail.status, 400);
    assert.equal(botFill.status, 200, "honeypot pretends to succeed");
    assert.equal(form.status, 303);
    assert.match(form.headers.get("location") ?? "", /\/pro\?joined=1&again=1$/);
    const mine = list.filter((e) => e.email === "smoke-test@example.com");
    assert.equal(mine.length, 1, "deduped case-insensitively");
    assert.deepEqual(Object.keys(mine[0]).sort(), ["email", "from", "joinedAt", "site", "want"]);
    assert.equal(mine[0].site, "https://tidyinvoice.example");
    assert.equal(mine[0].want, "ai-check", "re-joining updates the answer");
    assert.ok(!list.some((e) => e.email === "bot@example.com"));
  });
  // Accounts: `gotmar login` (device code) -> approve while signed in -> init adds the site to the account.
  console.log("\nAccounts (local dev sign-in, no Clerk keys)");
  const WEB = "http://localhost:3000";
  const { join: pjoin } = await import("node:path"); // `join` is the waitlist helper in this block
  const post = (path, fields, headers = {}) =>
    fetch(`${WEB}${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: WEB, ...headers },
      body: new URLSearchParams(fields),
      redirect: "manual",
    });
  const signIn = async (email) => {
    const res = await post("/api/dev-auth/sign-in", { email, redirect_url: "/sites" });
    return (res.headers.get("set-cookie") ?? "").split(";")[0];
  };
  const owner = await signIn("owner@example.test");
  const stranger = await signIn("stranger@example.test");

  const login = spawn(process.execPath, [CLI, "login", "--endpoint", WEB], {
    env: { ...process.env, NO_COLOR: "1", GOTMAR_CONFIG_DIR: CLI_HOME, GOTMAR_NO_BROWSER: "1" },
  });
  let loginOut = "";
  login.stdout.on("data", (d) => (loginOut += d));
  login.stderr.on("data", (d) => (loginOut += d));
  const loginDone = new Promise((r) => login.on("close", r));
  for (let i = 0; i < 50 && !/[A-Z]{4}-[A-Z]{4}/.test(loginOut); i++) await new Promise((r) => setTimeout(r, 100));
  const userCode = loginOut.match(/\b([BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4})\b/)?.[1];
  const approveAnon = await post("/api/cli/approve", { code: userCode ?? "" });
  const approveCross = await post("/api/cli/approve", { code: userCode ?? "" }, { cookie: owner, origin: "https://evil.example" });
  const approve = await post("/api/cli/approve", { code: userCode ?? "" }, { cookie: owner });
  const loginStatus = await loginDone;
  const creds = JSON.parse(readFileSync(pjoin(CLI_HOME, "credentials.json"), "utf8"));
  check("gotmar login: code approved only by a signed-in, same-site request; token saved locally", () => {
    assert.ok(userCode, loginOut);
    assert.match(approveAnon.headers.get("location") ?? "", /\/sign-in\?redirect_url=/);
    assert.equal(approveCross.status, 403);
    assert.match(approve.headers.get("location") ?? "", /approved=1/);
    assert.equal(loginStatus, 0, loginOut);
    assert.match(loginOut, /Signed in as owner@example\.test/);
    assert.match(creds.endpoints[WEB].token, /^gmu_[a-f0-9]{48}$/);
  });

  const appDir = mkdtempSync(pjoin(tmpdir(), "gotmar-acct-"));
  writeFileSync(pjoin(appDir, "package.json"), JSON.stringify({ name: "owned-app", dependencies: { next: "16.0.0" } }));
  const initOwned = await cli(["init", "--endpoint", WEB], appDir);
  const ownedKey = JSON.parse(rf(pjoin(appDir, "gotmar.config.json"), "utf8")).siteKey;
  const get = (path, cookie) => fetch(`${WEB}${path}`, { headers: cookie ? { cookie } : {}, redirect: "manual" });
  const [sitesPage, mine, anon, theirs, whoami] = await Promise.all([
    get("/sites", owner).then((r) => r.text()),
    get(`/d/${ownedKey}`, owner),
    get(`/d/${ownedKey}`),
    get(`/d/${ownedKey}`, stranger),
    cli(["whoami", "--endpoint", WEB], appDir),
  ]);
  check("init while signed in adds the site to the account; only its owner can open /d/<site key>; signed-out visitors are sent to sign in", () => {
    assert.match(initOwned.stdout, /added to owner@example\.test's sites/, initOwned.stdout + initOwned.stderr);
    assert.match(sitesPage, /owned-app/);
    assert.equal(mine.status, 200);
    assert.equal(anon.status, 307);
    assert.ok((anon.headers.get("location") ?? "").endsWith(`/sign-in?redirect_url=${encodeURIComponent(`/d/${ownedKey}`)}`), anon.headers.get("location"));
    assert.equal(theirs.status, 404);
    assert.match(whoami.stdout, /owner@example\.test[\s\S]*owned-app/);
  });

  // A site set up before signing in: claimed from its private link.
  const loneDir = mkdtempSync(pjoin(tmpdir(), "gotmar-lone-"));
  writeFileSync(pjoin(loneDir, "package.json"), JSON.stringify({ name: "lone-app" }));
  const emptyHome = mkdtempSync(pjoin(tmpdir(), "gotmar-nohome-"));
  const initLone = await cli(["init", "--endpoint", WEB], loneDir, { GOTMAR_CONFIG_DIR: emptyHome });
  const loneDash = rf(pjoin(loneDir, ".env.local"), "utf8").match(/GOTMAR_DASHBOARD_KEY=(\S+)/)[1];
  const loneKey = JSON.parse(rf(pjoin(loneDir, "gotmar.config.json"), "utf8")).siteKey;
  const linkPage = await get(`/d/${loneDash}`, owner).then((r) => r.text());
  const claimCross = await post("/api/sites/claim", { key: loneDash }, { cookie: owner, origin: "https://evil.example" });
  const claim = await post("/api/sites/claim", { key: loneDash }, { cookie: owner });
  const claimAgain = await post("/api/sites/claim", { key: loneDash }, { cookie: stranger });
  check("a site made before signing in can be added from its private link, once, by one account", () => {
    assert.match(initLone.stdout, /not signed in/);
    assert.match(linkPage, /Add to my account/);
    assert.equal(claimCross.status, 403);
    assert.ok((claim.headers.get("location") ?? "").endsWith(`/d/${loneKey}?added=1`), claim.headers.get("location"));
    assert.match(claimAgain.headers.get("location") ?? "", /claim=owned-by-other/);
  });

  // Product profile: gotmar.config.json -> init -> dashboard. A second init updates what init set.
  const cfgPath = pjoin(appDir, "gotmar.config.json");
  const withProfile = (profile) => writeFileSync(cfgPath, JSON.stringify({ ...JSON.parse(rf(cfgPath, "utf8")), profile }, null, 2));
  withProfile({ category: "invoicing app", audience: "freelancers", keywords: ["late payments"], competitors: ["FreshBooks"] });
  const initProfile1 = await cli(["init", "--endpoint", WEB], appDir);
  withProfile({ category: "invoicing app", questions: ["How do I get paid on time?"], competitors: ["Wave"] });
  const initProfile2 = await cli(["init", "--endpoint", WEB], appDir);
  const ownedPage = (s) => get(`/d/${ownedKey}${s}`, owner).then(async (r) => ({ status: r.status, html: await r.text() }));
  const [settingsPage, communityPage, aiPage, contentPage, ownedLaunch] = await Promise.all(
    ["/settings", "/community", "/ai", "/content", "/launch"].map(ownedPage),
  );
  check("init sends the product profile; later runs update what init set; the Grow pages use it", () => {
    assert.equal(initProfile1.status, 0, initProfile1.stderr);
    assert.equal(initProfile2.status, 0, initProfile2.stderr);
    assert.match(settingsPage.html, /value="invoicing app"/);
    assert.match(settingsPage.html, /How do I get paid on time\?/, "an empty field is filled by the second run");
    assert.match(communityPage.html, /reddit\.com\/search\/\?q=late%20payments/, "fields the second run didn't send are kept");
    assert.match(communityPage.html, /Wave alternative/);
    assert.match(aiPage.html, /What&#x27;s the best invoicing app for freelancers\?|What's the best invoicing app for freelancers\?/);
    assert.match(aiPage.html, /chatgpt\.com\/\?q=/);
    assert.match(contentPage.html, /\/compare\/wave/);
    assert.match(contentPage.html, /\/for\/freelancers/);
    assert.match(ownedLaunch.html, /alternatives to Wave/, "init set the competitors, so the second run updates them");
    assert.doesNotMatch(ownedLaunch.html, /alternatives to FreshBooks/);
  });

  const logoutOut = await cli(["logout", "--endpoint", WEB], appDir);
  const afterLogout = await fetch(`${WEB}/api/cli/me`, { headers: { authorization: `Bearer ${creds.endpoints[WEB].token}` } });
  const demoDash = await (await fetch(`${WEB}/d/${dashKey}`)).text();
  const demoLaunch = await (await fetch(`${WEB}/d/${dashKey}/launch`)).text();
  const freshDash = await get(`/d/${ownedKey}`, owner).then((r) => r.text());
  const sections = ["traffic", "launch", "community", "content", "ai", "health", "note", "settings"];
  const sectionStatus = await Promise.all(sections.map((s) => fetch(`${WEB}/d/${dashKey}/${s}`).then((r) => r.status)));
  check("dashboard status strip and launch plan: green only on real visits, next steps for the rest", () => {
    assert.match(demoDash, /Working for you|Everything is live/);
    assert.match(demoDash, /You’re on Google/, "demo has Google search visits");
    assert.match(demoDash, /Tracking is live/);
    assert.match(freshDash, /Get on Google/, "a new site is not called 'on Google'");
    assert.match(freshDash, /Your next step/);
    assert.match(demoLaunch, /Launch plan/);
    assert.match(demoLaunch, /Launched on \d+ of 13 channels/, "demo has Reddit, Product Hunt and HN visits");
    assert.match(demoLaunch, /utm_source=producthunt\.com&amp;utm_medium=launch/);
    assert.match(demoLaunch, /free listings/);
    assert.match(freshDash, /Launch your app/);
    assert.match(freshDash, new RegExp(`/d/${ownedKey}/launch`), "the launch tile links to the Launch page");
    assert.match(freshDash, /search\.google\.com\/search-console/);
  });
  check("every dashboard page in the sidebar opens with the private link, and none is indexable", () => {
    assert.deepEqual(sectionStatus, sections.map(() => 200), sections.join(","));
    for (const s of ["Overview", "Traffic", "Launch", "Community", "Content", "AI visibility", "Site health", "Settings"]) assert.match(demoDash, new RegExp(`>${s}<`));
    assert.match(demoDash, /<meta name="robots" content="noindex, nofollow"/);
    assert.match(demoDash, /Grow this week/);
  });
  // The weekly job: one visit makes the owned site worth a note; dev writes the email to .data/outbox.
  await fetch(`${WEB}/api/collect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ v: 1, k: ownedKey, ts: Date.now(), kind: "view", host: "owned.example", path: "/" }),
  });
  const weekly = await fetch(`${WEB}/api/cron/weekly?site=${ownedKey}`).then((r) => r.json());
  const outboxDir = new URL("../apps/web/.data/outbox/", import.meta.url);
  const mail = JSON.parse(
    readFileSync(new URL(readdirSync(outboxDir).filter((f) => f.endsWith("owner_example_test.json")).sort().pop(), outboxDir), "utf8"),
  );
  const unsubUrl = mail.headers["List-Unsubscribe"].slice(1, -1);
  const unsubPage = await fetch(unsubUrl);
  const unsubPageText = await unsubPage.text();
  const sitesAfterGet = JSON.parse(readFileSync(new URL("../apps/web/.data/sites.json", import.meta.url), "utf8"));
  const forged = await fetch(unsubUrl.replace(/t=[^&]+/, "t=" + "x".repeat(32)), { method: "POST", body: "List-Unsubscribe=One-Click" });
  const oneClick = await fetch(unsubUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
  const sitesAfterPost = JSON.parse(readFileSync(new URL("../apps/web/.data/sites.json", import.meta.url), "utf8"));
  const publicPages = await Promise.all(["/docs", "/privacy", "/terms", "/api/health"].map((p) => fetch(`${WEB}${p}`).then((r) => r.status)));
  check("weekly job emails the owner a Monday note with one-click unsubscribe; opening the link alone unsubscribes nobody", () => {
    assert.equal(weekly.processed, 1, JSON.stringify(weekly));
    assert.equal(weekly.emails.outbox, 1, JSON.stringify(weekly));
    assert.equal(mail.to, "owner@example.test");
    assert.equal(mail.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    assert.match(mail.text, new RegExp(`/d/${ownedKey}`));
    assert.equal(unsubPage.status, 200);
    assert.match(unsubPageText, /<form method="post">/);
    assert.ok(!sitesAfterGet[ownedKey].emailOff, "GET must not unsubscribe");
    assert.equal(forged.status, 400);
    assert.equal(oneClick.status, 200);
    assert.equal(sitesAfterPost[ownedKey].emailOff, true);
  });
  check("docs, privacy, terms and the health check are public", () => {
    assert.deepEqual(publicPages, [200, 200, 200, 200]);
  });
  check("gotmar logout revokes the token on the server", () => {
    assert.match(logoutOut.stdout, /Signed out/);
    assert.equal(afterLogout.status, 401);
  });
}

console.log(`\n${passed} checks passed`);
