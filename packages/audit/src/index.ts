import { parse } from "node-html-parser";
import { crawlSite } from "./crawl.js";
import { isAllowed, parseRobots, type ParsedRobots } from "./robots.js";
import type {
  AuditFacts,
  AuditIssue,
  AuditOptions,
  AuditPass,
  AuditReport,
  Category,
} from "./types.js";

export * from "./types.js";
export { isAllowed, parseRobots } from "./robots.js";
export { newIssues } from "./crawl.js";
export { LAUNCH_CHANNELS, trackedLink, type LaunchChannel } from "./launch.js";

const DEFAULT_UA = "Mozilla/5.0 (compatible; GotmarAudit/0.1; +https://getgotmar.com/bot)";

/** Crawlers that decide whether you show up in classic search. */
export const SEARCH_BOTS = ["Googlebot", "Bingbot"];
/** Crawlers that fetch pages to answer questions or cite sources in AI search. */
export const AI_SEARCH_BOTS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
];
/** Crawlers (or robots tokens) used for model training. Blocking these is a choice, not a mistake. */
export const AI_TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"];

export const LINKS = {
  searchConsole: "https://search.google.com/search-console",
  bingWebmaster: "https://www.bing.com/webmasters",
  richResults: "https://search.google.com/test/rich-results",
  pageSpeed: "https://pagespeed.web.dev/",
};

interface Fetched {
  status: number;
  text: string;
  finalUrl: string;
  ms: number;
  headers: Headers;
}

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return new URL(withScheme).toString();
}

/** The most of one response body an audit reads: far beyond any real page, sitemap or robots.txt. */
export const MAX_BODY_BYTES = 5_000_000;

/**
 * A response body as text, reading at most `maxBytes` and dropping the rest, so a server that streams
 * an endless or huge body can't exhaust the auditor's memory.
 */
export async function readText(res: Response, maxBytes = MAX_BODY_BYTES): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const room = maxBytes - size;
      chunks.push(value.byteLength > room ? value.subarray(0, room) : value);
      size += Math.min(value.byteLength, room);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

function looksLikeHtml(body: string): boolean {
  return /^\s*(<!doctype html|<html)/i.test(body);
}

async function get(url: string, opts: AuditOptions): Promise<Fetched | null> {
  const doFetch = opts.fetch ?? fetch;
  const started = Date.now();
  try {
    const res = await doFetch(url, {
      redirect: "follow",
      headers: {
        "user-agent": opts.userAgent ?? DEFAULT_UA,
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5",
        ...opts.headers,
      },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15000),
    });
    const text = await readText(res);
    return { status: res.status, text, finalUrl: res.url || url, ms: Date.now() - started, headers: res.headers };
  } catch {
    return null;
  }
}

function grade(score: number): AuditReport["grade"] {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 40) return "D";
  return "F";
}

const PENALTY = { critical: 20, warning: 8, info: 2 } as const;

function collectJsonLdTypes(node: unknown, out: Set<string>): void {
  if (Array.isArray(node)) {
    node.forEach((n) => collectJsonLdTypes(n, out));
    return;
  }
  if (node && typeof node === "object") {
    const obj = node as Record<string, unknown>;
    const t = obj["@type"];
    if (typeof t === "string") out.add(t);
    if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && out.add(x));
    if (obj["@graph"]) collectJsonLdTypes(obj["@graph"], out);
  }
}

/**
 * Audit a live URL the way search and AI crawlers see it: raw HTML, no JavaScript.
 * Every issue carries a `fix` written as an instruction a coding agent can follow.
 */
