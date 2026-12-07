/**
 * "What's working for you": one milestone per GTM outcome, each backed by evidence we can see.
 *
 * We never connect to Google or Bing, so "You're on Google" means people arrived from Google search;
 * Googlebot reading the site or the verification tag being live counts as progress, not done.
 * Every milestone that isn't done says what happens next and, where it's the owner's job, links to it.
 */
import { LAUNCH_CHANNELS, LINKS, type AuditReport, type LaunchChannel } from "@gotmar/audit";
import type { Site, StoredHit } from "./store";

export type MilestoneState = "done" | "progress" | "todo";

export interface Milestone {
  id: "google" | "bing" | "ai" | "tracking" | "health" | "launch";
  /** Short name for chips: "On Google". */
  short: string;
  state: MilestoneState;
  headline: string;
  detail: string;
  action?: { label: string; href: string; external?: boolean };
}

const DAY = 24 * 60 * 60 * 1000;
const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/** Owner-only links (Search Console, Bing) the audit reports as human steps. */
const HUMAN_STEP_IDS = /search-console|bing/;

export type MilestoneId = Milestone["id"];

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * A milestone that was green before but has no evidence in the last 28 days. Being on Google doesn't
 * stop because a month was quiet, so it shows as "quiet lately" with the date it first happened,
 * instead of falling back to the first-time to-do (which would tell the owner to set it up again).
 * Tracking is the exception: no visits for 28 days after visits did arrive usually means it broke.
 */
function quietSince(m: Milestone, firstAt: string | undefined): Milestone {
  if (m.state === "done" || !firstAt || m.id === "health") return m;
  const since = shortDate(firstAt);
  const quiet: Partial<Record<MilestoneId, Pick<Milestone, "short" | "headline" | "detail">>> = {
    google: { short: "Google, quiet", headline: "Quiet on Google lately", detail: `No visits from Google search in 28 days (first seen ${since}).` },
    bing: { short: "Bing, quiet", headline: "Quiet on Bing lately", detail: `No visits from Bing or DuckDuckGo in 28 days (first seen ${since}).` },
    ai: { short: "AI, quiet", headline: "No AI referrals lately", detail: `No visits from AI assistants in 28 days (first seen ${since}).` },
    launch: { short: "Launch, quiet", headline: "Launch traffic has gone quiet", detail: `No visits from launch links in 28 days (first seen ${since}). Time for another post?` },
    tracking: { short: "Tracking?", headline: "No visits in 28 days", detail: `Visits were counted from ${since}, then stopped. Check that the gotmar(...) line is still in proxy.ts and deployed.` },
  };
  const q = quiet[m.id];
  if (!q) return m;
  // Only the launch plan is worth a button here: the set-up actions (verify, run an audit) were done long ago.
  return { ...m, ...q, state: m.id === "tracking" ? "todo" : "progress", action: m.id === "launch" ? m.action : undefined };
}

/**
 * `base` is the dashboard path ("/d/<key>"); actions link to its Site health and Launch pages.
 * `firstDone` holds when each milestone first turned green (Site.milestonesDone).
 */
export interface MilestoneOptions {
  base?: string;
  now?: number;
  firstDone?: Partial<Record<MilestoneId, string>>;
  /** The owner said they verified with Google another way (Site.googleConfirmedAt). */
  googleConfirmed?: boolean;
  /** The owner said the site is in Bing Webmaster Tools (Site.bingConfirmedAt). */
  bingConfirmed?: boolean;
  /** Pages were sent through IndexNow at least once (Site.indexNow.ok). */
  indexNowSent?: boolean;
}

