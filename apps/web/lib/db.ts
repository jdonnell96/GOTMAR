/**
 * Storage backends. Everything in lib/store.ts goes through this interface.
 *
 * - Postgres when DATABASE_URL is set (production: Supabase, Neon, RDS…). Tables are created on
 *   first use, or run db/schema.sql in your database's SQL editor before the first deploy.
 * - JSON/NDJSON files under GOTMAR_DATA_DIR (default apps/web/.data) otherwise: local development
 *   and tests. Refused in production unless GOTMAR_ALLOW_FILE_STORE=1, because serverless file
 *   systems are not shared or kept.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import type postgresType from "postgres";

export interface SiteRow {
  siteKey: string;
  dashboardKeyHash: string;
  ownerId?: string;
}

export interface Backend {
  kind: "postgres" | "file";
  getSite<S extends SiteRow>(siteKey: string): Promise<S | null>;
  getSiteByDashboardHash<S extends SiteRow>(hash: string): Promise<S | null>;
  listSitesByOwner<S extends SiteRow>(ownerId: string): Promise<S[]>;
  listSites<S extends SiteRow>(): Promise<S[]>;
  /** False when the site key already exists. */
  insertSite<S extends SiteRow>(site: S): Promise<boolean>;
  /** Atomic read-modify-write of one site. Returns null when it doesn't exist. */
  updateSite<S extends SiteRow, R>(siteKey: string, change: (site: S) => R): Promise<{ result: R } | null>;
  appendHit(siteKey: string, hit: { ts: number }): Promise<void>;
  readHits<H>(siteKey: string, sinceTs: number): Promise<H[]>;
  pruneHits(beforeTs: number): Promise<number>;
  /** Adds n to a site's hit count for one UTC day (YYYY-MM-DD) and returns the new total, across all servers. */
  addUsage(siteKey: string, day: string, n: number): Promise<number>;
  /** Small JSON documents (CLI tokens, device codes, waitlist). */
  readDoc<T>(name: string, fallback: T): Promise<T>;
  /** Atomic read-modify-write of a document. */
  updateDoc<T, R>(name: string, fallback: T, change: (doc: T) => R): Promise<R>;
  ping(): Promise<void>;
}

// ------------------------------------------------------------------ Postgres

const SCHEMA = [
  `create table if not exists gotmar_sites (
     site_key text primary key,
     dashboard_key_hash text not null unique,
     owner_id text,
     doc jsonb not null,
     created_at timestamptz not null default now()
   )`,
  `create index if not exists gotmar_sites_owner on gotmar_sites (owner_id)`,
  `create table if not exists gotmar_hits (
     id bigserial primary key,
     site_key text not null,
     ts bigint not null,
     hit jsonb not null
   )`,
  `create index if not exists gotmar_hits_site_ts on gotmar_hits (site_key, ts)`,
  `create index if not exists gotmar_hits_ts on gotmar_hits (ts)`,
  `create table if not exists gotmar_docs (
     name text primary key,
     value jsonb not null,
     updated_at timestamptz not null default now()
   )`,
  // Daily hit counts per site, shared by every server instance for the collector's daily cap.
  `create table if not exists gotmar_usage (
     site_key text not null,
     day text not null,
     count bigint not null default 0,
     primary key (site_key, day)
   )`,
  // Row-level security with no policies: hosts like Supabase expose the public schema over a REST API,
  // and this shuts that out. The app's own connection (the table owner) is not affected.
  `alter table gotmar_sites enable row level security`,
  `alter table gotmar_hits enable row level security`,
  `alter table gotmar_docs enable row level security`,
  `alter table gotmar_usage enable row level security`,
];

/** The UTC day of a timestamp, as gotmar_usage stores it. */
const dayOf = (ts: number) => new Date(ts).toISOString().slice(0, 10);

type Sql = postgresType.Sql;
const g = globalThis as unknown as { __gotmarSql?: Sql; __gotmarSchema?: Promise<void> };

async function client(): Promise<Sql> {
  if (!g.__gotmarSql) {
    const { default: postgres } = await import("postgres");
    g.__gotmarSql = postgres(process.env.DATABASE_URL!, {
      max: Number(process.env.GOTMAR_DB_POOL ?? 5),
      idle_timeout: 20,
      // Transaction-mode poolers (Supabase :6543, PgBouncer) don't support prepared statements.
      prepare: false,
      onnotice: () => {},
    });
  }
  return g.__gotmarSql;
}

