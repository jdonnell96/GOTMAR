// Server library checks that don't need the web app running:
//   storage (file store and real Postgres via PGlite), SSRF guard, collector limits, email.
// Usage: node scripts/server-test.mjs   (also run by `npm test`)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const web = join(root, "apps", "web");
// Compile the server libs to CommonJS inside node_modules/.cache so `postgres` and `undici` resolve.
const out = join(root, "node_modules", ".cache", "gotmar-server-test");
rmSync(out, { recursive: true, force: true });
const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
const libs = ["store.ts", "db.ts", "guard.ts", "limits.ts", "email.ts", "claim.ts", "origin.ts", "indexnow.ts", "setup.ts", "cli-auth.ts", "weekly.ts", "hit-clean.ts", "site-name.ts"].map((f) => join(web, "lib", f));
execFileSync(process.execPath, [tsc, ...libs, "--outDir", out, "--rootDir", join(web, "lib"), "--module", "commonjs", "--moduleResolution", "node", "--target", "es2022", "--esModuleInterop", "--skipLibCheck", "--strict"], { stdio: "inherit" });
const require = createRequire(join(out, "x.js"));
// @gotmar/audit is an ES module; the compiled CommonJS libs get it through this small bridge.
globalThis.__gotmarAudit = await import("@gotmar/audit");
mkdirSync(join(out, "node_modules", "@gotmar", "audit"), { recursive: true });
writeFileSync(join(out, "node_modules", "@gotmar", "audit", "index.js"), "module.exports = globalThis.__gotmarAudit;\n");

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✔ ${name}`);
  } catch (err) {
    console.log(`  ✘ ${name}`);
    throw err;
  }
}

const key = (prefix, n) => prefix + n.toString(16).padStart(prefix === "gm_" ? 30 : 48, "0");

async function storageSuite(label) {
  const store = require("./store.js");
  const siteKey = key("gm_", Math.floor(Math.random() * 1e12));
  const dash = key("gmd_", Math.floor(Math.random() * 1e12));
  const other = key("gmd_", Math.floor(Math.random() * 1e12) + 1);

  await check(`${label}: register, re-register, wrong key, adopt, owned by someone else`, async () => {
    assert.equal(await store.registerSite(siteKey, dash, "test-app"), "created");
    assert.equal(await store.registerSite(siteKey, dash, "test-app"), "exists");
    assert.equal(await store.registerSite(siteKey, other, "x"), "conflict");
    assert.equal(await store.registerSite(siteKey, dash, "test-app", "user_a", "a@example.test"), "exists");
    assert.equal(await store.registerSite(siteKey, dash, "test-app", "user_b"), "owned-by-other");
    const site = await store.getSite(siteKey);
    assert.equal(site.ownerId, "user_a");
    assert.equal(site.ownerEmail, "a@example.test");
    assert.equal((await store.getSiteByDashboardKey(dash)).siteKey, siteKey);
    assert.deepEqual((await store.listSitesByOwner("user_a")).map((s) => s.siteKey), [siteKey]);
    assert.ok((await store.listAllSites()).some((s) => s.siteKey === siteKey));
  });

  await check(`${label}: claim from the private link, once`, async () => {
    const k2 = key("gm_", Math.floor(Math.random() * 1e12));
    const d2 = key("gmd_", Math.floor(Math.random() * 1e12) + 7);
    await store.registerSite(k2, d2, "lone");
    assert.deepEqual(await store.claimSite(d2, "user_c", "c@example.test"), { result: "claimed", siteKey: k2 });
    assert.deepEqual(await store.claimSite(d2, "user_c"), { result: "already-yours", siteKey: k2 });
    assert.deepEqual(await store.claimSite(d2, "user_d"), { result: "owned-by-other" });
    assert.equal((await store.getSite(k2)).ownerEmail, "c@example.test");
  });

  await check(`${label}: profile merge fills blanks only; concurrent updates all land`, async () => {
    await store.mergeProfile(siteKey, { category: "invoicing app", keywords: ["late payments"] });
    await store.mergeProfile(siteKey, { category: "spreadsheet", audience: "freelancers" });
    const p = (await store.getSite(siteKey)).profile;
    assert.equal(p.category, "invoicing app");
    assert.equal(p.audience, "freelancers");
    await Promise.all(Array.from({ length: 12 }, (_, i) => store.updateSite(siteKey, (s) => { s.listingsDone = [...(s.listingsDone ?? []), `l${i}`]; })));
    assert.equal((await store.getSite(siteKey)).listingsDone.length, 12);
  });

  await check(`${label}: site address comes from the owner only; init and audits fill blanks, Settings overrides`, async () => {
    const k3 = key("gm_", Math.floor(Math.random() * 1e12) + 3);
    const d3 = key("gmd_", Math.floor(Math.random() * 1e12) + 3);
    await store.registerSite(k3, d3, "addr");
    // Forged visit data names another host: it must never become the address.
    await store.appendHit(k3, { kind: "view", ts: Date.now(), host: "attacker.test", path: "/" });
    assert.equal(store.siteAddress(await store.getSite(k3)), null);
    assert.equal(await store.setSiteUrl(k3, "javascript:alert(1)"), null);
    assert.equal(await store.setSiteUrl(k3, "myapp.test/pricing", true), "https://myapp.test");
    assert.equal(await store.setSiteUrl(k3, "https://other.test", true), "https://other.test");
    assert.equal((await store.getSite(k3)).siteUrl, "https://myapp.test", "fill-only keeps the first address");
    await store.setSiteUrl(k3, "https://www.myapp.test/");
    assert.equal(store.siteAddress(await store.getSite(k3)), "https://www.myapp.test", "Settings overrides");
    assert.equal(store.siteAddress({ lastAudit: { finalUrl: "https://audited.test/start" } }), "https://audited.test");
  });

  await check(`${label}: hits read back by time; old ones pruned after 90 days`, async () => {
    const now = Date.now();
    await store.appendHit(siteKey, { kind: "view", ts: now - 100 * 864e5, host: "a.test", path: "/old" });
    await store.appendHit(siteKey, { kind: "view", ts: now - 1000, host: "a.test", path: "/" });
    await store.appendHit(siteKey, { kind: "event", ts: now, name: "signup" });
    assert.equal((await store.readHits(siteKey, now - 28 * 864e5)).length, 2);
    assert.ok((await store.pruneOldHits(now)) >= 1);
    assert.equal((await store.readHits(siteKey, 0)).length, 2);
  });

  await check(`${label}: daily usage adds up across concurrent writers`, async () => {
    const { backend } = require("./db.js");
    const day = label === "files" ? "2026-01-01" : "2026-01-02";
    const totals = await Promise.all(Array.from({ length: 10 }, () => backend().addUsage(siteKey, day, 7)));
    assert.equal(Math.max(...totals), 70);
    assert.equal(await backend().addUsage(siteKey, day, 1), 71);
  });

  await check(`${label}: waitlist keeps one entry per email under concurrent joins`, async () => {
    const tag = Math.random().toString(16).slice(2, 8);
    await Promise.all(Array.from({ length: 15 }, (_, i) => store.joinWaitlist({ email: `p${i}-${tag}@example.test`, from: "pro" })));
    assert.equal(await store.joinWaitlist({ email: `P0-${tag}@example.test`, want: "research" }), "updated");
    const list = (await store.readWaitlist()).filter((e) => e.email.endsWith(`${tag}@example.test`));
    assert.equal(list.length, 15);
    assert.equal(list.find((e) => e.email === `p0-${tag}@example.test`).want, "research");
  });

  await check(`${label}: CLI sign-in gives one token per approval, and it stops working after 180 days`, async () => {
    const cliAuth = require("./cli-auth.js");
    const now = Date.UTC(2026, 11, 5);
    const device = await cliAuth.startDevice(now);
    assert.deepEqual(await cliAuth.pollDevice(device.deviceCode, now), { status: "pending" });
    assert.equal(await cliAuth.approveDevice(device.userCode, { id: "user_cli", email: "cli@example.test" }, now), true);
    const got = await cliAuth.pollDevice(device.deviceCode, now);
    assert.equal(got.status, "ok");
    assert.deepEqual(await cliAuth.pollDevice(device.deviceCode, now), { status: "expired" }, "the code is used up");
    const asCli = (token) => new Request("https://getgotmar.com/api/sites", { headers: { authorization: `Bearer ${token}` } });
    assert.deepEqual(await cliAuth.userForRequest(asCli(got.token), now + 179 * 864e5), { id: "user_cli", email: "cli@example.test" });
    assert.equal(await cliAuth.userForRequest(asCli(got.token), now + 181 * 864e5), null, "expired");
    assert.equal(await cliAuth.userForRequest(asCli("gmu_" + "0".repeat(48)), now), null, "unknown token");
    const stale = await cliAuth.startDevice(now);
    assert.equal(await cliAuth.approveDevice(stale.userCode, { id: "user_cli", email: null }, now + cliAuth.DEVICE_TTL_MS + 1), false, "approval after the code expired");
  });
}

console.log("\nStorage: files");
const dataDir = mkdtempSync(join(tmpdir(), "gotmar-store-"));
process.env.GOTMAR_DATA_DIR = dataDir;
delete process.env.DATABASE_URL;
await storageSuite("files");

console.log("\nStorage: Postgres (PGlite)");
const { PGlite } = await import("@electric-sql/pglite");
const { PGLiteSocketServer } = await import("@electric-sql/pglite-socket");
const pgdb = await PGlite.create();
const server = new PGLiteSocketServer({ db: pgdb, port: 0, host: "127.0.0.1" });
await server.start();
const conn = server.getServerConn();
process.env.DATABASE_URL = `postgres://postgres:postgres@${conn}/postgres`;
process.env.GOTMAR_DB_POOL = "1";
await storageSuite("postgres");
await check("postgres: tables match db/schema.sql", async () => {
  const sql = readFileSync(join(web, "db", "schema.sql"), "utf8");
  const tables = (await pgdb.query("select table_name from information_schema.tables where table_name like 'gotmar_%' order by 1")).rows.map((r) => r.table_name);
  assert.deepEqual(tables, ["gotmar_docs", "gotmar_hits", "gotmar_sites", "gotmar_usage"]);
  const rls = (await pgdb.query("select relname from pg_class where relname like 'gotmar_%' and relkind = 'r' and relrowsecurity order by 1")).rows.map((r) => r.relname);
  assert.deepEqual(rls, ["gotmar_docs", "gotmar_hits", "gotmar_sites", "gotmar_usage"], "row-level security on every table");
  const dbTs = readFileSync(join(web, "lib", "db.ts"), "utf8");
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  const fromTs = [...dbTs.slice(dbTs.indexOf("const SCHEMA = ["), dbTs.indexOf("];", dbTs.indexOf("const SCHEMA = ["))).matchAll(/`([^`]*)`/g)].map((m) => norm(m[1]));
  const fromSql = sql.split(";").map((s) => norm(s.replace(/--.*$/gm, ""))).filter(Boolean);
  assert.deepEqual(fromSql, fromTs);
});
await check("production refuses the file store without DATABASE_URL", async () => {
  const { backend } = require("./db.js");
  const saved = { url: process.env.DATABASE_URL, env: process.env.NODE_ENV };
  delete process.env.DATABASE_URL;
  process.env.NODE_ENV = "production";
  assert.throws(() => backend(), /DATABASE_URL is not set/);
  process.env.DATABASE_URL = saved.url;
  process.env.NODE_ENV = saved.env;
});
await (globalThis.__gotmarSql?.end({ timeout: 1 }) ?? Promise.resolve());
await server.stop();
await pgdb.close();
rmSync(dataDir, { recursive: true, force: true });

console.log("\nSSRF guard (production mode)");
process.env.NODE_ENV = "production";
const guard = require("./guard.js");
await check("private, loopback, link-local, NAT64 and mapped addresses are refused", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1"]) {
    assert.equal(guard.isPrivateIp(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "172.32.0.1"]) assert.equal(guard.isPrivateIp(ip), false, ip);
});
await check("literal private IPs, localhost names, odd ports and credentials are refused before connecting", async () => {
  for (const url of ["http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/latest/meta-data", "http://app.localhost/", "https://example.com:8443/", "https://user:pw@example.com/", "file:///etc/passwd"]) {
    await assert.rejects(guard.guardedFetch(url), guard.BlockedUrlError, url);
  }
});
await check("the connection's own DNS lookup refuses a name that resolves to a private address (no rebinding gap)", async () => {
  const result = await new Promise((resolve) => guard.checkedLookup("localhost", {}, (err, address) => resolve({ err, address })));
  assert.ok(result.err instanceof guard.BlockedUrlError, String(result.err));
  assert.equal(result.err.code, "EBLOCKED");
});
process.env.NODE_ENV = "test";

console.log("\nSite address");
await check("cleanSiteUrl keeps plain http(s) origins and refuses everything else", () => {
  const { cleanSiteUrl } = require("./store.js");
  assert.equal(cleanSiteUrl("myapp.com"), "https://myapp.com");
  assert.equal(cleanSiteUrl(" https://myapp.com/pricing?x=1#y "), "https://myapp.com");
  assert.equal(cleanSiteUrl("http://localhost:3000/"), "http://localhost:3000");
  assert.equal(cleanSiteUrl("myapp.com:8443"), "https://myapp.com:8443");
  for (const bad of ["javascript:alert(1)", "data:text/html,hi", "mailto:a@b.com", "https://user:pw@myapp.com", "ftp://myapp.com", "https://intranet", "", "x".repeat(400), 42, null]) {
    assert.equal(cleanSiteUrl(bad), null, String(bad).slice(0, 40));
  }
});

console.log("\nCollector limits");
const limits = require("./limits.js");
await check("per-site token bucket refills over time; other sites are unaffected", () => {
  const t0 = 1_000_000;
  let ok = 0;
  for (let i = 0; i < 1300; i++) if (limits.takeHit("gm_flood", t0) === "ok") ok++;
  assert.equal(ok, 1200);
  assert.equal(limits.takeHit("gm_flood", t0), "rate");
  assert.equal(limits.takeHit("gm_quiet", t0), "ok");
  assert.equal(limits.takeHit("gm_flood", t0 + 30_000), "ok", "half a minute refills half the bucket");
});
await check("per-caller limit for public endpoints: fixed window per route and caller", () => {
  const t0 = 5_000_000;
  for (let i = 0; i < 5; i++) assert.equal(limits.allowRequest("waitlist", "203.0.113.9", 5, t0), true);
  assert.equal(limits.allowRequest("waitlist", "203.0.113.9", 5, t0 + 1000), false);
  assert.equal(limits.allowRequest("waitlist", "203.0.113.10", 5, t0 + 1000), true, "other callers unaffected");
  assert.equal(limits.allowRequest("audit", "203.0.113.9", 5, t0 + 1000), true, "other routes unaffected");
  assert.equal(limits.allowRequest("waitlist", "203.0.113.9", 5, t0 + 60_000), true, "a new minute resets");
  const h = new Headers({ "x-forwarded-for": "198.51.100.7, 10.0.0.1" });
  assert.equal(limits.callerIp(h), "198.51.100.7");
  assert.equal(limits.callerIp(new Headers({ "x-real-ip": "198.51.100.8", "x-forwarded-for": "1.2.3.4" })), "198.51.100.8");
  assert.equal(limits.tooManyRequests().status, 429);
});
await check("daily cap is shared: other instances' hits count, batches sync, failures retry", async () => {
  const t = 5_000_000;
  const calls = [];
  // Another instance already took all but one of today's hits.
  const add = async (k, day, n) => (calls.push(n), 199_999 + n);
  assert.equal(limits.takeHit("gm_shared", t), "ok");
  await limits.syncUsage("gm_shared", add, t);
  assert.deepEqual(calls, [1], "the first hit of the day syncs at once");
  assert.equal(limits.takeHit("gm_shared", t + 1), "cap");

  const batch = [];
  const count = async (k, day, n) => (batch.push(n), 0);
  limits.takeHit("gm_batch", t);
  await limits.syncUsage("gm_batch", count, t);
  for (let i = 0; i < 5; i++) limits.takeHit("gm_batch", t + 1000);
  await limits.syncUsage("gm_batch", count, t + 1000);
  assert.deepEqual(batch, [1], "a small batch waits");
  await limits.syncUsage("gm_batch", count, t + 16_000);
  assert.deepEqual(batch, [1, 5], "and syncs after 15 seconds");

  let fail = true;
  const flaky = async (k, day, n) => {
    if (fail) throw new Error("db down");
    batch.push(n);
    return n;
  };
  limits.takeHit("gm_flaky", t);
  await limits.syncUsage("gm_flaky", flaky, t);
  limits.takeHit("gm_flaky", t + 20_000);
  fail = false;
  await limits.syncUsage("gm_flaky", flaky, t + 20_000);
  assert.equal(batch.at(-1), 2, "hits from a failed sync are kept for the next one");
});
await check("the collector syncs the daily count after each accepted hit", () => {
  const route = readFileSync(join(web, "app", "api", "collect", "route.ts"), "utf8");
  const tail = route.slice(route.indexOf("await appendHit("));
  assert.match(tail, /after\(\(\) => syncUsage\(siteKey,/, "after(() => syncUsage(...)) follows appendHit");
});
await check("unknown site keys are looked up once and cached", async () => {
  let lookups = 0;
  const lookup = async (k) => (lookups++, k === "gm_real");
  assert.equal(await limits.isKnownSite("gm_fake", lookup, 0), false);
  assert.equal(await limits.isKnownSite("gm_fake", lookup, 10_000), false);
  assert.equal(await limits.isKnownSite("gm_real", lookup, 0), true);
  assert.equal(lookups, 2);
  limits.markKnown("gm_new");
  assert.equal(await limits.isKnownSite("gm_new", lookup), true);
  assert.equal(lookups, 2);
});

console.log("\nEmail");
const email = require("./email.js");
await check("Monday note email: escaped HTML, plain text, one-click unsubscribe headers", async () => {
  const msg = email.renderNoteEmail({
    siteName: "Paidly <script>",
    note: { subject: "Paidly: 12 visits", paragraphs: ["12 visits & 3 sign-ups.", "Fix <b>this</b>."] },
    dashboardUrl: "https://getgotmar.com/d/gm_x",
    unsubscribeUrl: "https://getgotmar.com/api/unsubscribe?s=gm_x&t=abc",
  });
  assert.match(msg.html, /Paidly &lt;script&gt;/);
  assert.doesNotMatch(msg.html, /<script>|<b>this/);
  assert.match(msg.text, /12 visits & 3 sign-ups\./);
  assert.equal(msg.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.match(msg.headers["List-Unsubscribe"], /^<https:\/\/getgotmar\.com\/api\/unsubscribe/);
});

console.log("\nAccounts: private-link claim and form posts");
process.env.GOTMAR_SECRET = "test-secret-for-server-checks";
const claim = require("./claim.js");
await check("claim cookie: round trip, then refused when expired, edited, forged or malformed", () => {
  const dash = key("gmd_", 77);
  const now = Date.UTC(2026, 11, 5);
  const cookie = claim.mintClaim(dash, now);
  assert.equal(claim.readClaim(cookie, now + 60_000), dash);
  assert.equal(claim.readClaim(cookie, now + claim.CLAIM_TTL_MS + 1), null, "expired");
  const [k, exp, sig] = cookie.split(".");
  assert.equal(claim.readClaim(`${key("gmd_", 78)}.${exp}.${sig}`, now), null, "another site's key with this signature");
  assert.equal(claim.readClaim(`${k}.${Number(exp) + 1000}.${sig}`, now), null, "expiry pushed later");
  assert.equal(claim.readClaim(`${k}.${now + 365 * 864e5}.${sig}`, now), null, "far-future expiry");
  assert.equal(claim.readClaim(`${k}.${exp}.${"A".repeat(sig.length)}`, now), null, "forged signature");
  for (const bad of [undefined, null, "", "x", "a.b", `${k}.${exp}`, `gm_notadashkey.${exp}.${sig}`]) assert.equal(claim.readClaim(bad, now), null);
  process.env.GOTMAR_SECRET = "a-different-secret";
  assert.equal(claim.readClaim(cookie, now), null, "signed with another secret");
  process.env.GOTMAR_SECRET = "test-secret-for-server-checks";
});

const { sameOrigin } = require("./origin.js");
await check("form posts: the browser's own Sec-Fetch-Site decides; Origin is the fallback", () => {
  const post = (headers) => new Request("https://getgotmar.com/api/sites/claim", { method: "POST", headers });
  // What a real browser sends from a no-referrer dashboard page: same-origin, with Origin: null.
  assert.equal(sameOrigin(post({ "sec-fetch-site": "same-origin", origin: "null" })), true);
  assert.equal(sameOrigin(post({ "sec-fetch-site": "cross-site", origin: "https://getgotmar.com" })), false);
  assert.equal(sameOrigin(post({ "sec-fetch-site": "same-site" })), false, "a sibling subdomain is not this site");
  assert.equal(sameOrigin(post({ "sec-fetch-site": "none" })), false);
  assert.equal(sameOrigin(post({ origin: "https://getgotmar.com" })), true);
  assert.equal(sameOrigin(post({ origin: "https://evil.test" })), false);
  assert.equal(sameOrigin(post({ origin: "null" })), false);
  assert.equal(sameOrigin(post({})), false, "no browser headers at all (curl, scripts)");
});

console.log("\nFirst-run setup");
const indexnow = require("./indexnow.js");
const fakeSite = (files, indexNowStatus = 200) => {
  const posts = [];
  const fetcher = async (url, init) => {
    if (String(url).startsWith("https://api.indexnow.org/")) {
      posts.push(JSON.parse(init.body));
      return new Response("", { status: indexNowStatus });
    }
    const body = files[new URL(url).pathname];
    return body === undefined ? new Response("not found", { status: 404 }) : new Response(body, { status: 200 });
  };
  return { fetcher, posts };
};
const sitemap = (...urls) => `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`;
await check("Bing submission: sends this site's sitemap pages with the key the site serves", async () => {
  const now = Date.UTC(2026, 11, 5, 16, 52);
  const { fetcher, posts } = fakeSite({
    "/gotmar-indexnow.txt": "0123456789abcdef0123456789abcdef\n",
    "/sitemap.xml": sitemap("https://app.test/", "https://app.test/pricing", "https://elsewhere.test/not-ours"),
  });
  const sent = await indexnow.submitIndexNow("https://app.test/any/page", fetcher, now);
  assert.deepEqual(sent, { at: new Date(now).toISOString(), ok: true, urls: 2 });
  assert.deepEqual(posts, [{ host: "app.test", key: "0123456789abcdef0123456789abcdef", keyLocation: "https://app.test/gotmar-indexnow.txt", urlList: ["https://app.test/", "https://app.test/pricing"] }]);
});
await check("Bing submission: says why when the key file or sitemap is missing, or IndexNow refuses", async () => {
  const noKey = fakeSite({ "/sitemap.xml": sitemap("https://app.test/") });
  const a = await indexnow.submitIndexNow("https://app.test", noKey.fetcher);
  assert.equal(a.ok, false);
  assert.equal(a.agentFix, true);
  assert.match(a.message, /gotmar-indexnow\.txt/);
  assert.equal(noKey.posts.length, 0, "nothing is sent without a key");
  const badKey = fakeSite({ "/gotmar-indexnow.txt": "<html>Not found</html>", "/sitemap.xml": sitemap("https://app.test/") });
  assert.equal((await indexnow.submitIndexNow("https://app.test", badKey.fetcher)).ok, false, "an HTML page is not a key");
  const noMap = fakeSite({ "/gotmar-indexnow.txt": "0123456789abcdef" });
  const b = await indexnow.submitIndexNow("https://app.test", noMap.fetcher);
  assert.equal(b.agentFix, true);
  assert.match(b.message, /sitemap\.xml/);
  const refused = fakeSite({ "/gotmar-indexnow.txt": "0123456789abcdef", "/sitemap.xml": sitemap("https://app.test/") }, 403);
  const c = await indexnow.submitIndexNow("https://app.test", refused.fetcher);
  assert.equal(c.ok, false);
  assert.equal(c.agentFix, undefined);
  assert.match(c.message, /key file/);
});

const setup = require("./setup.js");
await check("setup checklist: one current step at a time, each done step carries when it happened", () => {
  const t0 = Date.UTC(2026, 11, 5, 10, 0);
  const min = 60_000;
  const site = { siteKey: key("gm_", 5), name: "app", createdAt: new Date(t0).toISOString() };
  const ids = (s) => s.steps.filter((x) => x.done).map((x) => x.id);

  let s = setup.computeSetup(site, [], "/d/x", t0 + min);
  assert.deepEqual(ids(s), ["create"]);
  assert.equal(s.steps[0].at, t0);
  assert.equal(s.current.id, "install");
  assert.equal(s.current.copy.text, setup.AGENT_SETUP_PROMPT);
  assert.equal(s.live, true, "waiting for the first visit: the page refreshes itself");

  // First visit arrives; the automatic audit has just started.
  const hits = [{ kind: "view", ts: t0 + 5 * min, host: "app.test", path: "/" }];
  site.siteUrl = "https://app.test";
  site.autoSetupAt = new Date(t0 + 5 * min).toISOString();
  s = setup.computeSetup(site, hits, "/d/x", t0 + 6 * min);
  assert.equal(s.steps[1].at, t0 + 5 * min);
  assert.equal(s.current.id, "audit");
  assert.ok(s.current.waiting && !s.current.run, "working on it: no button yet");
  // If the automatic run never finishes, the button comes back.
  s = setup.computeSetup(site, hits, "/d/x", t0 + 5 * min + setup.AUTO_SETUP_WINDOW_MS + 1);
  assert.equal(s.current.run.job, "audit");
  assert.equal(s.live, false);

  // The first hit ages out of the 28-day window: the saved time keeps the step done.
  site.firstHitAt = new Date(t0 + 5 * min).toISOString();
  assert.equal(setup.computeSetup(site, [], "/d/x", t0 + 40 * 864e5).steps[1].done, true);

  site.lastAudit = { grade: "B", fetchedAt: new Date(t0 + 7 * min).toISOString(), finalUrl: "https://app.test/", facts: {} };
  site.indexNow = { at: new Date(t0 + 8 * min).toISOString(), ok: false, agentFix: true, message: "Your live site doesn’t serve /gotmar-indexnow.txt yet." };
  s = setup.computeSetup(site, hits, "/d/x", t0 + 20 * min);
  assert.match(s.steps[2].doneText, /grade B/);
  assert.equal(s.steps[2].at, t0 + 7 * min);
  assert.equal(s.current.id, "bing");
  assert.match(s.current.problem, /gotmar-indexnow/);
  assert.equal(s.current.copy.text, setup.CRAWL_FILES_PROMPT);
  assert.equal(s.current.run.job, "indexnow");

  site.indexNow = { at: new Date(t0 + 9 * min).toISOString(), ok: true, urls: 12 };
  s = setup.computeSetup(site, hits, "/d/x", t0 + 20 * min);
  assert.equal(s.steps[3].doneText, "12 pages sent to Bing");
  assert.equal(s.steps[3].at, t0 + 9 * min);
  assert.equal(s.current.id, "google");
  assert.equal(s.current.copy.text, setup.GOOGLE_TAG_PROMPT);

  // Googlebot shows up and a launch link brings someone. Being crawled is not being verified:
  // the Google step stays open, says Google already found the site, and offers a way to confirm.
  const launchSource = globalThis.__gotmarAudit.LAUNCH_CHANNELS[0].sourceNames[0];
  const later = [
    ...hits,
    { kind: "bot", ts: t0 + 30 * min, bot: { name: "Googlebot" }, path: "/" },
    { kind: "view", ts: t0 + 45 * min, host: "app.test", path: "/", src: { name: launchSource } },
  ];
  s = setup.computeSetup(site, later, "/d/x", t0 + 60 * min);
  assert.equal(s.current.id, "google");
  assert.match(s.current.body, /already found/);
  assert.ok(s.current.confirm, "an owner who verified by DNS can say so");

  // The verification tag appears on the live site: done, timed by the audit that saw it.
  site.lastAudit = { ...site.lastAudit, fetchedAt: new Date(t0 + 50 * min).toISOString(), facts: { googleVerification: true } };
  s = setup.computeSetup(site, later, "/d/x", t0 + 60 * min);
  assert.deepEqual(ids(s), ["create", "install", "audit", "bing", "google", "launch"]);
  assert.equal(s.steps[4].doneText, "Google verification is live");
  assert.equal(s.steps[4].at, t0 + 50 * min);
  assert.equal(s.steps[5].at, t0 + 45 * min);
  assert.equal(s.current, null);

  // Or the owner confirms they verified another way.
  site.lastAudit = { ...site.lastAudit, facts: {} };
  site.googleConfirmedAt = new Date(t0 + 55 * min).toISOString();
  s = setup.computeSetup(site, later, "/d/x", t0 + 60 * min);
  assert.equal(s.steps[4].done, true);
  assert.equal(s.steps[4].at, t0 + 55 * min);
});

console.log("\nClean numbers and names");
const hitClean = require("./hit-clean.js");
await check("scanner probes are counted as crawlers, not visits", () => {
  const view = (path, extra = {}) => ({ kind: "view", ts: 1, host: "app.test", path, ...extra });
  for (const p of ["/.env", "/.git/config", "/.well-known/security.txt", "/ads.txt", "/humans.txt", "/wp-login.php", "/wordpress", "/pro%5C", "/xmlrpc.php"]) {
    const c = hitClean.cleanHit(view(p));
    assert.equal(c.kind, "bot", p);
    assert.equal(c.bot.name, "Scanner");
  }
  for (const p of ["/", "/pricing", "/blog/how-to-get-paid", "/docs", "/d/abc", "/wp"]) assert.equal(hitClean.cleanHit(view(p)).kind, "view", p);
});

await check("the site's own subdomains and the owner's hosting dashboard are not traffic sources", () => {
  const view = (name, type = "referral") => ({ kind: "view", ts: 1, host: "app.test", path: "/", ref: name, src: { type, name } });
  for (const name of ["accounts.app.test", "www.app.test", "vercel.com", "app.netlify.com"]) {
    const c = hitClean.cleanHit(view(name));
    assert.equal(c.kind, "view");
    assert.equal(c.src, undefined, name);
    assert.equal(c.ref, undefined, name);
  }
  assert.equal(hitClean.cleanHit(view("news.site.example")).src.name, "news.site.example");
  assert.equal(hitClean.cleanHit(view("notapp.test")).src.name, "notapp.test", "a different domain that only ends the same");
  assert.equal(hitClean.cleanHit(view("Google", "search")).src.name, "Google");
  // A campaign named after the site is still a campaign the owner chose.
  assert.equal(hitClean.cleanHit(view("app.test", "campaign")).src.name, "app.test");
});

const siteName = require("./site-name.js");
await check("a site is shown under its brand or domain, not its package.json name", () => {
  const audit = (title) => ({ finalUrl: "https://tidyinvoice.example/", facts: { title } });
  assert.equal(siteName.siteLabel({ name: "@acme/web", lastAudit: audit("Tidy Invoice: invoices that chase late payers") }), "Tidy Invoice");
  assert.equal(siteName.siteLabel({ name: "vite-react-starter", lastAudit: audit("Get paid on time | Tidy Invoice") }), "Tidy Invoice");
  assert.equal(siteName.siteLabel({ name: "web", siteUrl: "https://www.tidyinvoice.example" }), "tidyinvoice.example");
  assert.equal(siteName.siteLabel({ name: "My app" }), "My app");
  assert.equal(siteName.siteLabel({ name: "Tidy Invoice" }), "Tidy Invoice", "a real name from registration is kept");
  // The owner's own name always wins, even if it looks like a package name.
  assert.equal(siteName.siteLabel({ name: "tidy", nameSet: true, lastAudit: audit("Tidy Invoice: x") }), "tidy");
  // A title with no short brand part falls back to the domain.
  assert.equal(siteName.siteLabel({ name: "app", siteUrl: "https://x.example", lastAudit: audit("The fastest way to send invoices and get paid on time") }), "x.example");
});

const weekly = require("./weekly.js");
await check("the Monday note goes out on Mondays, once, and catches up after a missed Monday", () => {
  const DAY = 864e5;
  const monday = Date.UTC(2026, 11, 7, 13, 0); // Monday 7 Dec 2026
  assert.equal(new Date(monday).getUTCDay(), 1);
  const owner = { ownerEmail: "a@example.test" };
  assert.equal(weekly.noteDue({ ...owner }, monday), true, "first Monday after joining");
  assert.equal(weekly.noteDue({ ...owner }, monday - DAY), false, "not on a Sunday");
  assert.equal(weekly.noteDue({ ...owner, lastNoteSentAt: new Date(monday - 7 * DAY).toISOString() }, monday), true);
  assert.equal(weekly.noteDue({ ...owner, lastNoteSentAt: new Date(monday).toISOString() }, monday + 3600e3), false, "never twice in a day");
  assert.equal(weekly.noteDue({ ...owner, lastNoteSentAt: new Date(monday - 7 * DAY).toISOString() }, monday + 2 * DAY), true, "missed Monday: catch up");
  assert.equal(weekly.noteDue({ ...owner, lastNoteSentAt: new Date(monday).toISOString() }, monday + 2 * DAY), false);
  assert.equal(weekly.noteDue({ ...owner, emailOff: true }, monday), false, "unsubscribed");
  assert.equal(weekly.noteDue({}, monday), false, "no account, no email");
  // Audits keep their own weekly clock, whatever the day.
  assert.equal(weekly.auditDue({}, monday - DAY), true);
  assert.equal(weekly.auditDue({ lastWeeklyAt: new Date(monday - 2 * DAY).toISOString() }, monday), false);
  assert.equal(weekly.auditDue({ lastWeeklyAt: new Date(monday - 7 * DAY).toISOString() }, monday), true);
});

console.log(`\n${passed} server checks passed`);
process.exit(0);
