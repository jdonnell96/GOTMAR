/**
 * First-run setup: the ordered steps from "gotmar init just ran" to "launched", one at a time.
 *
 * Each step is done only on evidence Gotmar can see (a hit arrived, the audit ran, IndexNow accepted
 * the pages, the Google tag is on the live site), and carries the time that evidence appeared, so
 * the dashboard can show a green check with a timestamp. The first step that isn't done is the
 * current one; it says what to do and offers something to copy or a one-click job.
 *
 * Gotmar does what it can itself: the first audit and the Bing submission run automatically when
 * the first visit arrives (see autoSetup in app/d/[key]/page.tsx). Google needs the owner's own
 * account, so that step stays theirs.
 */
import { LAUNCH_CHANNELS, LINKS } from "@gotmar/audit";
import { siteAddress, type Site, type StoredHit } from "./store";

export const AGENT_SETUP_PROMPT = "Set up Gotmar by following GOTMAR.md, then show me the human steps.";
export const GOOGLE_TAG_PROMPT =
  'Add this Google verification code to metadata.verification.google in the root layout, then deploy: PASTE-THE-CODE-HERE';

export const CRAWL_FILES_PROMPT =
  "Finish step 5 of GOTMAR.md (sitemap, robots.txt, llms.txt and the gotmar-indexnow.txt route), then build so I can deploy.";

/** How long after an automatic run starts the dashboard keeps saying "working on it". */
export const AUTO_SETUP_WINDOW_MS = 3 * 60 * 1000;

export type SetupStepId = "create" | "install" | "audit" | "bing" | "google" | "launch";

export interface SetupStep {
  id: SetupStepId;
  /** What the step is, as a to-do: "Install tracking". */
  title: string;
  done: boolean;
  /** What happened, once done: "First visit received". */
  doneText?: string;
  /** When the evidence appeared (ms). Shown next to the green check. */
  at?: number;
  /** Shown while this is the current step. */
  body?: string;
  /** Numbered instructions for steps only the owner can do. */
  list?: string[];
  copy?: { label: string; text: string };
  /** A job Gotmar runs on one click. "audit" needs the site address, or asks for it. */
  run?: { job: "audit" | "indexnow"; label: string };
  /** A way to say "this is done, you just can't see it" (Google verified through DNS). */
  confirm?: { label: string };
  link?: { label: string; href: string; external?: boolean };
  /** Gotmar is waiting for something to arrive or working on it: the page refreshes itself. */
  waiting?: string;
  /** The last try failed: why, in the owner's words. */
  problem?: string;
}

export interface Setup {
  steps: SetupStep[];
  /** The first step that isn't done, or null when setup is complete. */
  current: SetupStep | null;
  doneCount: number;
  /** True while a step is waiting, so the page should refresh itself. */
  live: boolean;
}

const sourceIs = (h: StoredHit, names: string[]) => h.kind === "view" && !!h.src && names.includes(h.src.name);

