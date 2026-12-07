/**
 * The Monday note: a plain-English summary built from templates, not an LLM,
 * so it costs nothing to send and is part of the free plan.
 */
import { newIssues, type AuditReport } from "@gotmar/audit";
import { formatRevenue, type Stats } from "./stats";

/** Human-step reminders; never news. */
const UNSCORED = new Set(["search-console", "bing-webmaster"]);

export interface MondayNote {
  subject: string;
  paragraphs: string[];
  todo: string | null;
}

function pct(now: number, prev: number): string {
  if (prev === 0) return now > 0 ? "up from 0 the week before" : "same as the week before";
  const change = Math.round(((now - prev) / prev) * 100);
  if (change === 0) return "flat on the week before";
  return `${change > 0 ? "up" : "down"} ${Math.abs(change)}% on the week before`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function buildMondayNote(
  siteName: string,
  stats: Stats,
  audit: AuditReport | undefined,
  /** What the audit a week ago found: the last weekly audit's issues, or an older full report. */
  prevAudit?: Pick<AuditReport, "issues">,
): MondayNote {
  const p: string[] = [];

  if (stats.views7 === 0 && stats.views28 === 0) {
    p.push(
      "No visits recorded yet. If the site is live, check that `gotmar(...)` is the default export of proxy.ts (or middleware.ts) and that the latest version is deployed. Visits from localhost are ignored.",
    );
  } else {
    p.push(`${plural(stats.views7, "visit")} last week, ${pct(stats.views7, stats.viewsPrev7)}.`);
    const named = stats.topSources.slice(0, 3);
    if (named.length) {
      p.push(
        `Where they came from: ${named.map((s) => `${s.name} (${s.count})`).join(", ")}${
          stats.sourceTypes.direct ? `, plus ${stats.sourceTypes.direct} direct or unknown` : ""
        } over the last 4 weeks.`,
      );
    } else {
      p.push("Every visit so far was direct (typed in, bookmarked, or the referrer was hidden).");
    }
    if (stats.topPages[0]) p.push(`Most visited page over 4 weeks: ${stats.topPages[0].name} (${stats.topPages[0].count}).`);
  }

  const aiBots = stats.botsByName.filter((b) => b.type.startsWith("ai"));
  if (stats.aiReferrals7 > 0) p.push(`AI assistants sent ${plural(stats.aiReferrals7, "visitor")} last week.`);
  if (aiBots.length) {
    p.push(
      `AI crawlers read the site ${plural(aiBots.reduce((s, b) => s + b.count, 0), "time")} in 4 weeks: ${aiBots
        .slice(0, 4)
        .map((b) => `${b.name.split(" (")[0]} ${b.count}`)
        .join(", ")}.`,
    );
  } else {
    p.push("No AI crawlers have visited yet. That's normal for a new site. Keeping llms.txt and the sitemap live, and getting a few links from other sites, speeds it up.");
  }
  const searchBots = stats.botsByName.filter((b) => b.type === "search");
  // Counted per request (robots.txt and sitemap fetches included), so "times", not "pages".
  if (searchBots.length) p.push(`Search engines crawled the site ${plural(searchBots.reduce((s, b) => s + b.count, 0), "time")} in 4 weeks (${searchBots.map((b) => b.name).join(", ")}).`);

  const signups = stats.events7.find((e) => e.name === "signup");
  if (signups) p.push(`${plural(signups.count, "new sign-up")} last week.`);

  // Revenue sits next to traffic, never attributed to it: Gotmar stores no visitor
  // identifier, so it cannot know which visit became which payment.
  const revenue = formatRevenue(stats.revenue7);
  if (revenue) {
    p.push(
      `${stats.purchases7 ? `${plural(stats.purchases7, "new purchase")}, ` : ""}${revenue} collected last week (from Stripe, including renewals).`,
    );
  }

  // What changed since last week's audit of the same address (see weekBaseline).
  const fresh = audit && prevAudit ? newIssues(prevAudit, audit).filter((i) => i.severity !== "info" && !UNSCORED.has(i.id)) : [];
  const fixed = audit && prevAudit ? newIssues(audit, prevAudit).filter((i) => i.severity !== "info" && !UNSCORED.has(i.id)) : [];
  if (fresh.length) {
    p.push(`Since last week's check, ${plural(fresh.length, "new problem")}: ${fresh.map((i) => i.title).join("; ")}.`);
  }
  if (fixed.length && !fresh.length) p.push(`Since last week's check, ${plural(fixed.length, "problem")} fixed and nothing new broke.`);
  if (audit?.facts?.pagesCrawled) {
    p.push(`The last audit checked ${plural(audit.facts.pagesCrawled, "page")} and scored ${audit.score}/100 (${audit.grade}).`);
  }

  let todo: string | null = null;
  // A regression this week beats an old warning.
  const firstFix = fresh.find((i) => i.severity === "critical") ?? fresh[0] ?? audit?.issues.find((i) => i.severity !== "info");
  if (!audit) todo = "Run your free audit from the dashboard so Gotmar can tell you the one thing to fix next.";
  else if (firstFix) todo = `${firstFix.title}. ${firstFix.fix}`;
  else todo = null;

  const subject =
    stats.views7 > 0
      ? `${siteName}: ${plural(stats.views7, "visit")} last week${stats.aiReferrals7 ? `, ${stats.aiReferrals7} from AI` : ""}`
      : `${siteName}: your Gotmar week`;
  return { subject, paragraphs: p, todo };
}
