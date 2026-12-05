/**
 * "Save this site to my account" started from a private dashboard link by someone who isn't signed
 * in yet. The site is remembered in a short-lived signed cookie while they sign up or sign in, and
 * attached when they come back (GET /api/sites/claim).
 *
 * Why a cookie and not ?redirect_url=/d/<private key>: the key stays out of sign-in URLs, browser
 * history and anything Clerk logs. Why it's safe to finish with a GET: the cookie is only ever set
 * by a same-origin POST that carried the private key, so another site can't plant a claim.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { secret } from "./token";

export const CLAIM_COOKIE = "gotmar_claim";
export const CLAIM_TTL_MS = 30 * 60 * 1000;
/** Where sign-in and sign-up return to when a claim is waiting. */
export const CLAIM_FINISH_PATH = "/api/sites/claim";

const KEY_RE = /^gmd_[a-f0-9]{48}$/;
const sign = (payload: string) => createHmac("sha256", secret()).update(`claim.${payload}`).digest("base64url");

export function mintClaim(dashboardKey: string, now = Date.now()): string {
  const payload = `${dashboardKey}.${now + CLAIM_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

/** The dashboard key from a claim cookie, or null if it's missing, expired or not ours. */
export function readClaim(raw: string | undefined | null, now = Date.now()): string | null {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [key, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!KEY_RE.test(key) || !Number.isFinite(exp) || exp < now || exp > now + CLAIM_TTL_MS + 60_000) return null;
  const want = Buffer.from(sign(`${key}.${expStr}`));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? key : null;
}

export const claimCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: CLAIM_TTL_MS / 1000,
};