export function computeMilestones(hits: StoredHit[], audit: AuditReport | undefined, opts: MilestoneOptions = {}): Milestone[] {
  const { base = "", now = Date.now(), firstDone = {}, googleConfirmed = false, bingConfirmed = false, indexNowSent = false } = opts;
  const since = now - 28 * DAY;
  let views = 0;
  let uiEvents = 0;
  const fromSource = new Map<string, number>();
  let aiVisits = 0;
  const botReads = new Map<string, number>();
  let aiSearchReads = 0;
  const aiNames = new Set<string>();

  for (const h of hits) {
    if (h.ts < since) continue;
    if (h.kind === "view") {
      views++;
      if (h.src) fromSource.set(h.src.name, (fromSource.get(h.src.name) ?? 0) + 1);
      if (h.src?.type === "ai") {
        aiVisits++;
        aiNames.add(h.src.name);
      }
    } else if (h.kind === "bot") {
      botReads.set(h.bot.name, (botReads.get(h.bot.name) ?? 0) + 1);
      if (h.bot.type === "ai-search" || h.bot.type === "ai-user") aiSearchReads++;
    } else if (h.kind === "click" || h.kind === "scroll" || h.kind === "nav") {
      uiEvents++;
    }
  }
  const facts = audit?.facts ?? null;
  const out: Milestone[] = [];

  // Google
  const googleVisits = fromSource.get("Google") ?? 0;
  const googlebot = botReads.get("Googlebot") ?? 0;
  if (googleVisits) {
    out.push({ id: "google", short: "On Google", state: "done", headline: "You’re on Google", detail: `${plural(googleVisits, "visit")} from Google search in the last 28 days.` });
  } else if (googlebot) {
    out.push({
      id: "google",
      short: "Google crawling",
      state: "progress",
      headline: "Google is reading your site",
      detail: `Googlebot fetched ${plural(googlebot, "page")}. Search visits usually follow within a few weeks.`,
      action: facts?.googleVerification || googleConfirmed ? undefined : { label: "Verify in Search Console", href: LINKS.searchConsole, external: true },
    });
  } else if (facts?.googleVerification || googleConfirmed) {
    out.push({
      id: "google",
      short: "Google verified",
      state: "progress",
      headline: "Verified with Google",
      detail: "Submit your sitemap in Search Console if you haven’t. Google usually crawls within days.",
      action: { label: "Open Search Console", href: LINKS.searchConsole, external: true },
    });
  } else {
    out.push({
      id: "google",
      short: "Google",
      state: "todo",
      headline: "Get on Google",
      detail: "Only you can do this, in your own Google account: verify the site and submit sitemap.xml. About 2 minutes.",
      action: { label: "Verify in Search Console", href: LINKS.searchConsole, external: true },
    });
  }

  // Bing (its index also feeds DuckDuckGo and Microsoft Copilot)
  const bingVisits = (fromSource.get("Bing") ?? 0) + (fromSource.get("DuckDuckGo") ?? 0);
  const bingbot = botReads.get("Bingbot") ?? 0;
  if (bingVisits) {
    out.push({ id: "bing", short: "On Bing", state: "done", headline: "You’re on Bing", detail: `${plural(bingVisits, "visit")} from Bing and DuckDuckGo in the last 28 days.` });
  } else if (bingbot || facts?.bingVerification || bingConfirmed || indexNowSent) {
    const inBing = !!facts?.bingVerification || bingConfirmed;
    out.push({
      id: "bing",
      short: bingbot ? "Bing crawling" : inBing ? "Bing added" : "Sent to Bing",
      state: "progress",
      headline: bingbot ? "Bing is reading your site" : inBing ? "Added to Bing" : "Pages sent to Bing",
      detail: bingbot
        ? `Bingbot fetched ${plural(bingbot, "page")}. Bing’s index also feeds DuckDuckGo and Copilot.`
        : inBing
          ? "Bing’s index also feeds DuckDuckGo and Copilot. Waiting for Bingbot’s first visit."
          : "Your pages went to Bing through IndexNow. Import the site into Bing Webmaster Tools to see how it’s doing.",
      action: inBing ? undefined : { label: "Open Bing Webmaster Tools", href: LINKS.bingWebmaster, external: true },
    });
  } else {
    out.push({
      id: "bing",
      short: "Bing",
      state: "todo",
      headline: "Get on Bing",
      detail: "Import your site from Search Console in one click. Bing’s index also feeds DuckDuckGo and Copilot.",
      action: { label: "Open Bing Webmaster Tools", href: LINKS.bingWebmaster, external: true },
    });
  }

  // AI assistants
  if (aiVisits) {
    out.push({
      id: "ai",
      short: "AI referrals",
      state: "done",
      headline: "AI assistants send you visitors",
      detail: `${plural(aiVisits, "visit")} from ${[...aiNames].slice(0, 3).join(", ")} in the last 28 days.`,
    });
  } else if (aiSearchReads || facts?.llmsTxt.found) {
    out.push({
      id: "ai",
      short: "AI-ready",
      state: "progress",
      headline: "Ready for AI search",
      detail: aiSearchReads
        ? `ChatGPT, Claude and Perplexity search crawlers read ${plural(aiSearchReads, "page")}. Visits come when they cite you.`
        : "llms.txt is live and AI search crawlers are allowed. Waiting for their first visit.",
    });
  } else {
    out.push({
      id: "ai",
      short: "AI search",
      state: "todo",
      headline: "Get into AI answers",
      detail: facts ? "llms.txt isn’t live yet. Your agent adds it in step 5 of GOTMAR.md." : "Run an audit to check llms.txt and AI crawler access.",
      action: { label: facts ? "See the fix" : "Run an audit", href: `${base}/health` },
    });
  }

  // Tracking
  if (views) {
    out.push({
      id: "tracking",
      short: "Tracking",
      state: "done",
      headline: "Tracking is live",
      detail: `${plural(views, "visit")} counted in 28 days${uiEvents ? ", with clicks and scroll depth" : ""}. No cookies, no IDs.`,
    });
  } else {
    out.push({
      id: "tracking",
      short: "Tracking",
      state: "todo",
      headline: "Waiting for your first visit",
      detail: "Ask your agent to finish step 2 of GOTMAR.md (one line in proxy.ts), then deploy and open your site.",
    });
  }

  // Site health
  if (!audit || !facts) {
    out.push({
      id: "health",
      short: "Site health",
      state: "todo",
      headline: audit ? "We couldn’t reach your site" : "Check your site’s health",
      detail: audit ? "The last audit failed to load the page. Check the URL and run it again." : "A free audit of what Google and AI crawlers see, with fixes for your agent.",
      action: { label: "Run an audit", href: `${base}/health` },
    });
  } else {
    const problems = audit.issues.filter((i) => i.severity === "critical" && !HUMAN_STEP_IDS.test(i.id));
    const live = [facts.sitemap.found && "sitemap", facts.robotsTxt.found && "robots.txt", facts.llmsTxt.found && "llms.txt", facts.jsonLdTypes.length > 0 && "structured data"].filter(Boolean);
    out.push(
      problems.length
        ? {
            id: "health",
            short: "Needs fixes",
            state: "todo",
            headline: `${plural(problems.length, "problem")} to fix`,
            detail: `${problems[0].title}${problems.length > 1 ? ", and more" : ""}. Each fix is written for your agent.`,
            action: { label: "See the fixes", href: `${base}/health` },
          }
        : {
            id: "health",
            short: "Healthy",
            state: "done",
            headline: "No critical SEO problems",
            detail: live.length ? `${live.join(", ")} ${live.length === 1 ? "is" : "are"} live.` : "The last audit found nothing blocking search.",
          },
    );
  }
  out.push(launchMilestone(hits, base, now));
  return out.map((m) => quietSince(m, firstDone[m.id]));
}

