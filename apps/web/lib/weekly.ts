/**
 * The weekly job, run by a cron (vercel.json: daily at 07:00 UTC). Each run takes up to BATCH sites
 * whose last weekly run was 6.5+ days ago, so the load spreads out and a slow audit can't starve
 * the rest. For each site: re-run the audit, then email the Monday note to the owner.
 */
import { runAudit } from "@gotmar/audit";
import { renderNoteEmail, sendEmail, type SendResult } from "./email";
import { guardedFetch } from "./guard";
import { buildMondayNote } from "./note";
import { computeStats } from "./stats";
import { getSite, listAllSites, pruneOldHits, readHits, saveLastAudit, siteAddress, updateSite, type Site } from "./store";
import { unsubscribeToken } from "./token";

const DAY = 24 * 60 * 60 * 1000;
const DUE_AFTER = 6.5 * DAY;
const BATCH = Number(process.env.GOTMAR_CRON_BATCH ?? 40);

export interface WeeklyResult {
  due: number;
  processed: number;
  audited: number;
  emails: Partial<Record<SendResult | "skipped", number>>;
  errors: Array<{ siteKey: string; error: string }>;
  pruned: number;
  timedOut: boolean;
}

export function isDue(site: Site, now: number): boolean {
  return !site.lastWeeklyAt || now - Date.parse(site.lastWeeklyAt) >= DUE_AFTER;
}

export async function runWeekly(origin: string, opts: { now?: number; deadline?: number; only?: string } = {}): Promise<WeeklyResult> {
  const now = opts.now ?? Date.now();
  const deadline = opts.deadline ?? now + 240_000;
  const all = await listAllSites();
  const due = all.filter((s) => (opts.only ? s.siteKey === opts.only : isDue(s, now)));
  // Oldest first, so nobody waits more than a few days when there's a backlog.
  due.sort((a, b) => (a.lastWeeklyAt ?? "").localeCompare(b.lastWeeklyAt ?? ""));
  const result: WeeklyResult = { due: due.length, processed: 0, audited: 0, emails: {}, errors: [], pruned: 0, timedOut: false };
  const count = (k: SendResult | "skipped") => (result.emails[k] = (result.emails[k] ?? 0) + 1);

  for (const site of due.slice(0, BATCH)) {
    if (Date.now() > deadline) {
      result.timedOut = true;
      break;
    }
    try {
      const stats = computeStats(await readHits(site.siteKey, now - 28 * DAY), now);
      const url = site.lastAudit?.finalUrl ?? siteAddress(site);
      if (url) {
        try {
          await saveLastAudit(site.siteKey, await runAudit(url, { fetch: guardedFetch, maxPages: 25 }));
          result.audited++;
        } catch (err) {
          result.errors.push({ siteKey: site.siteKey, error: `audit: ${(err as Error).message}` });
        }
      }
      const fresh = (await getSite(site.siteKey)) ?? site;
      let sent: SendResult | "skipped" = "skipped";
      // Only email owners who added the site to an account, haven't opted out, and have something to read.
      if (fresh.ownerEmail && !fresh.emailOff && (stats.views28 > 0 || fresh.lastAudit)) {
        const note = buildMondayNote(fresh.name, stats, fresh.lastAudit, fresh.prevAudit);
        const msg = renderNoteEmail({
          siteName: fresh.name,
          note,
          dashboardUrl: `${origin}/d/${fresh.siteKey}`,
          unsubscribeUrl: `${origin}/api/unsubscribe?s=${fresh.siteKey}&t=${unsubscribeToken(fresh.siteKey)}`,
        });
        sent = await sendEmail(fresh.ownerEmail, msg);
      }
      count(sent);
      await updateSite(site.siteKey, (s) => {
        s.lastWeeklyAt = new Date(now).toISOString();
        if (sent === "sent" || sent === "outbox") s.lastNoteSentAt = new Date(now).toISOString();
      });
      result.processed++;
    } catch (err) {
      result.errors.push({ siteKey: site.siteKey, error: (err as Error).message });
    }
  }
  result.pruned = await pruneOldHits(now);
  return result;
}