export async function runAudit(inputUrl: string, opts: AuditOptions = {}): Promise<AuditReport> {
  const url = normalizeUrl(inputUrl);
  const issues: AuditIssue[] = [];
  const passed: AuditPass[] = [];
  const add = (issue: AuditIssue) => issues.push(issue);
  const pass = (id: string, category: Category, title: string) => passed.push({ id, category, title });

  const finish = (page: Fetched | null, facts: AuditFacts | null): AuditReport => {
    // Reminders the audit cannot confirm from HTML (e.g. DNS-verified Search Console) don't cost points.
    const unscored = new Set(["search-console", "bing-webmaster"]);
    // A page we could not read as HTML scores 0: nothing else can be judged.
    const score = facts
      ? Math.max(0, 100 - issues.reduce((sum, i) => sum + (unscored.has(i.id) ? 0 : PENALTY[i.severity]), 0))
      : 0;
    const order = { critical: 0, warning: 1, info: 2 };
    issues.sort((a, b) => order[a.severity] - order[b.severity]);
    return {
      url,
      finalUrl: page?.finalUrl ?? url,
      fetchedAt: new Date().toISOString(),
      status: page?.status ?? 0,
      responseMs: page?.ms ?? 0,
      score,
      grade: grade(score),
      issues,
      passed,
      facts,
    };
  };

  const page = await get(url, opts);
  if (!page || page.status >= 400) {
    const blocked = page && [401, 403, 429, 503].includes(page.status);
    add({
      id: blocked ? "blocked" : "unreachable",
      severity: "critical",
      category: "indexing",
      title: blocked ? "The site refused an automated request" : "Page could not be loaded",
      detail: !page
        ? "The request failed or timed out. Check the URL and that the site is deployed."
        : blocked
          ? `The server answered HTTP ${page.status} to Gotmar's crawler. Bot protection (for example Cloudflare's "Block AI bots" or Vercel's Attack Challenge Mode) may be blocking search and AI crawlers too, even if robots.txt allows them.`
          : `The server answered with HTTP ${page.status}. Crawlers will drop pages that error.`,
      fix: blocked
        ? "Ask the human to check their host's firewall / bot-protection settings and allow verified search and AI crawlers (Googlebot, Bingbot, OAI-SearchBot, PerplexityBot, Claude-SearchBot). Re-run the audit after."
        : "Make sure the production URL returns HTTP 200 for the homepage, then re-run the audit.",
    });
    return finish(page, null);
  }

  const contentType = (page.headers.get("content-type") ?? "").toLowerCase();
  if ((contentType && !contentType.includes("html")) || (!contentType && !/<html|<head|<body/i.test(page.text))) {
    add({
      id: "not-html",
      severity: "critical",
      category: "indexing",
      title: "This URL is not a web page",
      detail: `It returned ${contentType || "non-HTML content"}. Audit the site's homepage or a public page instead.`,
      fix: "Run the audit on the public homepage URL.",
    });
    return finish(page, null);
  }

  const finalUrl = new URL(page.finalUrl);
  const origin = finalUrl.origin;

  // Fetch the crawl files in parallel with HTML analysis.
  const robotsPromise = get(`${origin}/robots.txt`, opts);
  const llmsPromise = get(`${origin}/llms.txt`, opts);

  const root = parse(page.text, { comment: false });
  const metas = root.querySelectorAll("meta");
  const metaContent = (key: string): string | null => {
    const k = key.toLowerCase();
    for (const m of metas) {
      const name = (m.getAttribute("name") ?? m.getAttribute("property") ?? "").toLowerCase();
      if (name === k) return (m.getAttribute("content") ?? "").trim();
    }
    return null;
  };
  const links = root.querySelectorAll("link");
  const canonical =
    links.find((l) => (l.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).includes("canonical"))?.getAttribute("href") ??
    null;

  const title = root.querySelector("title")?.text.trim() || null;
  const description = metaContent("description");
  const lang = root.querySelector("html")?.getAttribute("lang") ?? null;
  const viewport = metaContent("viewport");
  const robotsMeta = [metaContent("robots"), metaContent("googlebot")].filter(Boolean).join(",").toLowerCase();
  // Hosts add X-Robots-Tag: noindex to preview deployments; that's expected there.
  const xRobots = opts.preview ? "" : (page.headers.get("x-robots-tag") ?? "").toLowerCase();
  const ogTitle = metaContent("og:title");
  const ogDescription = metaContent("og:description");
  const ogImage = metaContent("og:image");
  const twitterCard = metaContent("twitter:card");
  // An empty tag (left as a placeholder) does not count as verified.
  const googleVerification = !!metaContent("google-site-verification");
  const bingVerification = !!metaContent("msvalidate.01");
  const h1 = root.querySelectorAll("h1").map((n) => n.text.trim().replace(/\s+/g, " "));
  const images = root.querySelectorAll("img");
  const imagesMissingAlt = images.filter((img) => img.getAttribute("alt") === undefined).length;

  const jsonLdTypes = new Set<string>();
  let jsonLdInvalid = 0;
  for (const s of root.querySelectorAll("script")) {
    if ((s.getAttribute("type") ?? "").toLowerCase() !== "application/ld+json") continue;
    try {
      collectJsonLdTypes(JSON.parse(s.rawText), jsonLdTypes);
    } catch {
      jsonLdInvalid++;
    }
  }

  // A client-rendered app ships an empty mount point plus scripts.
  const mountPoint = root.querySelector("#root, #app, #__nuxt, #svelte, [data-reactroot]");
  const scriptCount = root.querySelectorAll("script[src]").length;
  const looksClientRendered = !!mountPoint && mountPoint.text.trim().length < 40 && scriptCount > 0;

  // Visible text, as a crawler that does not run JavaScript sees it.
  root.querySelectorAll("script,style,noscript,template,svg").forEach((n) => n.remove());
  const body = root.querySelector("body") ?? root;
  const words = body.text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const wordCount = words.length;

  // ---------- Indexing ----------
  if (finalUrl.protocol !== "https:") {
    add({
      id: "no-https",
      severity: "warning",
      category: "indexing",
      title: "Site is not served over HTTPS",
      detail: `The page resolved to ${finalUrl.href}.`,
      fix: "Serve the site over HTTPS and redirect http:// to https://. On Vercel this is automatic for custom domains.",
    });
  } else pass("https", "indexing", "Served over HTTPS");

  if (robotsMeta.includes("noindex") || xRobots.includes("noindex")) {
    add({
      id: "noindex",
      severity: "critical",
      category: "indexing",
      title: "Page tells search engines not to index it",
      detail: `Found noindex in ${robotsMeta.includes("noindex") ? "a robots meta tag" : "the X-Robots-Tag header"}.`,
      fix: "Remove `noindex` from the production homepage (check `metadata.robots` in the root layout and any middleware headers). Keep noindex only on preview deployments.",
    });
  } else pass("indexable", "indexing", "Page is indexable");

  if (wordCount < 50) {
    add({
      id: "empty-html",
      severity: "critical",
      category: "ai-search",
      title: looksClientRendered ? "Crawlers see an empty page (client-rendered app)" : "Crawlers see an almost empty page",
      detail: looksClientRendered
        ? `The HTML is an empty app shell with ${wordCount} words of text; the content only appears after JavaScript runs. Most AI crawlers (GPTBot, ClaudeBot, PerplexityBot) do not run JavaScript, so they see nothing to index or quote. This is typical of React/Vite apps built with Lovable, Bolt or Create React App.`
        : `The page has only ${wordCount} words of text. Search engines and AI tools need a few paragraphs to understand what the product is and who it is for.`,
      fix: looksClientRendered
        ? "Render public pages' content into the HTML. In Next.js, keep page content in Server Components (no `'use client'` at the page level). For Vite/React SPAs, prerender the public routes at build time, or move the marketing pages (home, pricing, blog) to a server-rendered framework."
        : "Add a few server-rendered paragraphs: who the product is for, the problem it solves, how it works, pricing, and 3-5 FAQs.",
    });
  } else if (wordCount < 200) {
    add({
      id: "thin-content",
      severity: "info",
      category: "on-page",
      title: "Thin page content",
      detail: `The page has ${wordCount} words in its HTML. Pages that explain who it is for, what it does and how it compares get cited more often.`,
      fix: "Add a short, server-rendered section that explains who the product is for, the problem it solves, and 3-5 FAQs in plain language.",
    });
  } else pass("content", "on-page", `Server-rendered content (${wordCount} words)`);

  if (!canonical) {
    add({
      id: "no-canonical",
      severity: "warning",
      category: "indexing",
      title: "No canonical URL",
      detail: "Without a canonical tag, search engines may split ranking between www/non-www, trailing slashes and query-string variants.",
      fix: "Set `metadataBase` in the root layout and `alternates: { canonical: '/' }` (per page: its own path) in Next.js metadata.",
    });
  } else {
    try {
      const c = new URL(canonical, finalUrl);
      if (c.host !== finalUrl.host && !opts.preview) {
        add({
          id: "canonical-host",
          severity: "warning",
          category: "indexing",
          title: "Canonical points at a different host",
          detail: `Canonical is ${c.href} but the page is served from ${finalUrl.host}.`,
          fix: "Make `metadataBase` match the production domain exactly (including www or not), and redirect the other variant to it.",
        });
      } else pass("canonical", "indexing", "Canonical URL set");
    } catch {
      pass("canonical", "indexing", "Canonical URL set");
    }
  }

  // ---------- On-page ----------
  if (!title) {
    add({
      id: "no-title",
      severity: "critical",
      category: "on-page",
      title: "Missing page title",
      detail: "The <title> tag is the headline in search results and AI citations.",
      fix: "Set `metadata.title` (use a template like `{ default: 'Product: one-line value prop', template: '%s | Product' }`) in the root layout and a specific title on every page.",
    });
  } else if (title.length < 10 || title.length > 70) {
    add({
      id: "title-length",
      // Too short hurts (no keywords); too long only gets truncated in results.
      severity: title.length < 10 ? "warning" : "info",
      category: "on-page",
      title: title.length < 10 ? "Page title is too short" : "Page title is too long",
      detail: `"${title}" is ${title.length} characters. Aim for 30-60 so it is descriptive and not cut off.`,
      fix: "Rewrite the title as 'Product: what it does for whom', 30-60 characters.",
    });
  } else pass("title", "on-page", "Good page title");

  if (!description) {
    add({
      id: "no-description",
      severity: "warning",
      category: "on-page",
      title: "Missing meta description",
      detail: "Search engines show this under your title; AI tools often use it to summarize the page.",
      fix: "Add `metadata.description`: one or two sentences (120-160 characters) saying what the product does and for whom.",
    });
  } else if (description.length < 50 || description.length > 170) {
    add({
      id: "description-length",
      severity: "info",
      category: "on-page",
      title: "Meta description length is off",
      detail: `It is ${description.length} characters. Aim for 120-160.`,
      fix: "Rewrite the description to 120-160 characters, leading with the main benefit.",
    });
  } else pass("description", "on-page", "Good meta description");

  if (h1.length === 0) {
    add({
      id: "no-h1",
      severity: "warning",
      category: "on-page",
      title: "No H1 heading in the HTML",
      detail: "Crawlers use the H1 to understand the main topic of the page.",
      fix: "Give each page exactly one server-rendered <h1> that states what the page is about.",
    });
  } else if (h1.length > 1) {
    add({
      id: "multiple-h1",
      severity: "info",
      category: "on-page",
      title: "More than one H1",
      detail: `Found ${h1.length} H1s: ${h1.slice(0, 3).map((h) => `"${h}"`).join(", ")}.`,
      fix: "Keep one <h1> per page and turn the others into <h2>.",
    });
  } else pass("h1", "on-page", "One clear H1");

  if (!lang) {
    add({
      id: "no-lang",
      severity: "info",
      category: "on-page",
      title: "No language set on <html>",
      detail: "The lang attribute helps search engines serve the page to the right audience.",
      fix: 'Add `lang="en"` (or the right language) to the <html> element in the root layout.',
    });
  }

  if (!viewport) {
    add({
      id: "no-viewport",
      severity: "warning",
      category: "on-page",
      title: "No mobile viewport tag",
      detail: "Google indexes the mobile version of pages first.",
      fix: "Add a viewport meta tag (Next.js adds one by default; check it was not removed).",
    });
  }

  if (imagesMissingAlt > 0) {
    add({
      id: "img-alt",
      severity: "info",
      category: "on-page",
      title: "Images without alt text",
      detail: `${imagesMissingAlt} of ${images.length} images have no alt attribute.`,
      fix: 'Add descriptive `alt` text to meaningful images and `alt=""` to decorative ones.',
    });
  }

  // ---------- Social ----------
  const missingOg = [!ogTitle && "og:title", !ogDescription && "og:description", !ogImage && "og:image"].filter(
    Boolean,
  ) as string[];
  if (missingOg.length) {
    add({
      id: "open-graph",
      severity: "warning",
      category: "social",
      title: "Link previews are incomplete",
      detail: `Missing ${missingOg.join(", ")}. Links shared on X, LinkedIn, Slack and iMessage will look bare.`,
      fix: "Add `openGraph: { title, description, images }` to the root metadata, and an `app/opengraph-image.tsx` (1200x630) so every page gets a preview image.",
    });
  } else pass("open-graph", "social", "Open Graph tags present");
  if (!twitterCard) {
    add({
      id: "twitter-card",
      severity: "info",
      category: "social",
      title: "No Twitter/X card type",
      detail: "Without twitter:card, X shows a small preview.",
      fix: "Add `twitter: { card: 'summary_large_image' }` to the root metadata.",
    });
  }

  // ---------- Structured data ----------
  if (jsonLdInvalid > 0) {
    add({
      id: "jsonld-invalid",
      severity: "warning",
      category: "ai-search",
      title: "Structured data has JSON errors",
      detail: `${jsonLdInvalid} JSON-LD block(s) could not be parsed, so search engines ignore them.`,
      fix: "Generate JSON-LD with JSON.stringify (or gotmarJsonLd from @gotmar/next) instead of hand-written strings.",
    });
  }
  if (jsonLdTypes.size === 0) {
    add({
      id: "no-jsonld",
      severity: "warning",
      category: "ai-search",
      title: "No structured data",
      detail: "JSON-LD tells search engines and AI tools exactly what the product is, who makes it and what it costs.",
      fix: "Add JSON-LD to the homepage: `Organization` + `WebSite`, and `SoftwareApplication` (name, description, applicationCategory, offers) for the product. Add `FAQPage` where there is an FAQ and `Article` on blog posts.",
      humanStep: { label: "Check it with Google's Rich Results Test", url: LINKS.richResults },
    });
  } else pass("jsonld", "ai-search", `Structured data: ${[...jsonLdTypes].join(", ")}`);

  // ---------- robots.txt ----------
  const robotsRes = await robotsPromise;
  let robots: ParsedRobots | null = null;
  const blocked: Record<string, boolean> = {};
  if (robotsRes && robotsRes.status === 200 && !looksLikeHtml(robotsRes.text)) {
    robots = parseRobots(robotsRes.text);
    for (const bot of [...SEARCH_BOTS, ...AI_SEARCH_BOTS, ...AI_TRAINING_BOTS]) {
      blocked[bot] = !isAllowed(robots, bot, "/");
    }
    const blockedSearch = SEARCH_BOTS.filter((b) => blocked[b]);
    const blockedAiSearch = AI_SEARCH_BOTS.filter((b) => blocked[b]);
    const blockedTraining = AI_TRAINING_BOTS.filter((b) => blocked[b]);
    if (blockedSearch.length) {
      add({
        id: "robots-blocks-search",
        severity: "critical",
        category: "indexing",
        title: "robots.txt blocks search engines",
        detail: `${blockedSearch.join(" and ")} cannot crawl the homepage.`,
        fix: "Change robots.txt so `User-agent: *` allows `/`. Only disallow private paths like /api, /dashboard, /admin.",
      });
    } else pass("robots-search", "indexing", "Search engines are allowed");
    if (blockedAiSearch.length) {
      add({
        id: "robots-blocks-ai-search",
        severity: "warning",
        category: "ai-search",
        title: "robots.txt blocks AI search",
        detail: `${blockedAiSearch.join(", ")} are blocked, so ChatGPT, Claude or Perplexity cannot read or cite the site when answering questions.`,
        fix: `Allow these user agents in robots.txt: ${blockedAiSearch.join(", ")}. With @gotmar/next use gotmarRobots(), which allows AI search crawlers by default.`,
      });
    } else pass("robots-ai-search", "ai-search", "AI search crawlers are allowed");
    if (blockedTraining.length) {
      add({
        id: "robots-blocks-ai-training",
        severity: "info",
        category: "ai-search",
        title: "AI training crawlers are blocked",
        detail: `${blockedTraining.join(", ")} are blocked. That is a valid choice, but models will know less about the product.`,
        fix: "Only change this if the owner wants the product to be part of AI training data. Ask the human before changing.",
      });
    }
  } else {
    add({
      id: "no-robots",
      severity: "warning",
      category: "indexing",
      title: "No robots.txt",
      detail: `${origin}/robots.txt is missing${robotsRes?.status === 200 ? " (the server returned an HTML page instead)" : ""}.`,
      fix: "Add `app/robots.ts` (Next.js) that allows all crawlers, disallows private paths, and points to the sitemap. @gotmar/next: `export default function robots() { return gotmarRobots({ baseUrl }) }`.",
    });
  }

  // ---------- Sitemap ----------
  // On a preview deployment, the sitemap and robots.txt point at production: read the preview's copies.
  const local = (u: string): string => {
    if (!opts.preview) return u;
    try {
      const parsed = new URL(u);
      return origin + parsed.pathname + parsed.search;
    } catch {
      return u;
    }
  };
  const sitemapCandidates = (robots?.sitemaps.length ? robots.sitemaps : [`${origin}/sitemap.xml`]).map(local);
  let sitemapFacts = { found: false, url: null as string | null, urlCount: 0 };
  const sitemapUrls: string[] = [];
  for (const candidate of sitemapCandidates.slice(0, 2)) {
    const res = await get(candidate, opts);
    if (!res || res.status !== 200 || !/<(urlset|sitemapindex)[\s>]/i.test(res.text)) continue;
    let count = 0;
    const hosts = new Set<string>();
    const locs = [...res.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
    const collect = (loc: string) => {
      count++;
      if (sitemapUrls.length < 2000) sitemapUrls.push(loc);
      try {
        hosts.add(new URL(loc).host);
      } catch {}
    };
    if (/<sitemapindex[\s>]/i.test(res.text)) {
      for (const child of locs.slice(0, 3)) {
        const c = await get(local(child), opts);
        if (!c || c.status !== 200) continue;
        for (const m of c.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) collect(m[1]);
      }
    } else {
      locs.forEach(collect);
    }
    if (opts.preview) hosts.clear();
    sitemapFacts = { found: true, url: candidate, urlCount: count };
    if (count === 0) {
      add({
        id: "sitemap-empty",
        severity: "warning",
        category: "indexing",
        title: "Sitemap has no URLs",
        detail: `${candidate} exists but lists no pages.`,
        fix: "List every public page (home, pricing, features, blog posts) in `app/sitemap.ts`.",
      });
    } else if ([...hosts].some((h) => h !== finalUrl.host)) {
      add({
        id: "sitemap-host",
        severity: "warning",
        category: "indexing",
        title: "Sitemap URLs use a different host",
        detail: `Sitemap lists ${[...hosts].join(", ")} but the site is served from ${finalUrl.host}.`,
        fix: "Build sitemap URLs from the production domain (the same value as `metadataBase`).",
      });
    } else pass("sitemap", "indexing", `Sitemap with ${count} URL${count === 1 ? "" : "s"}`);
    break;
  }
  if (!sitemapFacts.found) {
    add({
      id: "no-sitemap",
      severity: "warning",
      category: "indexing",
      title: "No sitemap",
      detail: "A sitemap is how search engines discover every page, including new blog posts.",
      fix: "Add `app/sitemap.ts` listing all public pages (with @gotmar/next: `gotmarSitemap({ baseUrl, routes })`) and reference it from robots.txt.",
    });
  } else if (robots && robots.sitemaps.length === 0) {
    add({
      id: "robots-no-sitemap",
      severity: "info",
      category: "indexing",
      title: "robots.txt does not point to the sitemap",
      detail: "Crawlers look for a `Sitemap:` line in robots.txt.",
      fix: "Add a `sitemap` field (the absolute URL of /sitemap.xml) to the object returned by app/robots.ts.",
    });
  }

  // ---------- llms.txt ----------
  const llmsRes = await llmsPromise;
  const llmsFound = !!llmsRes && llmsRes.status === 200 && llmsRes.text.trim().length > 0 && !looksLikeHtml(llmsRes.text);
  if (!llmsFound) {
    add({
      id: "no-llms-txt",
      severity: "warning",
      category: "ai-search",
      title: "No llms.txt",
      detail: "llms.txt is a short Markdown summary of the site for AI tools and agents: what it is, who it is for, and the key pages.",
      fix: "Add `app/llms.txt/route.ts` returning Markdown: `# Product`, a `> one-line summary`, then sections of links to key pages. With @gotmar/next: `export const GET = gotmarLlmsTxt({...})`.",
    });
  } else pass("llms-txt", "ai-search", "llms.txt present");

  // ---------- Verification (only the human can finish this) ----------
  if (!googleVerification) {
    add({
      id: "search-console",
      severity: "info",
      category: "indexing",
      title: "No Google Search Console verification tag found",
      detail: "Search Console is where Google reports indexing problems and the searches people use to find the site. (Ignore this if it is already verified by DNS.)",
      fix: "Ask the human to add the site in Search Console using the 'HTML tag' method and paste the code. Put it in the root layout as `metadata.verification.google`. After deploying, the human clicks Verify and submits `/sitemap.xml`.",
      humanStep: { label: "Open Google Search Console", url: LINKS.searchConsole },
    });
  } else pass("search-console", "indexing", "Google Search Console verification tag present");
  if (!bingVerification) {
    add({
      id: "bing-webmaster",
      severity: "info",
      category: "ai-search",
      title: "Not connected to Bing Webmaster Tools",
      detail: "Bing's index feeds Copilot and is used by ChatGPT search. Bing can import a verified site straight from Search Console. (Ignore this if already verified another way.)",
      fix: "Ask the human to sign in to Bing Webmaster Tools and choose 'Import from Google Search Console'. No code change needed.",
      humanStep: { label: "Open Bing Webmaster Tools", url: LINKS.bingWebmaster },
    });
  }

  // ---------- Performance ----------
  if (page.ms > 2500) {
    add({
      id: "slow",
      severity: "warning",
      category: "performance",
      title: "Slow server response",
      detail: `The HTML took ${page.ms} ms to arrive.`,
      fix: "Make public pages static or cached (avoid per-request data fetching on marketing pages; use `export const revalidate`).",
      humanStep: { label: "Check Core Web Vitals in PageSpeed Insights", url: LINKS.pageSpeed },
    });
  } else pass("speed", "performance", `HTML in ${page.ms} ms`);

  // ---------- Whole-site crawl ----------
  let pagesCrawled = 0;
  if ((opts.maxPages ?? 0) > 0 && sitemapUrls.length) {
    const crawl = await crawlSite({
      origin,
      homePath: finalUrl.pathname,
      sitemapUrls,
      maxPages: opts.maxPages!,
      preview: !!opts.preview,
      fetchPage: (u) => get(u, opts),
    });
    crawl.issues.forEach(add);
    crawl.passed.forEach((p) => passed.push(p));
    pagesCrawled = crawl.pagesCrawled;
  }

  const facts: AuditFacts = {
    title,
    description,
    canonical,
    lang,
    h1,
    wordCount,
    jsonLdTypes: [...jsonLdTypes],
    ogImage,
    imagesTotal: images.length,
    imagesMissingAlt,
    googleVerification,
    bingVerification,
    robotsTxt: { found: !!robots, sitemaps: robots?.sitemaps ?? [], blocked },
    sitemap: sitemapFacts,
    llmsTxt: { found: llmsFound, bytes: llmsFound ? llmsRes!.text.length : 0 },
    pagesCrawled,
  };
  return finish(page, facts);
}

/** Turns a report into a prompt the user can paste into their coding agent. */
export function toAgentPrompt(report: AuditReport): string {
  const lines: string[] = [];
  lines.push(`# Gotmar audit: ${report.finalUrl}`);
  lines.push("");
  lines.push(
    `Score ${report.score}/100 (grade ${report.grade}). Gotmar fetched the raw HTML without running JavaScript, which is what search and AI crawlers see.`,
  );
  lines.push("");
  if (report.issues.length === 0) {
    lines.push("No issues found. Nothing to fix.");
    return lines.join("\n");
  }
  lines.push("Fix these in order. If GOTMAR.md exists in this repo, follow its conventions. Skip anything marked as a human step and tell the human about it instead.");
  lines.push("");
  report.issues.forEach((issue, i) => {
    lines.push(`${i + 1}. **[${issue.severity}] ${issue.title}** (${issue.category})`);
    lines.push(`   Found: ${issue.detail}`);
    lines.push(`   Fix: ${issue.fix}`);
  });
  const human = report.issues.filter((i) => i.humanStep);
  if (human.length) {
    lines.push("");
    lines.push("## Steps only the human can do (give them these links)");
    for (const i of human) lines.push(`- ${i.humanStep!.label}: ${i.humanStep!.url}`);
  }
  lines.push("");
  lines.push(`After deploying the fixes, re-run: npx gotmar audit ${report.finalUrl}`);
  return lines.join("\n");
}