/** Milestones green now that have no first-green time saved yet: the dashboard stores these. */
export function newlyDone(milestones: Milestone[], firstDone: Partial<Record<MilestoneId, string>> = {}): MilestoneId[] {
  return milestones.filter((m) => m.state === "done" && !firstDone[m.id]).map((m) => m.id);
}

/** Visits per launch channel in the window, from utm_source or referrer (see LaunchChannel.sourceNames), minus community reply links. */
export function launchVisits(hits: StoredHit[], now = Date.now()): Array<{ channel: LaunchChannel; visits: number }> {
  const since = now - 28 * DAY;
  const bySource = new Map<string, number>();
  for (const h of hits) {
    // Community reply links (utm_medium=community) are credited on the Community page, not to a launch.
    if (h.kind !== "view" || h.ts < since || !h.src || h.utm?.medium?.toLowerCase() === "community") continue;
    bySource.set(h.src.name, (bySource.get(h.src.name) ?? 0) + 1);
  }
  return LAUNCH_CHANNELS.map((channel) => ({ channel, visits: channel.sourceNames.reduce((sum, n) => sum + (bySource.get(n) ?? 0), 0) }));
}

function launchMilestone(hits: StoredHit[], base: string, now: number): Milestone {
  const live = launchVisits(hits, now)
    .filter((r) => r.visits > 0)
    .sort((a, b) => b.visits - a.visits);
  if (!live.length) {
    return {
      id: "launch",
      short: "Launch",
      state: "todo",
      headline: "Launch your app",
      detail: `${LAUNCH_CHANNELS.length} places to post, each with a tracked link, so you can see which one works.`,
      action: { label: "See your launch plan", href: `${base}/launch` },
    };
  }
  const total = live.reduce((s, r) => s + r.visits, 0);
  const top = live.slice(0, 2).map((r) => r.channel.name.replace(/ \(.*\)$/, ""));
  return {
    id: "launch",
    short: `Launched ×${live.length}`,
    state: "done",
    headline: `Launched on ${live.length} channel${live.length === 1 ? "" : "s"}`,
    detail: `${plural(total, "visit")} from launches in 28 days, most from ${top.join(" and ")}.`,
    action: { label: "See every channel", href: `${base}/launch` },
  };
}

export function nextStep(milestones: Milestone[]): Milestone | null {
  return milestones.find((m) => m.state === "todo" && m.action) ?? milestones.find((m) => m.state === "todo") ?? null;
}

/** The milestone options a saved site supplies. */
export function milestoneOptions(
  site: Pick<Site, "milestonesDone" | "googleConfirmedAt" | "bingConfirmedAt" | "indexNow">,
  base: string,
  now = Date.now(),
): MilestoneOptions {
  return {
    base,
    now,
    firstDone: site.milestonesDone,
    googleConfirmed: !!site.googleConfirmedAt,
    bingConfirmed: !!site.bingConfirmedAt,
    indexNowSent: !!site.indexNow?.ok,
  };
}
