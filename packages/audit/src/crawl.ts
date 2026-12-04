/**
 * Whole-site crawl: fetch the pages listed in the sitemap (plus the internal links they contain)
 * and find problems that only show up across pages: broken or redirecting sitemap entries,
 * noindex on a deep page, duplicate titles, broken internal links, pages missing from the sitemap.
 */
import { parse } from "node-html-parser";
import type { AuditIssue, AuditPass } from "./types.js";

export interface FetchedPage {
  status: number;
  text: string;
  finalUrl: string;
  headers: Headers;
}

interface PageInfo {
  path: string;
  status: number;
  redirectedTo: string | null;
  title: string | null;
  description: string | null;
  noindex: boolean;
  canonicalPath: string | null;
  h1: number;
  words: number;
  links: string[];
  clientRendered?: boolean;
}

const LINK_CHECK_LIMIT = 40;
const CONCURRENCY = 5;

async function pool<T, R>(items: T[], worker: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await worker(items[i]);
      }
    }),
  );
  return out;
}

function pathOf(url: URL): string {
  return url.pathname.replace(/\/+$/, "") || "/";
}

function list(paths: string[], max = 5): string {
  const shown = paths.slice(0, max).join(", ");
  return paths.length > max ? `${shown} and ${paths.length - max} more` : shown;
}

function inspect(path: string, page: FetchedPage | null, origin: string, preview: boolean): PageInfo {
  const base: PageInfo = { path, status: page?.status ?? 0, redirectedTo: null, title: null, description: null, noindex: false, canonicalPath: null, h1: 0, words: 0, links: [] };
  if (!page) return base;
  const final = new URL(page.finalUrl);
  if (pathOf(final) !== path || final.origin !== origin) base.redirectedTo = final.origin === origin ? pathOf(final) : final.href;
  if (page.status >= 400 || !(page.headers.get("content-type") ?? "text/html").includes("html")) return base;

  const root = parse(page.text, { comment: false });
  const meta = (key: string) =>
    root.querySelectorAll("meta").find((m) => (m.getAttribute("name") ?? m.getAttribute("property") ?? "").toLowerCase() === key)?.getAttribute("content")?.trim() || null;
  base.title = root.querySelector("title")?.text.trim() || null;
  base.description = meta("description");
  base.noindex = /noindex/i.test(meta("robots") ?? "") || (!preview && /noindex/i.test(page.headers.get("x-robots-tag") ?? ""));
  const canonical = root.querySelectorAll("link").find((l) => (l.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).includes("canonical"))?.getAttribute("href");
  if (canonical) {
    try {
      base.canonicalPath = pathOf(new URL(canonical, final));
    } catch {}
  }
  base.h1 = root.querySelectorAll("h1").length;
  const links = new Set<string>();
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") ?? "";
    if (!href || href.startsWith("#") || /^(mailto|tel|javascript):/i.test(href)) continue;
    try {
      const u = new URL(href, final);
      if (u.origin === origin && !/\.(png|jpe?g|gif|webp|svg|pdf|zip|xml|txt|json)$/i.test(u.pathname)) links.add(pathOf(u));
    } catch {}
  }
  base.links = [...links];
  const mount = root.querySelector("#root, #app, #__nuxt, #svelte");
  base.clientRendered = !!mount && mount.text.trim().length < 40 && root.querySelectorAll("script[src]").length > 0;
  root.querySelectorAll("script,style,noscript,template,svg").forEach((n) => n.remove());
  base.words = (root.querySelector("body") ?? root).text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return base;
}