export async function migrate(sql?: Sql): Promise<void> {
  const db = sql ?? (await client());
  for (const statement of SCHEMA) {
    try {
      await db.unsafe(statement);
    } catch (err) {
      // Two cold starts creating the same table at once: the loser sees a duplicate error. Fine.
      const code = (err as { code?: string }).code;
      if (code !== "42P07" && code !== "23505" && code !== "42710") throw err;
    }
  }
}

async function ready(): Promise<Sql> {
  const sql = await client();
  g.__gotmarSchema ??= migrate(sql).catch((err) => {
    g.__gotmarSchema = undefined;
    throw err;
  });
  await g.__gotmarSchema;
  return sql;
}

const pg: Backend = {
  kind: "postgres",
  async getSite(siteKey) {
    const sql = await ready();
    const rows = await sql`select doc from gotmar_sites where site_key = ${siteKey}`;
    return (rows[0]?.doc as never) ?? null;
  },
  async getSiteByDashboardHash(hash) {
    const sql = await ready();
    const rows = await sql`select doc from gotmar_sites where dashboard_key_hash = ${hash}`;
    return (rows[0]?.doc as never) ?? null;
  },
  async listSitesByOwner(ownerId) {
    const sql = await ready();
    const rows = await sql`select doc from gotmar_sites where owner_id = ${ownerId} order by created_at`;
    return rows.map((r) => r.doc as never);
  },
  async listSites() {
    const sql = await ready();
    const rows = await sql`select doc from gotmar_sites order by created_at`;
    return rows.map((r) => r.doc as never);
  },
  async insertSite(site) {
    const sql = await ready();
    const rows = await sql`
      insert into gotmar_sites (site_key, dashboard_key_hash, owner_id, doc)
      values (${site.siteKey}, ${site.dashboardKeyHash}, ${site.ownerId ?? null}, ${sql.json(site as never)})
      on conflict do nothing
      returning site_key`;
    return rows.length > 0;
  },
  async updateSite(siteKey, change) {
    const sql = await ready();
    return sql.begin(async (tx) => {
      const rows = await tx`select doc from gotmar_sites where site_key = ${siteKey} for update`;
      if (!rows.length) return null;
      const site = rows[0].doc as never;
      const result = change(site);
      const s = site as SiteRow;
      await tx`update gotmar_sites set doc = ${tx.json(site)}, owner_id = ${s.ownerId ?? null} where site_key = ${siteKey}`;
      return { result };
    }) as never;
  },
  async appendHit(siteKey, hit) {
    const sql = await ready();
    await sql`insert into gotmar_hits (site_key, ts, hit) values (${siteKey}, ${hit.ts}, ${sql.json(hit as never)})`;
  },
  async readHits(siteKey, sinceTs) {
    const sql = await ready();
    const rows = await sql`select hit from gotmar_hits where site_key = ${siteKey} and ts >= ${sinceTs} order by id`;
    return rows.map((r) => r.hit as never);
  },
  async pruneHits(beforeTs) {
    const sql = await ready();
    const res = await sql`delete from gotmar_hits where ts < ${beforeTs}`;
    await sql`delete from gotmar_usage where day < ${dayOf(beforeTs)}`;
    return res.count;
  },
  async addUsage(siteKey, day, n) {
    const sql = await ready();
    const rows = await sql`
      insert into gotmar_usage (site_key, day, count) values (${siteKey}, ${day}, ${n})
      on conflict (site_key, day) do update set count = gotmar_usage.count + excluded.count
      returning count`;
    return Number(rows[0].count);
  },
  async readDoc(name, fallback) {
    const sql = await ready();
    const rows = await sql`select value from gotmar_docs where name = ${name}`;
    return rows.length ? (rows[0].value as never) : fallback;
  },
  async updateDoc(name, fallback, change) {
    const sql = await ready();
    return sql.begin(async (tx) => {
      // Make sure the row exists so it can be locked.
      await tx`insert into gotmar_docs (name, value) values (${name}, ${tx.json(fallback as never)}) on conflict do nothing`;
      const rows = await tx`select value from gotmar_docs where name = ${name} for update`;
      const doc = rows[0].value as never;
      const result = change(doc);
      await tx`update gotmar_docs set value = ${tx.json(doc)}, updated_at = now() where name = ${name}`;
      return result;
    }) as never;
  },
  async ping() {
    const sql = await ready();
    await sql`select 1`;
  },
};

// ------------------------------------------------------------------ Files (development)
// Paths here are only known at run time. turbopackIgnore stops the production build from tracing
// (and bundling) the whole project for them: the file store is for local development.

const dataDir = () => process.env.GOTMAR_DATA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), ".data");
const SITES = "sites.json";

// Serialize writes within this process.
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

