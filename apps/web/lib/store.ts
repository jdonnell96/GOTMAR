/**
 * Sites, hits and small documents. Postgres in production (DATABASE_URL), JSON files in development:
 * see lib/db.ts. Hits are aggregate events with no visitor identifier; they're kept for 90 days.
 */
import { createHash } from "node:crypto";
import type { AuditReport } from "@gotmar/audit";
import { backend } from "./db";
import { cleanHit } from "./hit-clean";
import { siteLabel } from "./site-name";
import type { IndexNowResult } from "./indexnow";

export const SITE_KEY_RE = /^gm_[a-f0-9]{30}$/;
export const DASHBOARD_KEY_RE = /^gmd_[a-f0-9]{48}$/;
export const HIT_RETENTION_DAYS = 90;

export interface Site {
  siteKey: string;
  dashboardKeyHash: string;
  /** As registered by gotmar init (the package.json name) until the owner names it. Readers get siteLabel(). */
  name: string;
  /** The owner typed the name in Settings: show it exactly as written. */
  nameSet?: boolean;
  createdAt: string;
  plan: "free" | "pro";
  /**
   * The site's address as its owner gave it (gotmar init, Settings, or their own audit): an http(s)
   * origin. Never taken from hits, which anyone with the public site key can send.
   */
  siteUrl?: string;
  /**
   * Who set siteUrl: the owner in Settings (never overwritten by init), gotmar init (updated by the next
   * init), or an audit (only fills a blank). Unset on older sites: treated as the owner's, to be safe.
   */
  siteUrlSetBy?: "owner" | "init" | "audit";
  /** Who set each profile field. gotmar init refreshes its own fields; the owner's Settings edits stay. */
  profileSetBy?: Partial<Record<keyof SiteProfile, "owner" | "init">>;
  /** Account that owns the site (Clerk user id, or a dev_ id locally). Unset: private link only. */
  ownerId?: string;
  /** Where the Monday note goes. Set when the owner adds the site to their account. */
  ownerEmail?: string;
  /**
   * The owner turned the private link off: /d/gmd_… then opens only for the signed-in owner.
   * Only possible once the site has an owner, so nobody is locked out.
   */
  linkOff?: boolean;
  /** The owner unsubscribed from the Monday note. */
  emailOff?: boolean;
  /** When the first hit was seen (ISO), kept so setup can show it after the hit itself has aged out. */
  firstHitAt?: string;
  /** The last IndexNow submission from the dashboard (pages sent to Bing), or why it failed. */
  indexNow?: IndexNowResult;
  /** The owner said the site is verified with Google some way Gotmar can't see (DNS, Analytics). */
  googleConfirmedAt?: string;
  /**
   * The owner said the site is in Bing Webmaster Tools. Importing from Search Console (what GOTMAR.md
   * recommends) adds no tag to the page, so the audit can't see it: only the owner can say so.
   */
  bingConfirmedAt?: string;
  /** When Gotmar started its automatic first audit and Bing submission (ISO). Runs once. */
  autoSetupAt?: string;
  /** Weekly job bookkeeping (ISO timestamps). */
  lastWeeklyAt?: string;
  lastNoteSentAt?: string;
  lastAudit?: AuditReport;
  /** The audit before lastAudit, so Site health can say what changed since the last check. */
  prevAudit?: AuditReport;
  /**
   * The issues the last weekly audit found. The Monday note compares the new weekly audit with
   * these, so "what changed" covers the week even when the dashboard re-checked the site in between.
   */
  weeklyIssues?: { at: string; finalUrl: string; issues: AuditReport["issues"] };
  /** When the dashboard last started a background re-check of a stale audit (ISO). */
  auditRefreshAt?: string;
  /** When each status milestone (On Google, Launched…) first turned green (ISO), so a quiet month doesn't undo it. */
  milestonesDone?: Partial<Record<"google" | "bing" | "ai" | "tracking" | "health" | "launch", string>>;
  /** What the product is and who it's for: drives Community, AI visibility and Content. */
  profile?: SiteProfile;
  /** Manual AI-answer log: ISO week ("2026-W49") -> prompt id -> was the product mentioned. */
  aiChecks?: Record<string, Record<string, "yes" | "no">>;
  /** Listings the owner marked as submitted (ids from lib/grow.ts). */
  listingsDone?: string[];
}

