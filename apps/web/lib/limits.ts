/**
 * Collector abuse limits, per site key (hits come from the customer's server, so the IP is theirs,
 * not a visitor's: per-site is the right axis).
 *
 * In memory, per server instance. On serverless each warm instance has its own budget, so the real
 * ceiling is a multiple of these numbers; good enough to stop a runaway loop or a flood from one key.
 * For a hard global cap, count in the database (see README, "Collector limits").
 */

const PER_MINUTE = Number(process.env.GOTMAR_RATE_PER_MIN ?? 1200);
const PER_DAY = Number(process.env.GOTMAR_DAILY_CAP ?? 200_000);
const MAX_TRACKED = 50_000;

interface Bucket {
  tokens: number;
  at: number;
  day: string;
  dayCount: number;
}

const buckets = new Map<string, Bucket>();

export type LimitResult = "ok" | "rate" | "cap";

export function takeHit(siteKey: string, now = Date.now()): LimitResult {
  const day = new Date(now).toISOString().slice(0, 10);
  let b = buckets.get(siteKey);
  if (!b) {
    if (buckets.size >= MAX_TRACKED) {
      // Drop the oldest entry (Map keeps insertion order).
      const first = buckets.keys().next().value;
      if (first !== undefined) buckets.delete(first);
    }
    b = { tokens: PER_MINUTE, at: now, day, dayCount: 0 };
    buckets.set(siteKey, b);
  }
  // Token bucket: refills PER_MINUTE tokens per minute, bursts up to PER_MINUTE.
  b.tokens = Math.min(PER_MINUTE, b.tokens + ((now - b.at) / 60_000) * PER_MINUTE);
  b.at = now;
  if (b.day !== day) {
    b.day = day;
    b.dayCount = 0;
  }
  if (b.dayCount >= PER_DAY) return "cap";
  if (b.tokens < 1) return "rate";
  b.tokens -= 1;
  b.dayCount += 1;
  return "ok";
}

/** Known/unknown site keys, cached so the collector doesn't hit storage for every request. */
const known = new Map<string, { exists: boolean; at: number }>();
const KNOWN_TTL = 5 * 60_000;
const UNKNOWN_TTL = 30_000;

export async function isKnownSite(siteKey: string, lookup: (k: string) => Promise<boolean>, now = Date.now()): Promise<boolean> {
  const c = known.get(siteKey);
  if (c && now - c.at < (c.exists ? KNOWN_TTL : UNKNOWN_TTL)) return c.exists;
  const exists = await lookup(siteKey);
  if (known.size >= MAX_TRACKED) {
    const first = known.keys().next().value;
    if (first !== undefined) known.delete(first);
  }
  known.set(siteKey, { exists, at: now });
  return exists;
}

/** After `gotmar init` registers a site, let its first hit through immediately. */
export function markKnown(siteKey: string): void {
  known.set(siteKey, { exists: true, at: Date.now() });
}
