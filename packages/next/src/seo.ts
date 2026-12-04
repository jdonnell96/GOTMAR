import type { MetadataRoute } from "next";

type ChangeFrequency = "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";

export type SitemapRoute =
  | string
  | { path: string; lastModified?: string | Date; changeFrequency?: ChangeFrequency; priority?: number };

function absolute(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/$/, "");
  if (/^https?:\/\//i.test(path)) return path;
  return path === "/" || path === "" ? `${base}/` : `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** Build the value for app/sitemap.ts. Deduplicates and makes every URL absolute. */
export function gotmarSitemap(opts: { baseUrl: string; routes: SitemapRoute[]; lastModified?: Date }): MetadataRoute.Sitemap {
  const seen = new Set<string>();
  const out: MetadataRoute.Sitemap = [];
  for (const route of opts.routes) {
    const r = typeof route === "string" ? { path: route } : route;
    const url = absolute(opts.baseUrl, r.path);
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({
      url,
      lastModified: r.lastModified ?? opts.lastModified ?? new Date(),
      ...(r.changeFrequency ? { changeFrequency: r.changeFrequency } : {}),
      ...(r.priority !== undefined ? { priority: r.priority } : r.path === "/" ? { priority: 1 } : {}),
    });
  }
  return out;
}

/** AI crawlers that fetch pages to answer or cite in search results. Allowed by default. */
export const AI_SEARCH_CRAWLERS = ["OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User"];
/** AI crawlers / tokens used for model training. Allowed unless blockAITraining is set. */
export const AI_TRAINING_CRAWLERS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"];

/**
 * Build the value for app/robots.ts. Allows search engines and AI search crawlers,
 * hides private paths, and points to the sitemap.
 */
export function gotmarRobots(opts: { baseUrl: string; disallow?: string[]; blockAITraining?: boolean }): MetadataRoute.Robots {
  const base = opts.baseUrl.replace(/\/$/, "");
  const disallow = opts.disallow ?? ["/api/"];
  const rules: MetadataRoute.Robots["rules"] = [
    { userAgent: "*", allow: "/", disallow },
    // Explicit groups so AI search crawlers are never caught by a stricter rule added later.
    { userAgent: AI_SEARCH_CRAWLERS, allow: "/", disallow },
  ];
  if (opts.blockAITraining) rules.push({ userAgent: AI_TRAINING_CRAWLERS, disallow: "/" });
  return { rules, sitemap: `${base}/sitemap.xml`, host: base };
}

export interface LlmsTxtLink {
  title: string;
  url: string;
  note?: string;
}

export interface LlmsTxtOptions {
  name: string;
  summary: string;
  details?: string;
  sections?: Array<{ title: string; links: LlmsTxtLink[] }>;
}

/** Render llms.txt Markdown (https://llmstxt.org format). */
export function renderLlmsTxt(opts: LlmsTxtOptions): string {
  const lines = [`# ${opts.name}`, "", `> ${opts.summary.replace(/\s+/g, " ").trim()}`, ""];
  if (opts.details) lines.push(opts.details.trim(), "");
  for (const section of opts.sections ?? []) {
    lines.push(`## ${section.title}`, "");
    for (const link of section.links) lines.push(`- [${link.title}](${link.url})${link.note ? `: ${link.note}` : ""}`);
    lines.push("");
  }
  return lines.join("\n");
}

/** Route handler for app/llms.txt/route.ts: `export const GET = gotmarLlmsTxt({...})`. */
export function gotmarLlmsTxt(opts: LlmsTxtOptions) {
  const body = renderLlmsTxt(opts);
  return function GET(): Response {
    return new Response(body, {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" },
    });
  };
}

/** Route handler for app/gotmar-indexnow.txt/route.ts. Serves the IndexNow key file. */
export function gotmarIndexNowKey(key: string) {
  return function GET(): Response {
    return new Response(key, { headers: { "content-type": "text/plain; charset=utf-8" } });
  };
}

/**
 * Serialize JSON-LD for a <script type="application/ld+json"> tag. Accepts one object or an
 * array (rendered as an @graph), adds @context, and escapes "<" so content cannot break out of the tag.
 */
export function gotmarJsonLd(data: Record<string, unknown> | Array<Record<string, unknown>>): string {
  const doc = Array.isArray(data)
    ? { "@context": "https://schema.org", "@graph": data }
    : { "@context": "https://schema.org", ...data };
  return JSON.stringify(doc).replace(/</g, "\\u003c");
}
