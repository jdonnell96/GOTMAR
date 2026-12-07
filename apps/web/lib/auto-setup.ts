/**
 * What Gotmar does by itself the first time it sees a site is live: the first audit, then the Bing
 * submission. Runs once per site, after the dashboard response is sent. If either part fails, the
 * setup checklist offers the same job as a button.
 */
import { runAudit } from "@gotmar/audit";
import { guardedFetch } from "./guard";
import { submitIndexNow } from "./indexnow";
import { allowRequest } from "./limits";
import { saveLastAudit, updateSite, type Site } from "./store";

export async function autoSetup(siteKey: string, address: string): Promise<void> {
  // Registering sites is open, so cap automatic audits per target host: many throwaway sites pointed
  // at one address must not turn Gotmar into a crawler aimed at it. A skipped run retries on the next load.
  if (!allowRequest("auto-setup", new URL(address).host, 2)) return;
  // Claim the run inside the site's own update, so two dashboard loads can't both start it.
  let mine = false;
  await updateSite(siteKey, (site) => {
    mine = !site.autoSetupAt;
    if (mine) site.autoSetupAt = new Date().toISOString();
  });
  if (!mine) return;
  try {
    const report = await runAudit(address, { fetch: guardedFetch, maxPages: 25 });
    await saveLastAudit(siteKey, report);
    // Always record a Bing result once the site loads, so the checklist shows a green check or the
    // reason (no key file, no sitemap) instead of waiting on something that isn't running.
    if (!report.facts) return;
    const sent = await submitIndexNow(address, guardedFetch);
    await updateSite(siteKey, (site) => {
      site.indexNow = sent;
    });
  } catch (err) {
    console.warn(`[gotmar] automatic setup for ${siteKey} stopped: ${(err as Error)?.message ?? err}`);
  }
}

/** The dashboard re-checks a site in the background once its last audit is this old. */
export const AUDIT_STALE_MS = 24 * 60 * 60 * 1000;
/** And tries at most this often, so a site that keeps failing isn't fetched on every page load. */
const REFRESH_RETRY_MS = 60 * 60 * 1000;

export function auditStale(site: Pick<Site, "lastAudit">, now = Date.now()): boolean {
  const at = Date.parse(site.lastAudit?.fetchedAt ?? "");
  return !Number.isFinite(at) || now - at >= AUDIT_STALE_MS;
}

/**
 * Keeps Site health and the status tiles (llms.txt live, Google tag found, problems to fix) current:
 * when the owner opens the dashboard and the last audit is a day old, re-run it after the response.
 * Fixes the agent deployed show up the same day instead of waiting for the weekly run.
 */
export async function refreshAudit(siteKey: string, address: string, now = Date.now()): Promise<void> {
  if (!allowRequest("auto-setup", new URL(address).host, 2)) return;
  let mine = false;
  await updateSite(siteKey, (site) => {
    const tried = Date.parse(site.auditRefreshAt ?? "");
    mine = auditStale(site, now) && !(now - tried < REFRESH_RETRY_MS);
    if (mine) site.auditRefreshAt = new Date(now).toISOString();
  });
  if (!mine) return;
  try {
    await saveLastAudit(siteKey, await runAudit(address, { fetch: guardedFetch, maxPages: 25 }));
  } catch (err) {
    console.warn(`[gotmar] background re-check for ${siteKey} stopped: ${(err as Error)?.message ?? err}`);
  }
}
