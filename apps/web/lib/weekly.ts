/**
 * The weekly job, run by a cron (vercel.json: daily at 13:00 UTC, which is Monday morning in the
 * Americas and Monday afternoon in Europe). Two things happen on separate clocks:
 *
 * - The audit: each run re-audits up to BATCH sites whose last audit run was 6.5+ days ago, so the
 *   load spreads over the week and a slow audit can't starve the rest.
 * - The Monday note: emailed on Mondays to every owner who has one coming. A site whose Monday
 *   send failed catches up on the next daily run.
 */
import { runAudit, type AuditReport } from "@gotmar/audit";
import { renderNoteEmail, sendEmail, type SendResult } from "./email";
import { autoSetup } from "./auto-setup";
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

export function auditDue(site: Site, now: number): boolean {
  return !site.lastWeeklyAt || now - Date.parse(site.lastWeeklyAt) >= DUE_AFTER;
}

/** Monday (UTC), or the days after a Monday that was missed. Never twice in one week. */
export function noteDue(site: Site, now: number): boolean {
  if (!site.ownerEmail || site.emailOff) return false;
  const last = site.lastNoteSentAt ? Date.parse(site.lastNoteSentAt) : NaN;
  if (new Date(now).getUTCDay() === 1) return !Number.isFinite(last) || now - last >= 5 * DAY;
  return Number.isFinite(last) && now - last >= 8 * DAY;
}

/**
 * The address the weekly audit checks: the owner's saved site address (Settings, gotmar init), else
 * the one they last audited. The saved address comes first so a changed domain is followed.
 */
export function weeklyAuditUrl(site: Pick<Site, "siteUrl" | "lastAudit">): string | null {
  return siteAddress(site);
}

/**
 * What the Monday note compares the latest audit with: the last weekly audit of the same address, or
 * (sites from before weekly baselines existed) the previous audit.
 */
export function weekBaseline(site: Pick<Site, "lastAudit" | "prevAudit" | "weeklyIssues">): Pick<AuditReport, "issues"> | undefined {
  const latest = site.lastAudit;
  if (!latest) return undefined;
  const w = site.weeklyIssues;
  if (w && w.finalUrl === latest.finalUrl && w.at !== latest.fetchedAt) return { issues: w.issues };
  if (w) return undefined;
  return site.prevAudit;
}

export function isDue(site: Site, now: number): boolean {
  return auditDue(site, now) || noteDue(site, now);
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
  let audits = 0;

  for (const site of due) {
    if (Date.now() > deadline) {
      result.timedOut = true;
      break;
    }
    // ?site=<key> runs both for that one site, whatever the day.
    const doAudit = (!!opts.only || auditDue(site, now)) && audits < BATCH;
    const doNote = opts.only ? !!site.ownerEmail && !site.emailOff : noteDue(site, now);
    if (!doAudit && !doNote) continue;
    try {
      const stats = computeStats(await readHits(site.siteKey, now - 28 * DAY), now);
      const url = weeklyAuditUrl(site);
      if (doAudit) audits++;
      // Live (visits arrived) but the owner hasn't opened the dashboard since: the first check and the
      // Bing submission happen here, so they still run by themselves within a day.
      const firstRun = !site.lastAudit && !site.autoSetupAt && stats.views28 > 0;
      if (doAudit && url && firstRun) {
        await autoSetup(site.siteKey, url);
        result.audited++;
      } else if (doAudit && url) {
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
      if (doNote && fresh.ownerEmail && !fresh.emailOff && (stats.views28 > 0 || fresh.lastAudit)) {
        const note = buildMondayNote(fresh.name, stats, fresh.lastAudit, weekBaseline(fresh));
        const msg = renderNoteEmail({
          siteName: fresh.name,
          note,
          dashboardUrl: `${origin}/d/${fresh.siteKey}`,
          unsubscribeUrl: `${origin}/api/unsubscribe?s=${fresh.siteKey}&t=${unsubscribeToken(fresh.siteKey)}`,
        });
        sent = await sendEmail(fresh.ownerEmail, msg);
      }
      count(sent);
      const weekly = fresh.lastAudit;
      await updateSite(site.siteKey, (s) => {
        if (doAudit) s.lastWeeklyAt = new Date(now).toISOString();
        // This week's issues become what next week's note compares with.
        if (doAudit && weekly?.facts && s.lastAudit?.fetchedAt === weekly.fetchedAt) {
          s.weeklyIssues = { at: weekly.fetchedAt, finalUrl: weekly.finalUrl, issues: weekly.issues };
        }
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
