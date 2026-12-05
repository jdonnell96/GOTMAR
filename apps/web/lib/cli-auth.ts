/**
 * `gotmar login`: a device-code sign-in, like `gh auth login` or `vercel login`.
 *
 * 1. The CLI asks for a device code (secret, kept by the CLI) and a short user code (shown to the person).
 * 2. The person opens /cli/authorize?code=ABCD-EFGH, signs in, checks the code matches their terminal, approves.
 * 3. The CLI polls with the device code and receives a CLI token once, which it stores in ~/.gotmar.
 *
 * Only hashes of device codes and tokens are stored.
 */
import { randomBytes, randomInt } from "node:crypto";
import { hashKey, readDoc, updateDoc } from "./store";

const DEVICE_DOC = "device-codes";
const TOKEN_DOC = "cli-tokens";
export const DEVICE_TTL_MS = 10 * 60 * 1000;
export const POLL_INTERVAL_S = 3;
/** A CLI token works for this long; `gotmar login` again after that. */
export const CLI_TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000;
export const CLI_TOKEN_RE = /^gmu_[a-f0-9]{48}$/;
const USER_CODE_RE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/;
const ALPHABET = "BCDFGHJKLMNPQRSTVWXZ"; // no vowels (no accidental words), no 0/O or 1/I

interface DeviceRecord {
  userCode: string;
  expiresAt: number;
  approvedBy?: { id: string; email: string | null };
}
interface TokenRecord {
  userId: string;
  email: string | null;
  createdAt: string;
  lastUsedAt?: string;
}

function dropExpired(devices: Record<string, DeviceRecord>, now: number): void {
  for (const [k, d] of Object.entries(devices)) if (d.expiresAt < now) delete devices[k];
}

export function normalizeUserCode(code: string): string | null {
  const clean = code.toUpperCase().replace(/[^A-Z]/g, "");
  if (clean.length !== 8) return null;
  const formatted = `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return USER_CODE_RE.test(formatted) ? formatted : null;
}

/** Live sign-in requests kept at once. Each lasts DEVICE_TTL_MS; real use is a handful. */
const MAX_PENDING_DEVICES = 500;

/** Null when too many sign-ins are pending (the caller answers 429). */
export async function startDevice(now = Date.now()): Promise<{ deviceCode: string; userCode: string } | null> {
  const deviceCode = `gmdc_${randomBytes(24).toString("hex")}`;
  const pick = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return updateDoc<Record<string, DeviceRecord>, { deviceCode: string; userCode: string } | null>(DEVICE_DOC, {}, (devices) => {
    dropExpired(devices, now);
    if (Object.keys(devices).length >= MAX_PENDING_DEVICES) return null;
    let userCode = `${pick()}-${pick()}`;
    while (Object.values(devices).some((d) => d.userCode === userCode)) userCode = `${pick()}-${pick()}`;
    devices[hashKey(deviceCode)] = { userCode, expiresAt: now + DEVICE_TTL_MS };
    return { deviceCode, userCode };
  });
}

/** Is there a live, unapproved request with this code? (For the approval page.) */
export async function deviceStatus(userCode: string, now = Date.now()): Promise<"waiting" | "approved" | "unknown"> {
  const devices = await readDoc<Record<string, DeviceRecord>>(DEVICE_DOC, {});
  const d = Object.values(devices).find((x) => x.userCode === userCode && x.expiresAt >= now);
  if (!d) return "unknown";
  return d.approvedBy ? "approved" : "waiting";
}

export async function approveDevice(userCode: string, viewer: { id: string; email: string | null }, now = Date.now()): Promise<boolean> {
  return updateDoc<Record<string, DeviceRecord>, boolean>(DEVICE_DOC, {}, (devices) => {
    dropExpired(devices, now);
    const d = Object.values(devices).find((x) => x.userCode === userCode);
    if (!d || d.approvedBy) return false;
    d.approvedBy = { id: viewer.id, email: viewer.email };
    return true;
  });
}

/** CLI polling. The token is handed out exactly once; the device code is then deleted. */
export async function pollDevice(deviceCode: string, now = Date.now()): Promise<{ status: "pending" | "expired" } | { status: "ok"; token: string; email: string | null }> {
  const key = hashKey(deviceCode);
  // Take the approval out of the device list atomically, so a token is issued at most once.
  const taken = await updateDoc<Record<string, DeviceRecord>, { status: "pending" | "expired" } | { approvedBy: { id: string; email: string | null } }>(
    DEVICE_DOC,
    {},
    (devices) => {
      const d = devices[key];
      if (!d || d.expiresAt < now) {
        if (d) delete devices[key];
        return { status: "expired" };
      }
      if (!d.approvedBy) return { status: "pending" };
      delete devices[key];
      return { approvedBy: d.approvedBy };
    },
  );
  if ("status" in taken) return taken;
  const token = `gmu_${randomBytes(24).toString("hex")}`;
  await updateDoc<Record<string, TokenRecord>, void>(TOKEN_DOC, {}, (tokens) => {
    // Expired tokens are dropped whenever a new one is issued, so the document stays small.
    for (const [k, t] of Object.entries(tokens)) if (tokenExpired(t, now)) delete tokens[k];
    tokens[hashKey(token)] = { userId: taken.approvedBy.id, email: taken.approvedBy.email, createdAt: new Date(now).toISOString() };
  });
  return { status: "ok", token, email: taken.approvedBy.email };
}

function tokenExpired(t: TokenRecord, now: number): boolean {
  const created = Date.parse(t.createdAt);
  return !Number.isFinite(created) || now - created > CLI_TOKEN_TTL_MS;
}

/** The account behind an `Authorization: Bearer gmu_…` header, or null. */
export async function userForRequest(request: Request, now = Date.now()): Promise<{ id: string; email: string | null } | null> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!CLI_TOKEN_RE.test(token)) return null;
  const tokens = await readDoc<Record<string, TokenRecord>>(TOKEN_DOC, {});
  const t = tokens[hashKey(token)];
  return t && !tokenExpired(t, now) ? { id: t.userId, email: t.email } : null;
}

export async function revokeToken(request: Request): Promise<boolean> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!CLI_TOKEN_RE.test(token)) return false;
  const key = hashKey(token);
  return updateDoc<Record<string, TokenRecord>, boolean>(TOKEN_DOC, {}, (tokens) => {
    if (!tokens[key]) return false;
    delete tokens[key];
    return true;
  });
}
