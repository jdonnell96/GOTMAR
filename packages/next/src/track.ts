import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { RELAY_PATH } from "./relay-path.js";
import { classifyBot, classifySource, deviceFromUa, type BotInfo, type SourceInfo } from "./classify.js";

export const DEFAULT_ENDPOINT = "https://getgotmar.com";

export interface GotmarOptions {
  /** Public site key from `npx gotmar init` (starts with gm_). */
  siteKey: string;
  /** Collector base URL. Defaults to https://getgotmar.com. */
  endpoint?: string;
  /** Count visits on localhost / 127.0.0.1 (off by default so dev traffic is ignored). */
  trackLocalhost?: boolean;
  /** Paths to ignore (prefix strings or regexes), in addition to /_next and static files. */
  ignore?: Array<string | RegExp>;
  /** Log what would be sent. */
  debug?: boolean;
}

/**
 * One hit, as sent to the collector. Deliberately contains no IP address, no cookie,
 * no user id and no fingerprint/hash: it cannot identify a person.
 */
export interface Hit {
  v: 1;
  k: string;
  ts: number;
  kind: "view" | "bot";
  host: string;
  path: string;
  /** Referrer host only (never the full referrer URL). */
  ref?: string;
  src?: SourceInfo;
  utm?: { source?: string; medium?: string; campaign?: string };
  bot?: BotInfo;
  country?: string;
  device?: "mobile" | "tablet" | "desktop";
  /** Previous page on the same site (path only), for page-to-page flow. */
  from?: string;
}

/** A click, scroll or in-app navigation from <GotmarScript />, relayed by the proxy. */
export interface UiHit {
  v: 1;
  k: string;
  ts: number;
  kind: "ui";
  host: string;
  t: "click" | "nav" | "scroll";
  p?: string;
  from?: string;
  to?: string;
  tag?: string;
  label?: string;
  dest?: string;
  out?: boolean;
  d?: number;
  device?: "mobile" | "tablet" | "desktop";
}

export interface EventHit {
  v: 1;
  k: string;
  ts: number;
  kind: "event";
  name: string;
  props?: Record<string, string | number | boolean>;
}

type ProxyLike = (request: NextRequest, event: NextFetchEvent) => unknown;

const STATIC_FILE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|mjs|map|woff2?|ttf|otf|eot|mp4|webm|mp3|wav|pdf|zip|json)$/i;
const CRAWL_FILES = /^\/(?:robots\.txt|sitemap(?:[-_][\w-]+)?\.xml|llms(?:-full)?\.txt|gotmar-indexnow\.txt)$/i;

function isLocal(host: string): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?$/i.test(host);
}

/**
 * Decide whether a request is something worth counting, and build the hit.
 * Exported for testing and for custom setups.
 */
