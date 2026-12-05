import { after } from "next/server";
import { backend } from "@/lib/db";
import { isKnownSite, syncUsage, takeHit } from "@/lib/limits";
import { appendHit, getSite, SITE_KEY_RE, type StoredHit } from "@/lib/store";

// Hits come server-to-server from @gotmar/next. Rebuild every field instead of trusting
// the payload, cap sizes, and never accept anything that could identify a person.
const MAX_BODY = 4096;
const str = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.length > 0 ? v.slice(0, max) : undefined;

const SOURCE_TYPES = new Set(["ai", "search", "social", "referral", "campaign"]);
const BOT_TYPES = new Set(["ai-training", "ai-search", "ai-user", "search", "seo-tool", "social", "other"]);
const DEVICES = new Set(["mobile", "tablet", "desktop"]);
const UI_TAGS = new Set(["a", "button", "input", "other"]);
const DEPTHS = new Set([0, 25, 50, 75, 100]);

export async function POST(request: Request): Promise<Response> {
  const text = await request.text();
  if (text.length > MAX_BODY) return new Response("too large", { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response("bad json", { status: 400 });
  }
  const siteKey = typeof body.k === "string" ? body.k : "";
  if (!SITE_KEY_RE.test(siteKey)) return new Response("bad site key", { status: 400 });
  // Only sites registered by `gotmar init`: a made-up key can't fill our storage.
  if (!(await isKnownSite(siteKey, async (k) => !!(await getSite(k))))) return new Response("unknown site", { status: 404 });

  const ts = Date.now();
  let hit: StoredHit | null = null;
  const host = str(body.host, 255);
  const path = str(body.path, 512);

  if (body.kind === "view" && host && path) {
    const src = body.src as { type?: unknown; name?: unknown } | undefined;
    const utm = body.utm as Record<string, unknown> | undefined;
    hit = {
      kind: "view",
      ts,
      host,
      path,
      ref: str(body.ref, 255),
      src:
        src && typeof src.type === "string" && SOURCE_TYPES.has(src.type) && str(src.name, 80)
          ? { type: src.type, name: str(src.name, 80)! }
          : undefined,
      utm: utm
        ? { source: str(utm.source, 80), medium: str(utm.medium, 80), campaign: str(utm.campaign, 120) }
        : undefined,
      country: typeof body.country === "string" && /^[A-Z]{2}$/.test(body.country) ? body.country : undefined,
      device: typeof body.device === "string" && DEVICES.has(body.device) ? body.device : undefined,
      from: typeof body.from === "string" && body.from.startsWith("/") ? body.from.slice(0, 512) : undefined,
    };
  } else if (body.kind === "bot" && host && path) {
    const bot = body.bot as { type?: unknown; name?: unknown } | undefined;
    if (bot && typeof bot.type === "string" && BOT_TYPES.has(bot.type) && str(bot.name, 80)) {
      hit = { kind: "bot", ts, host, path, bot: { type: bot.type, name: str(bot.name, 80)! } };
    }
  } else if (body.kind === "ui") {
    const p = str(body.p, 512);
    const isPath = (v: string | undefined): v is string => !!v && v.startsWith("/");
    if (body.t === "click" && isPath(p)) {
      const tag = typeof body.tag === "string" && UI_TAGS.has(body.tag) ? body.tag : "other";
      const label = str(body.label, 40);
      if (label) {
        hit = {
          kind: "click",
          ts,
          path: p,
          tag,
          label,
          dest: str(body.dest, 255),
          out: body.out === true || undefined,
          device: typeof body.device === "string" && DEVICES.has(body.device) ? body.device : undefined,
        };
      }
    } else if (body.t === "nav") {
      const from = str(body.from, 512);
      const to = str(body.to, 512);
      if (isPath(from) && isPath(to) && from !== to) hit = { kind: "nav", ts, from, to };
    } else if (body.t === "scroll" && isPath(p) && DEPTHS.has(body.d as number)) {
      hit = { kind: "scroll", ts, path: p, depth: body.d as 0 | 25 | 50 | 75 | 100 };
    }
  } else if (body.kind === "event") {
    const name = str(body.name, 60);
    if (name && /^[\w.:-]+$/.test(name)) {
      const props: Record<string, string | number | boolean> = {};
      if (body.props && typeof body.props === "object") {
        for (const [k, v] of Object.entries(body.props as Record<string, unknown>).slice(0, 10)) {
          if (typeof v === "number" || typeof v === "boolean") props[k.slice(0, 40)] = v;
          else if (typeof v === "string") props[k.slice(0, 40)] = v.slice(0, 120);
        }
      }
      hit = { kind: "event", ts, name, props: Object.keys(props).length ? props : undefined };
    }
  }

  if (!hit) return new Response("bad hit", { status: 400 });
  const limit = takeHit(siteKey);
  if (limit !== "ok") {
    return new Response(limit === "cap" ? "daily limit reached" : "slow down", { status: 429, headers: { "retry-after": limit === "cap" ? "3600" : "60" } });
  }
  await appendHit(siteKey, hit);
  // Add to the shared daily count once the response is out (batched; most hits skip the database).
  after(() => syncUsage(siteKey, (k, day, n) => backend().addUsage(k, day, n)));
  return new Response(null, { status: 204 });
}
