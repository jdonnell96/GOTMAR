// Server library checks that don't need the web app running:
//   storage (file store and real Postgres via PGlite), SSRF guard, collector limits, email.
// Usage: node scripts/server-test.mjs   (also run by `npm test`)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
const libs = ["store.ts", "db.ts", "guard.ts", "limits.ts", "email.ts"].map((f) => join(web, "lib", f));
execFileSync(process.execPath, [tsc, ...libs, "--outDir", out, "--rootDir", join(web, "lib"), "--module", "commonjs", "--moduleResolution", "node", "--target", "es2022", "--esModuleInterop", "--skipLibCheck", "--strict"], { stdio: "inherit" });
const require = createRequire(join(out, "x.js"));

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

console.log(`\n${passed} server checks passed`);
process.exit(0);