export interface SiteProfile {
  /** "Invoices for freelancers that chase late payers for you." */
  oneLiner?: string;
  /** "invoicing app" */
  category?: string;
  /** "freelancers" */
  audience?: string;
  /** Words people use when they need it: "chase invoices", "late payment reminder". */
  keywords?: string[];
  competitors?: string[];
  /** Questions buyers ask before choosing a product like this. */
  questions?: string[];
}

export type StoredHit =
  | {
      kind: "view";
      ts: number;
      host: string;
      path: string;
      ref?: string;
      src?: { type: string; name: string };
      utm?: { source?: string; medium?: string; campaign?: string };
      country?: string;
      device?: string;
      /** Previous page on the same site, for page-to-page flow. */
      from?: string;
    }
  /** Aggregate interaction counts from <GotmarScript />. No visitor or session id. */
  | { kind: "click"; ts: number; path: string; tag: string; label: string; dest?: string; out?: boolean; device?: string }
  | { kind: "nav"; ts: number; from: string; to: string }
  | { kind: "scroll"; ts: number; path: string; depth: 0 | 25 | 50 | 75 | 100 }
  | { kind: "bot"; ts: number; host: string; path: string; bot: { name: string; type: string } }
  | { kind: "event"; ts: number; name: string; props?: Record<string, string | number | boolean> };

export function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

// ---------------------------------------------------------------- Profile

const LIST_MAX = 10;
const cleanText = (v: unknown, max = 160) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const cleanList = (v: unknown, max = 120) =>
  [...new Set((Array.isArray(v) ? v : []).map((x) => cleanText(x, max)).filter(Boolean))].slice(0, LIST_MAX);

/** Accepts anything (form, JSON body) and keeps only well-formed profile fields. */
export function cleanProfile(input: unknown): SiteProfile {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const profile: SiteProfile = {
    oneLiner: cleanText(o.oneLiner, 200),
    category: cleanText(o.category, 60),
    audience: cleanText(o.audience, 80),
    keywords: cleanList(o.keywords, 60),
    competitors: cleanList(o.competitors, 60),
    questions: cleanList(o.questions, 200),
  };
  for (const [k, v] of Object.entries(profile)) if (!v || (Array.isArray(v) && !v.length)) delete profile[k as keyof SiteProfile];
  return profile;
}

/**
 * Turns what an owner typed ("myapp.com", "https://myapp.com/pricing") into an origin
 * ("https://myapp.com"), or null if it isn't a plain http(s) address.
 */
export function cleanSiteUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let raw = input.trim();
  if (!raw || raw.length > 300) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || !u.hostname) return null;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
  if (!local && !u.hostname.includes(".")) return null;
  return u.origin;
}

/**
 * The address Gotmar links to, frames and audits for a site. Only owner-supplied values count:
 * the saved siteUrl, else the address the owner last audited. Hits never decide it.
 */
export function siteAddress(site: Pick<Site, "siteUrl" | "lastAudit">): string | null {
  return cleanSiteUrl(site.siteUrl) ?? cleanSiteUrl(site.lastAudit?.finalUrl);
}

/**
 * Saves the site address. The owner (Settings) always wins; gotmar init replaces an address that init
 * or an audit set, so a new domain in gotmar.config.json reaches the dashboard; an audit only fills a blank.
 */
export async function setSiteUrl(siteKey: string, input: unknown, by: "owner" | "init" | "audit"): Promise<string | null> {
  const url = cleanSiteUrl(input);
  if (!url) return null;
  await updateSite(siteKey, (site) => {
    const current = site.siteUrl ? (site.siteUrlSetBy ?? "owner") : null;
    const replace = by === "owner" || !current || (by === "init" && current !== "owner");
    if (!replace) return;
    site.siteUrl = url;
    site.siteUrlSetBy = by;
  });
  return url;
}

/** Read-modify-write one site. Returns false when the site is gone. */
export async function updateSite(siteKey: string, change: (site: Site) => void): Promise<boolean> {
  return !!(await backend().updateSite<Site, void>(siteKey, change));
}

/**
 * From `gotmar init`: sets each profile field unless the owner edited it in Settings, so re-running init
 * after the product changes updates the dashboard. Fields from older sites with no record of who set
 * them are only filled when empty.
 */
export async function mergeProfile(siteKey: string, incoming: SiteProfile): Promise<void> {
  if (!Object.keys(incoming).length) return;
  await updateSite(siteKey, (site) => applyInitProfile(site, incoming));
}