export function buildHit(request: NextRequest | Request, opts: GotmarOptions): Hit | null {
  if (request.method !== "GET") return null;
  const url = new URL(request.url);
  const headers = request.headers;
  const host = headers.get("host") ?? url.host;
  if (!opts.trackLocalhost && isLocal(host)) return null;

  const path = url.pathname;
  if (url.searchParams.has("gotmar_view")) return null; // the owner looking at their click map
  if (path === RELAY_PATH) return null;
  if (path.startsWith("/_next/") || path.startsWith("/__nextjs")) return null;
  if (isIgnored(path, opts)) return null;

  const ua = headers.get("user-agent");
  const bot = classifyBot(ua);
  const country = headers.get("x-vercel-ip-country") ?? headers.get("cf-ipcountry") ?? undefined;

  if (bot) {
    // Crawlers: count page fetches plus the crawl files (robots, sitemap, llms.txt), not assets.
    if (STATIC_FILE.test(path) && !CRAWL_FILES.test(path)) return null;
    if (bot.name === "Gotmar audit") return null;
    return { v: 1, k: opts.siteKey, ts: Date.now(), kind: "bot", host, path, bot };
  }

  // Humans: count real page loads only. Browsers send Sec-Fetch-Dest: document for
  // navigations; client-side router fetches and prefetches send "empty", and Next.js
  // strips its own router headers before Proxy runs, so this is the reliable signal.
  if (STATIC_FILE.test(path) || CRAWL_FILES.test(path)) return null;
  const dest = headers.get("sec-fetch-dest");
  const purpose = `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`.toLowerCase();
  if (purpose.includes("prefetch") || purpose.includes("prerender")) return null;
  if (dest && dest !== "document") return null;
  if (!dest && !(headers.get("accept") ?? "").includes("text/html")) return null;

  let ref: string | undefined;
  let from: string | undefined;
  const referer = headers.get("referer");
  if (referer) {
    try {
      const r = new URL(referer);
      ref = r.host;
      // An ignored page (e.g. a private link) is never sent, not even as the page someone came from.
      if (r.host === host && r.pathname !== path && !isIgnored(r.pathname, opts)) from = r.pathname.slice(0, 512);
    } catch {}
  }
  const utmSource = url.searchParams.get("utm_source") ?? url.searchParams.get("ref");
  const utm =
    utmSource || url.searchParams.get("utm_campaign")
      ? {
          source: utmSource ?? undefined,
          medium: url.searchParams.get("utm_medium") ?? undefined,
          campaign: url.searchParams.get("utm_campaign") ?? undefined,
        }
      : undefined;
  const src = classifySource(ref ?? null, utmSource, host) ?? undefined;
  // Internal navigation: drop the referrer entirely.
  if (ref && !src) ref = undefined;

  return { v: 1, k: opts.siteKey, ts: Date.now(), kind: "view", host, path, ref, src, utm, country, device: deviceFromUa(ua), from: src ? undefined : from };
}

async function send(body: Hit | EventHit | UiHit, endpoint: string, debug?: boolean): Promise<void> {
  if (debug) console.log("[gotmar]", JSON.stringify(body));
  try {
    await fetch(`${endpoint.replace(/\/$/, "")}/api/collect`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(3000),
    });
  } catch (err) {
    if (debug) console.warn("[gotmar] send failed:", (err as Error).message);
  }
}

const str = (v: unknown, max: number): string | undefined => (typeof v === "string" && v ? v.slice(0, max) : undefined);

/**
 * Handle /_gotmar, the same-origin endpoint <GotmarScript /> talks to. Returns a Response
 * for relay requests and null for everything else. POST = a click/scroll/nav to count;
 * GET ?view= = click-map data for the owner, fetched from the collector with a signed token.
 */
