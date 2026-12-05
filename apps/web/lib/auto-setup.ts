/**
 * What Gotmar does by itself the first time it sees a site is live: the first audit, then the Bing
 * submission. Runs once per site, after the dashboard response is sent. If either part fails, the
 * setup checklist offers the same job as a button.
 */
import { runAudit } from "@gotmar/audit";
import { guardedFetch } from "./guard";
import { submitIndexNow } from "./indexnow";
import { allowRequest } from "./limits";
import { saveLastAudit, updateSite } from "./store";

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