async function readJson<T>(name: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dataDir(), name), "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(name: string, value: unknown): Promise<void> {
  await fs.mkdir(/*turbopackIgnore: true*/ dataDir(), { recursive: true });
  const file = path.join(/*turbopackIgnore: true*/ dataDir(), name);
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(/*turbopackIgnore: true*/ tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  await fs.rename(/*turbopackIgnore: true*/ tmp, file);
}

const docFile = (name: string) => `${name.replace(/[^a-z0-9-]/gi, "")}.json`;
const eventsDir = () => path.join(/*turbopackIgnore: true*/ dataDir(), "events");

const files: Backend = {
  kind: "file",
  async getSite(siteKey) {
    return ((await readJson<Record<string, never>>(SITES, {}))[siteKey] as never) ?? null;
  },
  async getSiteByDashboardHash(hash) {
    const sites = Object.values(await readJson<Record<string, SiteRow>>(SITES, {}));
    return (sites.find((s) => s.dashboardKeyHash === hash) as never) ?? null;
  },
  async listSitesByOwner(ownerId) {
    const sites = Object.values(await readJson<Record<string, SiteRow & { createdAt?: string }>>(SITES, {}));
    return sites.filter((s) => s.ownerId === ownerId).sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "")) as never;
  },
  async listSites() {
    return Object.values(await readJson<Record<string, never>>(SITES, {}));
  },
  insertSite(site) {
    return serialized(async () => {
      const sites = await readJson<Record<string, SiteRow>>(SITES, {});
      if (sites[site.siteKey]) return false;
      if (Object.values(sites).some((s) => s.dashboardKeyHash === site.dashboardKeyHash)) return false;
      sites[site.siteKey] = site;
      await writeJson(SITES, sites);
      return true;
    });
  },
  updateSite(siteKey, change) {
    return serialized(async () => {
      const sites = await readJson<Record<string, never>>(SITES, {});
      if (!sites[siteKey]) return null;
      const result = change(sites[siteKey]);
      await writeJson(SITES, sites);
      return { result };
    });
  },
  async appendHit(siteKey, hit) {
    await fs.mkdir(/*turbopackIgnore: true*/ eventsDir(), { recursive: true });
    await fs.appendFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ eventsDir(), `${siteKey}.ndjson`), JSON.stringify(hit) + "\n");
  },
  async readHits(siteKey, sinceTs) {
    let text = "";
    try {
      text = await fs.readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ eventsDir(), `${siteKey}.ndjson`), "utf8");
    } catch {
      return [];
    }
    const out: never[] = [];
    for (const line of text.split("\n")) {
      if (!line) continue;
      try {
        const hit = JSON.parse(line);
        if (hit.ts >= sinceTs) out.push(hit as never);
      } catch {}
    }
    return out;
  },
  async pruneHits(beforeTs) {
    let removed = 0;
    let names: string[] = [];
    try {
      names = (await fs.readdir(/*turbopackIgnore: true*/ eventsDir())).filter((n) => n.endsWith(".ndjson"));
    } catch {
      return 0;
    }
    for (const name of names) {
      const file = path.join(/*turbopackIgnore: true*/ eventsDir(), name);
      const lines = (await fs.readFile(/*turbopackIgnore: true*/ file, "utf8")).split("\n").filter(Boolean);
      const keep = lines.filter((l) => {
        try {
          return JSON.parse(l).ts >= beforeTs;
        } catch {
          return false;
        }
      });
      removed += lines.length - keep.length;
      if (keep.length !== lines.length) await fs.writeFile(/*turbopackIgnore: true*/ file, keep.map((l) => l + "\n").join(""));
    }
    return removed;
  },
  addUsage(siteKey, day, n) {
    return files.updateDoc<Record<string, number>, number>("usage", {}, (doc) => {
      const key = `${siteKey}:${day}`;
      doc[key] = (doc[key] ?? 0) + n;
      return doc[key];
    });
  },
  readDoc(name, fallback) {
    return readJson(docFile(name), fallback);
  },
  updateDoc(name, fallback, change) {
    return serialized(async () => {
      const doc = await readJson(docFile(name), fallback);
      const result = change(doc);
      await writeJson(docFile(name), doc);
      return result;
    });
  },
  async ping() {
    await fs.mkdir(/*turbopackIgnore: true*/ dataDir(), { recursive: true });
  },
};

export class StorageConfigError extends Error {}

export function backend(): Backend {
  if (process.env.DATABASE_URL) return pg;
  if (process.env.NODE_ENV === "production" && process.env.GOTMAR_ALLOW_FILE_STORE !== "1") {
    throw new StorageConfigError("DATABASE_URL is not set. Production needs Postgres (set GOTMAR_ALLOW_FILE_STORE=1 only for a single long-running server).");
  }
  return files;
}