export async function handleRelay(request: NextRequest | Request, opts: GotmarOptions, event?: NextFetchEvent): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== RELAY_PATH) return null;
  const endpoint = (opts.endpoint ?? DEFAULT_ENDPOINT).replace(/\/$/, "");
  const noStore = { "cache-control": "no-store" };

  if (request.method === "GET") {
    const token = url.searchParams.get("view");
    const path = url.searchParams.get("path") ?? "/";
    if (!token) return new Response("missing view token", { status: 400, headers: noStore });
    try {
      const res = await fetch(`${endpoint}/api/clickmap?k=${encodeURIComponent(opts.siteKey)}&t=${encodeURIComponent(token)}&path=${encodeURIComponent(path)}`, {
        signal: AbortSignal.timeout(5000),
      });
      return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json", ...noStore } });
    } catch {
      return new Response('{"error":"unreachable"}', { status: 502, headers: { "content-type": "application/json", ...noStore } });
    }
  }
  if (request.method !== "POST") return new Response(null, { status: 405 });

  const headers = request.headers;
  const host = headers.get("host") ?? url.host;
  const ua = headers.get("user-agent");
  const origin = headers.get("origin");
  // Only the site's own pages may report; bots and localhost (unless opted in) are ignored.
  let sameSite = !origin;
  try {
    if (origin) sameSite = new URL(origin).host === host;
  } catch {} // Origin: null (sandboxed frames) is not the site
  if (!sameSite || classifyBot(ua) || (!opts.trackLocalhost && isLocal(host))) return new Response(null, { status: 204 });

  const text = await request.text();
  if (text.length > 2048) return new Response(null, { status: 413 });
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const t = b.t;
  if (t !== "click" && t !== "nav" && t !== "scroll") return new Response(null, { status: 400 });
  // Clicks and scrolls on ignored pages are dropped; ignored paths in from/to are blanked.
  const keep = (v: unknown, max: number) => {
    const p = str(v, max);
    return p && !isIgnored(p.split(/[?#]/)[0], opts) ? p : undefined;
  };
  if (typeof b.p === "string" && isIgnored(b.p.split(/[?#]/)[0], opts)) return new Response(null, { status: 204, headers: noStore });
  const hit: UiHit = {
    v: 1,
    k: opts.siteKey,
    ts: Date.now(),
    kind: "ui",
    host,
    t,
    p: keep(b.p, 512),
    from: keep(b.from, 512),
    to: keep(b.to, 512),
    tag: str(b.tag, 10),
    label: str(b.label, 40),
    dest: str(b.dest, 255),
    out: b.out === true || undefined,
    d: typeof b.d === "number" ? b.d : undefined,
    device: deviceFromUa(ua),
  };
  const p = send(hit, endpoint, opts.debug);
  if (event && typeof event.waitUntil === "function") event.waitUntil(p);
  else await p;
  return new Response(null, { status: 204, headers: noStore });
}

/** True for paths the owner asked not to track (`ignore`: prefix strings or regexes). */
function isIgnored(path: string, opts: GotmarOptions): boolean {
  for (const rule of opts.ignore ?? []) {
    if (typeof rule === "string" ? path.startsWith(rule) : rule.test(path)) return true;
  }
  return false;
}

/** Count a request without changing the response. Use this inside your own proxy/middleware. */
export function trackRequest(request: NextRequest, event: NextFetchEvent | undefined, opts: GotmarOptions): void {
  if (!opts.siteKey) return;
  const hit = buildHit(request, opts);
  if (!hit) return;
  const p = send(hit, opts.endpoint ?? DEFAULT_ENDPOINT, opts.debug);
  // waitUntil lets the response go out immediately while the count finishes in the background.
  if (event && typeof event.waitUntil === "function") event.waitUntil(p);
}

/**
 * The one line. Use as your proxy.ts (Next.js 16+) or middleware.ts (Next.js 14-15) default export:
 *
 *   export default gotmar({ siteKey: "gm_..." });
 *
 * Wrap an existing proxy (e.g. Clerk) by passing it as the second argument:
 *
 *   export default gotmar({ siteKey: "gm_..." }, clerkMiddleware());
 */
export function gotmar(opts: GotmarOptions, next?: ProxyLike) {
  return async function gotmarProxy(request: NextRequest, event: NextFetchEvent) {
    // <GotmarScript /> traffic is answered here, before any auth proxy can redirect it.
    const relayed = await handleRelay(request, opts, event);
    if (relayed) return relayed;
    // Run the wrapped proxy first so we know what it decided. A redirect (e.g. Clerk sending a
    // signed-out user to /sign-in) is not a landing on the requested page, so it isn't counted.
    const result = next ? await next(request, event) : undefined;
    const redirected = result instanceof Response && result.status >= 300 && result.status < 400;
    if (!redirected) trackRequest(request, event, opts);
    return result ?? NextResponse.next();
  };
}

/**
 * Record an outcome (e.g. "signup", "purchase") from server code: route handlers,
 * server actions, or webhooks such as Clerk's user.created.
 */
export async function gotmarEvent(
  name: string,
  opts: { siteKey: string; endpoint?: string; props?: Record<string, string | number | boolean>; debug?: boolean },
): Promise<void> {
  if (!opts.siteKey || !name) return;
  await send({ v: 1, k: opts.siteKey, ts: Date.now(), kind: "event", name, props: opts.props }, opts.endpoint ?? DEFAULT_ENDPOINT, opts.debug);
}