export async function crawlSite(opts: {
  origin: string;
  homePath: string;
  sitemapUrls: string[];
  maxPages: number;
  preview: boolean;
  fetchPage: (url: string) => Promise<FetchedPage | null>;
}): Promise<{ issues: AuditIssue[]; passed: AuditPass[]; pagesCrawled: number }> {
  const issues: AuditIssue[] = [];
  const passed: AuditPass[] = [];
  const { origin, preview } = opts;

  const sitemapPaths: string[] = [];
  for (const raw of opts.sitemapUrls) {
    try {
      const u = new URL(raw);
      // On a preview deployment, sitemap URLs point at production: check the preview's copy instead.
      if (u.origin !== origin && !preview) continue;
      const p = pathOf(u);
      if (!sitemapPaths.includes(p)) sitemapPaths.push(p);
    } catch {}
  }
  const toCrawl = sitemapPaths.slice(0, opts.maxPages);
  const pages = await pool(toCrawl, async (p) => inspect(p, await opts.fetchPage(origin + p), origin, preview));

  // Internal links found on crawled pages that we have not fetched yet.
  const crawled = new Set(toCrawl);
  const linkedFrom = new Map<string, string>();
  for (const page of pages) for (const l of page.links) if (!crawled.has(l) && !linkedFrom.has(l)) linkedFrom.set(l, page.path);
  const extra = [...linkedFrom.keys()].slice(0, LINK_CHECK_LIMIT);
  const extraPages = await pool(extra, async (p) => inspect(p, await opts.fetchPage(origin + p), origin, preview));

  const ok = pages.filter((p) => p.status > 0 && p.status < 400 && !p.redirectedTo);
  const broken = pages.filter((p) => p.status === 0 || p.status >= 400);
  const redirected = pages.filter((p) => p.status < 400 && p.redirectedTo);

  if (broken.length) {
    issues.push({
      id: "pages-broken",
      severity: "critical",
      category: "indexing",
      title: "Pages in the sitemap are broken",
      detail: `${broken.length} sitemap URL${broken.length === 1 ? "" : "s"} return an error: ${list(broken.map((p) => `${p.path} (${p.status || "no response"})`))}.`,
      fix: "Fix or restore these pages, or remove them from sitemap.ts if they were deleted on purpose (and redirect old URLs to the closest live page).",
      urls: broken.map((p) => p.path),
    });
  }
  if (redirected.length) {
    issues.push({
      id: "pages-redirect",
      severity: "warning",
      category: "indexing",
      title: "Sitemap lists URLs that redirect",
      detail: `${list(redirected.map((p) => `${p.path} → ${p.redirectedTo}`))}. Sitemaps should only list final URLs.`,
      fix: "Replace these entries in sitemap.ts with the URLs they redirect to (watch trailing slashes and www).",
      urls: redirected.map((p) => p.path),
    });
  }
  const noindex = ok.filter((p) => p.noindex);
  if (noindex.length) {
    issues.push({
      id: "pages-noindex",
      severity: "critical",
      category: "indexing",
      title: "Pages in the sitemap are set to noindex",
      detail: `${list(noindex.map((p) => p.path))} tell search engines not to index them, but the sitemap asks them to.`,
      fix: "Remove `robots: { index: false }` / noindex from these pages' metadata, or take them out of the sitemap if they should stay private.",
      urls: noindex.map((p) => p.path),
    });
  }
  const canonicalElsewhere = ok.filter((p) => !p.noindex && p.canonicalPath && p.canonicalPath !== p.path);
  if (canonicalElsewhere.length) {
    issues.push({
      id: "pages-canonical-elsewhere",
      severity: "warning",
      category: "indexing",
      title: "Pages point their canonical at another page",
      detail: `${list(canonicalElsewhere.map((p) => `${p.path} → ${p.canonicalPath}`))}. Google will index the other page instead. A common cause is a root-layout canonical of "/" inherited by every page.`,
      fix: "Give each page its own `alternates: { canonical: '/its-path' }` in its metadata (or generateMetadata).",
      urls: canonicalElsewhere.map((p) => p.path),
    });
  }
  const noTitle = ok.filter((p) => !p.title);
  if (noTitle.length) {
    issues.push({
      id: "pages-no-title",
      severity: "warning",
      category: "on-page",
      title: "Pages without a title",
      detail: list(noTitle.map((p) => p.path)),
      fix: "Add `metadata.title` (or generateMetadata) to each of these pages.",
      urls: noTitle.map((p) => p.path),
    });
  }
  const groupDupes = (key: (p: PageInfo) => string | null) => {
    const byValue = new Map<string, string[]>();
    for (const p of ok) {
      const v = key(p);
      if (v) byValue.set(v, [...(byValue.get(v) ?? []), p.path]);
    }
    return [...byValue.entries()].filter(([, paths]) => paths.length > 1);
  };
  const dupTitles = groupDupes((p) => p.title);
  if (dupTitles.length) {
    issues.push({
      id: "pages-duplicate-title",
      severity: "warning",
      category: "on-page",
      title: "Several pages share the same title",
      detail: dupTitles.map(([t, paths]) => `"${t}" on ${list(paths, 4)}`).join("; "),
      fix: "Give every page a unique title that says what that page is about, e.g. via `generateMetadata` for dynamic routes.",
      urls: dupTitles.flatMap(([, paths]) => paths),
    });
  }
  const dupDesc = groupDupes((p) => p.description);
  if (dupDesc.length) {
    issues.push({
      id: "pages-duplicate-description",
      severity: "info",
      category: "on-page",
      title: "Several pages share the same description",
      detail: `${dupDesc.reduce((n, [, paths]) => n + paths.length, 0)} pages reuse a description, usually the root layout's.`,
      fix: "Add a specific `description` to each page's metadata.",
      urls: dupDesc.flatMap(([, paths]) => paths),
    });
  }
  // Short-but-real pages (a blog index with one post) are fine; flag empty shells only.
  const thin = ok.filter((p) => p.words < 15 || (p.clientRendered && p.words < 50));
  if (thin.length) {
    issues.push({
      id: "pages-empty",
      severity: "warning",
      category: "ai-search",
      title: "Pages that crawlers see as (almost) empty",
      detail: `${list(thin.map((p) => `${p.path} (${p.words} words)`))}. Content rendered only in the browser is invisible to AI crawlers.`,
      fix: "Render these pages' main content on the server (no page-level 'use client'), or remove them from the sitemap if they are app screens rather than public pages.",
      urls: thin.map((p) => p.path),
    });
  }
  const noH1 = ok.filter((p) => p.h1 === 0);
  if (noH1.length) {
    issues.push({
      id: "pages-no-h1",
      severity: "info",
      category: "on-page",
      title: "Pages without an H1",
      detail: list(noH1.map((p) => p.path)),
      fix: "Give each page one <h1> that states its topic.",
      urls: noH1.map((p) => p.path),
    });
  }
  const brokenLinks = extraPages.filter((p) => p.status === 0 || p.status >= 400);
  if (brokenLinks.length) {
    issues.push({
      id: "links-broken",
      severity: "warning",
      category: "on-page",
      title: "Broken internal links",
      detail: list(brokenLinks.map((p) => `${p.path} (${p.status || "no response"}, linked from ${linkedFrom.get(p.path)})`)),
      fix: "Fix or remove these links (or create the missing pages). Broken links waste crawl budget and frustrate visitors.",
      urls: brokenLinks.map((p) => p.path),
    });
  }
  const missingFromSitemap = extraPages.filter((p) => p.status > 0 && p.status < 400 && !p.redirectedTo && !p.noindex && p.words >= 15);
  if (missingFromSitemap.length) {
    issues.push({
      id: "sitemap-missing-pages",
      severity: "info",
      category: "indexing",
      title: "Linked pages missing from the sitemap",
      detail: `${list(missingFromSitemap.map((p) => p.path))} are linked from the site but not listed in the sitemap.`,
      fix: "Add these public pages to sitemap.ts so new ones get discovered quickly.",
      urls: missingFromSitemap.map((p) => p.path),
    });
  }

  if (toCrawl.length) {
    const healthy = !broken.length && !noindex.length && !brokenLinks.length;
    if (healthy) passed.push({ id: "crawl", category: "indexing", title: `Crawled ${toCrawl.length} page${toCrawl.length === 1 ? "" : "s"} + ${extra.length} linked: no broken or hidden pages` });
  }
  return { issues, passed, pagesCrawled: toCrawl.length + extra.length };
}

/**
 * Issues in `head` that are not in `base`: new issue types, or known site-wide issues that
 * now affect additional pages. Used by CI to fail only on regressions vs production.
 */
export function newIssues(base: { issues: AuditIssue[] }, head: { issues: AuditIssue[] }): AuditIssue[] {
  const byId = new Map(base.issues.map((i) => [i.id, i]));
  const out: AuditIssue[] = [];
  for (const issue of head.issues) {
    const before = byId.get(issue.id);
    if (!before) {
      out.push(issue);
      continue;
    }
    if (issue.urls && before.urls) {
      const added = issue.urls.filter((u) => !before.urls!.includes(u));
      if (added.length) out.push({ ...issue, urls: added, detail: `${issue.detail} (new: ${list(added)})` });
    }
  }
  return out;
}
