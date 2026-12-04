export type Severity = "critical" | "warning" | "info";
export type Category = "indexing" | "on-page" | "social" | "ai-search" | "performance";

export interface AuditIssue {
  id: string;
  severity: Severity;
  category: Category;
  title: string;
  /** What we found, in plain English. */
  detail: string;
  /** An instruction a coding agent can follow to fix it. */
  fix: string;
  /** Set when only the human can do this (e.g. sign in to Google). */
  humanStep?: { label: string; url: string };
  /** For site-wide checks: the affected paths (e.g. "/pricing"), so runs can be compared. */
  urls?: string[];
}

export interface AuditPass {
  id: string;
  category: Category;
  title: string;
}

export interface AuditFacts {
  title: string | null;
  description: string | null;
  canonical: string | null;
  lang: string | null;
  h1: string[];
  wordCount: number;
  jsonLdTypes: string[];
  ogImage: string | null;
  imagesTotal: number;
  imagesMissingAlt: number;
  googleVerification: boolean;
  bingVerification: boolean;
  robotsTxt: { found: boolean; sitemaps: string[]; blocked: Record<string, boolean> };
  sitemap: { found: boolean; url: string | null; urlCount: number };
  llmsTxt: { found: boolean; bytes: number };
  /** Pages fetched by the whole-site crawl (0 when the crawl was not requested). */
  pagesCrawled: number;
}

export interface AuditReport {
  url: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  responseMs: number;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  issues: AuditIssue[];
  passed: AuditPass[];
  facts: AuditFacts | null;
}

export interface AuditOptions {
  /** Request timeout per fetch, in ms. Default 15000. */
  timeoutMs?: number;
  /** User-Agent used for fetches. Default identifies Gotmar. */
  userAgent?: string;
  /** Custom fetch (for tests or SSRF-guarded fetch in the hosted app). */
  fetch?: typeof fetch;
  /** Extra request headers, e.g. { "x-vercel-protection-bypass": secret } for protected previews. */
  headers?: Record<string, string>;
  /**
   * Auditing a preview deployment: ignore the X-Robots-Tag: noindex header hosts add to previews,
   * and don't flag canonical/sitemap URLs that point at the production domain.
   */
  preview?: boolean;
  /** Also crawl up to this many sitemap pages (and their internal links). Default 0 = homepage only. */
  maxPages?: number;
}
