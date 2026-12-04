/**
 * Shared by every page under /d/<key>: access check, the last 28 days of hits, and small helpers.
 */
import { notFound, redirect } from "next/navigation";
import { siteForKey } from "./access";
import { currentViewer, signInPath } from "./auth";
import { readHits, SITE_KEY_RE, type SiteProfile, type StoredHit } from "./store";

export const DAY = 24 * 60 * 60 * 1000;

export async function loadDashboard(key: string) {
  const access = await siteForKey(key);
  if (!access) {
    // An account link (from the Monday email, say) opened while signed out: sign in, then come back.
    if (SITE_KEY_RE.test(key) && !(await currentViewer())) redirect(signInPath(`/d/${key}`));
    notFound();
  }
  const hits = await readHits(access.site.siteKey, Date.now() - 28 * DAY);
  return { ...access, hits };
}

export const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Page views in the window whose path is `path` or sits under it. */
export function viewsUnder(hits: StoredHit[], path: string): number {
  const p = path.replace(/\/$/, "");
  let n = 0;
  for (const h of hits) if (h.kind === "view" && (h.path === p || h.path === `${p}/` || h.path.startsWith(`${p}/`))) n++;
  return n;
}

/** Page views that arrived with this utm_source / source name. */
export function viewsFromSource(hits: StoredHit[], names: string[]): number {
  const want = new Set(names.map((n) => n.toLowerCase()));
  let n = 0;
  for (const h of hits) if (h.kind === "view" && h.src && want.has(h.src.name.toLowerCase())) n++;
  return n;
}

/** Profile fields that the Community, AI visibility and Content pages need. */
export function profileGaps(profile: SiteProfile | undefined): string[] {
  const p = profile ?? {};
  const gaps: string[] = [];
  if (!p.oneLiner) gaps.push("a one-line description");
  if (!p.category) gaps.push("a category");
  if (!p.audience) gaps.push("who it's for");
  if (!p.keywords?.length) gaps.push("keywords");
  if (!p.competitors?.length) gaps.push("competitors");
  if (!p.questions?.length) gaps.push("buyer questions");
  return gaps;
}

/** Monday-based ISO week, e.g. "2026-W49". */
export function isoWeek(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / DAY + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function lastWeeks(count: number, now = new Date()): string[] {
  return Array.from({ length: count }, (_, i) => isoWeek(new Date(now.getTime() - i * 7 * DAY)));
}