export function applyInitProfile(site: Pick<Site, "profile" | "profileSetBy">, incoming: SiteProfile): void {
  const current = site.profile ?? {};
  const merged: SiteProfile = { ...current };
  const setBy = { ...site.profileSetBy };
  for (const [k, v] of Object.entries(incoming) as Array<[keyof SiteProfile, never]>) {
    const have = current[k];
    const empty = have === undefined || (Array.isArray(have) && !have.length);
    if (setBy[k] === "owner" || (!empty && !setBy[k])) continue;
    merged[k] = v;
    setBy[k] = "init";
  }
  site.profile = merged;
  site.profileSetBy = setBy;
}

/** Settings: the owner saved the profile. Fields they changed (or cleared) are theirs from now on. */
export function applyOwnerProfile(site: Pick<Site, "profile" | "profileSetBy">, next: SiteProfile): void {
  const current = site.profile ?? {};
  const setBy = { ...site.profileSetBy };
  const keys = new Set([...Object.keys(current), ...Object.keys(next)]) as Set<keyof SiteProfile>;
  for (const k of keys) if (JSON.stringify(current[k] ?? null) !== JSON.stringify(next[k] ?? null)) setBy[k] = "owner";
  site.profile = next;
  site.profileSetBy = setBy;
}

// ---------------------------------------------------------------- Sites

const cleanEmail = (email: string | null | undefined) => (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.slice(0, 254) : undefined);

/**
 * Called by `gotmar init`. The dashboard key proves the caller made the site; ownerId comes from a
 * signed-in CLI. An unowned site is adopted by the first signed-in owner who registers it again.
 */
export async function registerSite(
  siteKey: string,
  dashboardKey: string,
  name: string,
  ownerId?: string,
  ownerEmail?: string | null,
): Promise<"created" | "exists" | "conflict" | "owned-by-other"> {
  const db = backend();
  const hash = hashKey(dashboardKey);
  const email = cleanEmail(ownerEmail);
  const site: Site = {
    siteKey,
    dashboardKeyHash: hash,
    name: name.slice(0, 80),
    createdAt: new Date().toISOString(),
    plan: "free",
    ...(ownerId ? { ownerId } : {}),
    ...(ownerId && email ? { ownerEmail: email } : {}),
  };
  if (await db.insertSite(site)) return "created";
  const updated = await db.updateSite<Site, "exists" | "conflict" | "owned-by-other">(siteKey, (existing) => {
    if (existing.dashboardKeyHash !== hash) return "conflict";
    if (ownerId && existing.ownerId && existing.ownerId !== ownerId) return "owned-by-other";
    if (ownerId && !existing.ownerId) {
      existing.ownerId = ownerId;
      if (email) existing.ownerEmail = email;
    } else if (ownerId && email && existing.ownerId === ownerId) existing.ownerEmail = email; // follows the account's current email
    return "exists";
  });
  // Insert failed but the key isn't there: the dashboard key is already used by another site.
  return updated?.result ?? "conflict";
}

/** Every reader gets the site under its display name (the brand or domain, not "@acme/web"). */
function shown<T extends Site | null>(site: T): T {
  if (site) site.name = siteLabel(site);
  return site;
}

export async function getSite(siteKey: string): Promise<Site | null> {
  if (!SITE_KEY_RE.test(siteKey)) return null;
  return shown(await backend().getSite<Site>(siteKey));
}

export async function listSitesByOwner(ownerId: string): Promise<Site[]> {
  return (await backend().listSitesByOwner<Site>(ownerId)).map(shown);
}

export async function listAllSites(): Promise<Site[]> {
  return (await backend().listSites<Site>()).map(shown);
}

export async function getSiteByDashboardKey(dashboardKey: string): Promise<Site | null> {
  if (!DASHBOARD_KEY_RE.test(dashboardKey)) return null;
  return shown(await backend().getSiteByDashboardHash<Site>(hashKey(dashboardKey)));
}