export function computeSetup(site: Site, hits: StoredHit[], base: string, now = Date.now()): Setup {
  const address = siteAddress(site);
  const audit = site.lastAudit;
  const facts = audit?.facts ?? null;

  let firstHit = Infinity;
  let lastGoogle = 0;
  let lastBing = 0;
  let lastLaunch = 0;
  const launchNames = LAUNCH_CHANNELS.flatMap((c) => c.sourceNames);
  for (const h of hits) {
    if (h.ts < firstHit) firstHit = h.ts;
    if ((h.kind === "bot" && h.bot.name === "Googlebot") || sourceIs(h, ["Google"])) lastGoogle = Math.max(lastGoogle, h.ts);
    if ((h.kind === "bot" && h.bot.name === "Bingbot") || sourceIs(h, ["Bing", "DuckDuckGo"])) lastBing = Math.max(lastBing, h.ts);
    // Reply links from the Community page (utm_medium=community) aren't a launch.
    if (sourceIs(h, launchNames) && !(h.kind === "view" && h.utm?.medium?.toLowerCase() === "community")) lastLaunch = Math.max(lastLaunch, h.ts);
  }
  const savedFirst = site.firstHitAt ? Date.parse(site.firstHitAt) : NaN;
  const firstHitAt = Number.isFinite(savedFirst) ? savedFirst : Number.isFinite(firstHit) ? firstHit : undefined;
  const installed = firstHitAt !== undefined;
  const autoStarted = site.autoSetupAt ? Date.parse(site.autoSetupAt) : NaN;
  const autoRunning = Number.isFinite(autoStarted) && now - autoStarted < AUTO_SETUP_WINDOW_MS;
  const auditedAt = audit ? Date.parse(audit.fetchedAt) : NaN;

  const steps: SetupStep[] = [];

  steps.push({ id: "create", title: "Create your site", done: true, doneText: "Site created", at: Date.parse(site.createdAt) || undefined });

  steps.push(
    installed
      ? { id: "install", title: "Install tracking", done: true, doneText: "First visit received", at: firstHitAt }
      : {
          id: "install",
          title: "Install tracking",
          done: false,
          body: "Paste this into your coding agent (Cursor, Claude Code, Copilot, Lovable). It follows GOTMAR.md, which gotmar init added to your repo. Then deploy and open your site once.",
          copy: { label: "Copy prompt", text: AGENT_SETUP_PROMPT },
          waiting: "Waiting for your first visit. This turns green by itself.",
        },
  );

  if (facts) {
    steps.push({
      id: "audit",
      title: "Check your live site",
      done: true,
      doneText: `Site checked: grade ${audit!.grade}`,
      at: Number.isFinite(auditedAt) ? auditedAt : undefined,
      link: { label: "See the report", href: `${base}/health` },
    });
  } else {
    steps.push({
      id: "audit",
      title: "Check your live site",
      done: false,
      body: "Gotmar reads your live site the way Google and AI crawlers do, and writes each fix as a prompt for your agent.",
      ...(autoRunning && !audit
        ? { waiting: "Gotmar is checking your site now. This takes under a minute." }
        : { run: { job: "audit" as const, label: address ? "Check my site" : "Check this site" } }),
      ...(audit && !facts ? { problem: "The last check couldn’t load your site. Make sure the address is right and the site is live." } : {}),
    });
  }

  const sent = site.indexNow;
  if (sent?.ok || lastBing) {
    steps.push({
      id: "bing",
      title: "Send your pages to Bing",
      done: true,
      doneText: sent?.ok ? `${sent.urls ?? 0} page${sent.urls === 1 ? "" : "s"} sent to Bing` : "Bing is reading your site",
      at: sent?.ok ? Date.parse(sent.at) || undefined : lastBing,
    });
  } else {
    steps.push({
      id: "bing",
      title: "Send your pages to Bing",
      done: false,
      body: "One click sends every page in your sitemap to Bing through IndexNow. Bing’s index also feeds DuckDuckGo, Copilot and ChatGPT search.",
      ...(autoRunning && !sent ? { waiting: "Gotmar is sending your pages now." } : { run: { job: "indexnow" as const, label: "Send my pages to Bing" } }),
      ...(sent && !sent.ok && sent.message ? { problem: sent.message } : {}),
      ...(sent && !sent.ok && sent.agentFix ? { copy: { label: "Copy prompt for your agent", text: CRAWL_FILES_PROMPT } } : {}),
    });
  }

  // Done only on proof of verification: the tag on the live site, or the owner's word that they
  // verified another way. Googlebot visiting is not verification, so it never ticks this step.
  const confirmedAt = site.googleConfirmedAt ? Date.parse(site.googleConfirmedAt) : NaN;
  if (facts?.googleVerification || Number.isFinite(confirmedAt)) {
    steps.push({
      id: "google",
      title: "Verify with Google",
      done: true,
      doneText: facts?.googleVerification ? "Google verification is live" : "Verified with Google",
      at: facts?.googleVerification ? (Number.isFinite(auditedAt) ? auditedAt : undefined) : confirmedAt,
    });
  } else {
    steps.push({
      id: "google",
      title: "Verify with Google",
      done: false,
      body: lastGoogle
        ? "Google has already found your site. Verifying it lets you submit your sitemap and see which searches show you. Google only accepts this from you, in your own account: about 2 minutes."
        : "Google only accepts this from you, in your own Google account. It takes about 2 minutes.",
      confirm: { label: "I verified another way" },
      list: [
        "Open Search Console, click Add property, choose URL prefix and enter your site’s address.",
        "Choose the HTML tag method and copy the code inside content=\"…\".",
        "Paste the prompt below into your agent with that code, and deploy.",
        "Back in Search Console, click Verify, then open Sitemaps and submit sitemap.xml.",
      ],
      link: { label: "Open Search Console", href: LINKS.searchConsole, external: true },
      copy: { label: "Copy prompt for your agent", text: GOOGLE_TAG_PROMPT },
      run: { job: "audit", label: "I’ve done it: check again" },
    });
  }

  steps.push(
    lastLaunch
      ? { id: "launch", title: "Launch", done: true, doneText: "First launch visit arrived", at: lastLaunch, link: { label: "See every channel", href: `${base}/launch` } }
      : {
          id: "launch",
          title: "Launch",
          done: false,
          body: `${LAUNCH_CHANNELS.length} places to post, each with its own tracked link, so you can see which one works. You post; Gotmar counts.`,
          link: { label: "Open your launch plan", href: `${base}/launch` },
          waiting: "This turns green when the first visit from a launch link arrives.",
        },
  );

  const current = steps.find((s) => !s.done) ?? null;
  return { steps, current, doneCount: steps.filter((s) => s.done).length, live: !!current?.waiting && current.id !== "launch" };
}
