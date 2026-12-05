/**
 * Collector abuse limits, per site key (hits come from the customer's server, so the IP is theirs,
 * not a visitor's: per-site is the right axis).
 *
 * - Per-minute rate: a token bucket in memory, per server instance. It stops a runaway loop or a
 *   burst from one key; on serverless each warm instance has its own bucket.
 * - Daily cap: global. Each instance counts locally and adds its count to the database's shared
 *   per-day total (gotmar_usage) every SYNC_EVERY hits or SYNC_MS, so all instances together stop
 *   close to the cap (overshoot is at most one unsynced batch per instance).
 */

const PER_MINUTE = Number(process.env.GOTMAR_RATE_PER_MIN ?? 1200);
const PER_DAY = Number(process.env.GOTMAR_DAILY_CAP ?? 200_000);
const MAX_TRACKED = 50_000;
const SYNC_EVERY = 100;
const SYNC_MS = 15_000;

interface Bucket {
  tokens: number;
  at: number;
}

interface Usage {
  day: string;
  /** The shared total for the day, as of the last sync (includes this instance's synced hits). */
  synced: number;
  /** Hits taken here since the last sync. */
  pending: number;
  /** When the last sync started; 0 = never this day, so the first hit syncs at once. */
  syncedAt: number;
  syncing: boolean;
}

const buckets = new Map<string, Bucket>();
const usage = new Map<string, Usage>();

export type LimitResult = "ok" | "rate" | "cap";

/** Bounded map insert: drops the oldest entry (Maps keep insertion order). */
function remember<V>(map: Map<string, V>, key: string, value: V): V {
  if (!map.has(key) && map.size >= MAX_TRACKED) {
    const first = map.keys().next().value;
    if (first !== undefined) map.delete(first);
  }
  map.set(key, value);
  return value;
}

function usageFor(siteKey: string, day: string): Usage {
  const u = usage.get(siteKey);
  if (u && u.day === day) return u;
  return remember(usage, siteKey, { day, synced: 0, pending: 0, syncedAt: 0, syncing: false });
}

export function takeHit(siteKey: string, now = Date.now()): LimitResult {
  const day = new Date(now).toISOString().slice(0, 10);
  const u = usageFor(siteKey, day);
  if (u.synced + u.pending >= PER_DAY) return "cap";

  const b = buckets.get(siteKey) ?? remember(buckets, siteKey, { tokens: PER_MINUTE, at: now });
  // Token bucket: refills PER_MINUTE tokens per minute, bursts up to PER_MINUTE.
  b.tokens = Math.min(PER_MINUTE, b.tokens + ((now - b.at) / 60_000) * PER_MINUTE);
  b.at = now;
  if (b.tokens < 1) return "rate";
  b.tokens -= 1;
  u.pending += 1;
  return "ok";
}

/**
 * Adds this instance's unsynced hits to the shared daily total when a batch is due. Call after the
 * response is sent. `add` returns the new shared total. On failure the hits stay pending and are
 * retried with the next batch; the cap then falls back to this instance's own count.
 */
export async function syncUsage(
  siteKey: string,
  add: (siteKey: string, day: string, n: number) => Promise<number>,
  now = Date.now(),
): Promise<void> {
  const u = usage.get(siteKey);
  if (!u || u.syncing || u.pending === 0) return;
  if (u.syncedAt !== 0 && u.pending < SYNC_EVERY && now - u.syncedAt < SYNC_MS) return;
  const n = u.pending;
  u.pending = 0;
  u.syncing = true;
  u.syncedAt = now;
  try {
    const total = await add(siteKey, u.day, n);
    u.synced = Math.max(u.synced + n, total);
  } catch (err) {
    console.warn(`[gotmar] usage sync failed for ${siteKey}: ${(err as Error)?.message ?? err}`);
    u.pending += n;
  } finally {
    u.syncing = false;
  }
}

/** Known/unknown site keys, cached so the collector doesn't hit storage for every request. */
const known = new Map<string, { exists: boolean; at: number }>();
const KNOWN_TTL = 5 * 60_000;
const UNKNOWN_TTL = 30_000;

export async function isKnownSite(siteKey: string, lookup: (k: string) => Promise<boolean>, now = Date.now()): Promise<boolean> {
  const c = known.get(siteKey);
  if (c && now - c.at < (c.exists ? KNOWN_TTL : UNKNOWN_TTL)) return c.exists;
  const exists = await lookup(siteKey);
  remember(known, siteKey, { exists, at: now });
  return exists;
}

/** After `gotmar init` registers a site, let its first hit through immediately. */
export function markKnown(siteKey: string): void {
  remember(known, siteKey, { exists: true, at: Date.now() });
}

// ---------------------------------------------------------------- Public endpoints

/**
 * Per-caller limits for public endpoints that write shared documents or fetch other sites (audit,
 * CLI login, waitlist, site registration). A fixed one-minute window per (route, caller), held in
 * memory only: the caller's IP is never written to storage or logs. Per instance, like the
 * collector bucket, so it slows abuse rather than setting an exact global ceiling.
 */
/** Free audits per caller per minute, shared by /api/audit and the /audit page. Each fetches several URLs. */
export const AUDITS_PER_MINUTE = 6;

const windows = new Map<string, { n: number; start: number }>();

export function allowRequest(route: string, caller: string, perMinute: number, now = Date.now()): boolean {
  const key = `${route}|${caller}`;
  const w = windows.get(key);
  if (!w || now - w.start >= 60_000) {
    remember(windows, key, { n: 1, start: now });
    return true;
  }
  if (w.n >= perMinute) return false;
  w.n += 1;
  return true;
}

/** The caller's IP as Vercel reports it (Vercel sets both headers itself; clients can't add to them). */
export function callerIp(headers: Headers): string {
  return headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export function tooManyRequests(): Response {
  return Response.json({ error: "Too many requests. Try again in a minute." }, { status: 429, headers: { "retry-after": "60" } });
}