/** Adds a site opened by its private link to the viewer's account. */
export async function claimSite(
  dashboardKey: string,
  ownerId: string,
  ownerEmail?: string | null,
): Promise<{ result: "claimed" | "already-yours" | "owned-by-other" | "not-found"; siteKey?: string }> {
  const site = await getSiteByDashboardKey(dashboardKey);
  if (!site) return { result: "not-found" };
  const email = cleanEmail(ownerEmail);
  const updated = await backend().updateSite<Site, "claimed" | "already-yours" | "owned-by-other">(site.siteKey, (s) => {
    if (s.ownerId === ownerId) return "already-yours";
    if (s.ownerId) return "owned-by-other";
    s.ownerId = ownerId;
    if (email) s.ownerEmail = email;
    return "claimed";
  });
  if (!updated) return { result: "not-found" };
  return updated.result === "owned-by-other" ? { result: updated.result } : { result: updated.result, siteKey: site.siteKey };
}

export async function saveLastAudit(siteKey: string, report: AuditReport): Promise<void> {
  await updateSite(siteKey, (site) => {
    const prev = site.lastAudit;
    // Only compare like with like: an audit of a different URL is not "the previous run".
    if (prev && prev.finalUrl === report.finalUrl && prev.facts) site.prevAudit = prev;
    else if (prev && prev.finalUrl !== report.finalUrl) delete site.prevAudit;
    site.lastAudit = report;
  });
}

// ---------------------------------------------------------------- Hits

export async function appendHit(siteKey: string, hit: StoredHit): Promise<void> {
  await backend().appendHit(siteKey, cleanHit(hit));
}

/** Cleaned on the way out too, so hits stored before the filter existed don't count as visits. */
export async function readHits(siteKey: string, sinceTs: number): Promise<StoredHit[]> {
  return (await backend().readHits<StoredHit>(siteKey, sinceTs)).map(cleanHit);
}

export async function pruneOldHits(now = Date.now()): Promise<number> {
  return backend().pruneHits(now - HIT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

// ---------------------------------------------------------------- Small documents (CLI auth)

export function readDoc<T>(name: string, fallback: T): Promise<T> {
  return backend().readDoc(name, fallback);
}

export function updateDoc<T, R>(name: string, fallback: T, change: (doc: T) => R): Promise<R> {
  return backend().updateDoc(name, fallback, change);
}

// ---------------------------------------------------------------- Pro waitlist
// Launch is free-only; Pro (research, briefs, AI-answer check, journeys) opens to this list first.
// The email is personal data: list it in the privacy policy and use it only to announce Pro.

export const WAITLIST_WANTS = ["research", "briefs", "ai-check", "journeys"] as const;
export const WAITLIST_FROM = ["pricing", "pro", "dashboard", "cli", "api"] as const;
export type WaitlistWant = (typeof WAITLIST_WANTS)[number];

export interface WaitlistEntry {
  email: string;
  joinedAt: string;
  site?: string;
  want?: WaitlistWant;
  /** Which surface sent them: a count of demand by channel, not tracking. */
  from?: (typeof WAITLIST_FROM)[number];
}

export async function readWaitlist(): Promise<WaitlistEntry[]> {
  return readDoc<WaitlistEntry[]>("waitlist", []);
}

/** Adds or updates an entry (one per email). Returns whether it was new. */
/** The waitlist is one document; past this it needs its own table rather than a bigger blob. */
export const WAITLIST_MAX = 20_000;

export async function joinWaitlist(entry: Omit<WaitlistEntry, "joinedAt">): Promise<"added" | "updated" | "full"> {
  return updateDoc<WaitlistEntry[], "added" | "updated" | "full">("waitlist", [], (list) => {
    const email = entry.email.toLowerCase();
    const existing = list.find((e) => e.email === email);
    if (existing) {
      // Re-joining updates what they told us; blank fields keep the earlier answer.
      for (const [k, v] of Object.entries(entry)) if (v !== undefined && k !== "email") (existing as unknown as Record<string, unknown>)[k] = v;
      return "updated";
    }
    if (list.length >= WAITLIST_MAX) return "full";
    list.push({ ...entry, email, joinedAt: new Date().toISOString() });
    return "added";
  });
}

/**
 * Audit issues the owner has already dealt with in a way the audit can't see (Search Console verified by
 * DNS, Bing imported from Search Console). Hidden from the dashboard's report and agent prompt.
 */
export function settledIssueIds(site: Pick<Site, "googleConfirmedAt" | "bingConfirmedAt">): Set<string> {
  const ids = new Set<string>();
  if (site.googleConfirmedAt) ids.add("search-console");
  if (site.bingConfirmedAt) ids.add("bing-webmaster");
  return ids;
}
