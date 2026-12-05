/**
 * Who is signed in to getgotmar.com.
 *
 * - "clerk": production. Set CLERK_SECRET_KEY and NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.
 * - "dev":   no Clerk keys and not a production build. A local email-only sign-in so the whole
 *            account flow can be run and tested without creating a Clerk application.
 *            Never available in a production build (`next start`, Vercel).
 * - "off":   production build without Clerk keys. Sign-in is unavailable; private links still work.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { secret } from "./token";

export type AuthMode = "clerk" | "dev" | "off";

export interface Viewer {
  id: string;
  email: string | null;
}

export function clerkConfigured(): boolean {
  return !!(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
}

export function authMode(): AuthMode {
  if (clerkConfigured()) return "clerk";
  return process.env.NODE_ENV === "production" ? "off" : "dev";
}

export async function currentViewer(): Promise<Viewer | null> {
  const mode = authMode();
  if (mode === "clerk") {
    const { auth, currentUser } = await import("@clerk/nextjs/server");
    const { userId } = await auth();
    if (!userId) return null;
    const user = await currentUser();
    return { id: userId, email: user?.primaryEmailAddress?.emailAddress ?? null };
  }
  if (mode === "dev") {
    const raw = (await cookies()).get(DEV_COOKIE)?.value;
    return raw ? verifyDevSession(raw) : null;
  }
  return null;
}

/** Where to send someone who must sign in first, coming back to `returnTo` (a path on this site). */
export function signInPath(returnTo: string): string {
  return `/sign-in?redirect_url=${encodeURIComponent(safeReturnPath(returnTo))}`;
}

/** Only same-site paths: "/sites" yes, "//evil.example" or "https://…" no. */
export function safeReturnPath(value: string | null | undefined, fallback = "/sites"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}

/** Form posts that change account state must come from this site. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- local dev sign-in

export const DEV_COOKIE = "gotmar_dev_session";
const DEV_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const devSign = (payload: string) => createHmac("sha256", secret()).update(`dev-session.${payload}`).digest("base64url");

export function devUserId(email: string): string {
  return `dev_${createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 24)}`;
}

export function mintDevSession(email: string, now = Date.now()): string {
  const payload = `${Buffer.from(email.toLowerCase()).toString("base64url")}.${now + DEV_TTL_MS}`;
  return `${payload}.${devSign(payload)}`;
}

function verifyDevSession(raw: string, now = Date.now()): Viewer | null {
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [emailB64, expStr, sig] = parts;
  const payload = `${emailB64}.${expStr}`;
  const want = Buffer.from(devSign(payload));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  if (!(Number(expStr) > now)) return null;
  const email = Buffer.from(emailB64, "base64url").toString("utf8");
  return { id: devUserId(email), email };
}

export const devCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: DEV_TTL_MS / 1000,
};
