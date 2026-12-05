/**
 * Short-lived signed tokens for the click-map overlay. The dashboard mints one; the
 * customer's site passes it back through its /_gotmar relay. The dashboard key never
 * leaves getgotmar.com, and a leaked token expires within the hour and only reads one site's
 * aggregate click counts.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const TTL_MS = 60 * 60 * 1000;

let cached: string | null = null;
export function secret(): string {
  if (process.env.GOTMAR_SECRET) return process.env.GOTMAR_SECRET;
  if (cached) return cached;
  // Each serverless instance would make its own random secret, breaking every signed link.
  if (process.env.NODE_ENV === "production" && process.env.GOTMAR_ALLOW_FILE_STORE !== "1") {
    throw new Error("GOTMAR_SECRET is not set. Generate one with: openssl rand -hex 32");
  }
  // Prototype: persist a random secret next to the data. Production: set GOTMAR_SECRET.
  const dir = process.env.GOTMAR_DATA_DIR ?? path.join(process.cwd(), ".data");
  const file = path.join(dir, "secret");
  try {
    cached = readFileSync(file, "utf8").trim();
  } catch {
    cached = randomBytes(32).toString("hex");
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, cached, { mode: 0o600 });
  }
  return cached;
}

const sign = (siteKey: string, exp: number) => createHmac("sha256", secret()).update(`clickmap.${siteKey}.${exp}`).digest("base64url");

export function mintViewToken(siteKey: string, now = Date.now()): string {
  const exp = now + TTL_MS;
  return `${exp}.${sign(siteKey, exp)}`;
}

export function verifyViewToken(siteKey: string, token: string, now = Date.now()): boolean {
  const [expStr, sig] = token.split(".");
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < now || exp > now + TTL_MS + 60_000 || !sig) return false;
  const want = Buffer.from(sign(siteKey, exp));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Unsubscribe link for the Monday note: no expiry, one site. */
export function unsubscribeToken(siteKey: string): string {
  return createHmac("sha256", secret()).update(`unsubscribe.${siteKey}`).digest("base64url").slice(0, 32);
}

export function verifyUnsubscribeToken(siteKey: string, token: string): boolean {
  const want = Buffer.from(unsubscribeToken(siteKey));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}
