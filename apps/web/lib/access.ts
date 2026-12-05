/**
 * The dashboard opens two ways, both at /d/<key>:
 * - /d/gmd_…  the private link `gotmar init` prints (the key is the credential), and
 * - /d/gm_…   the site key, for the signed-in account that owns the site.
 */
import { currentViewer, type Viewer } from "./auth";
import { DASHBOARD_KEY_RE, getSite, getSiteByDashboardKey, SITE_KEY_RE, type Site } from "./store";

export interface SiteAccess {
  site: Site;
  via: "link" | "account";
  viewer: Viewer | null;
}

export async function siteForKey(key: string): Promise<SiteAccess | null> {
  if (DASHBOARD_KEY_RE.test(key)) {
    const site = await getSiteByDashboardKey(key);
    if (!site) return null;
    const viewer = await currentViewer();
    // A private link the owner turned off looks like a missing page to everyone but the owner.
    if (site.linkOff && site.ownerId && viewer?.id !== site.ownerId) return null;
    return { site, via: "link", viewer };
  }
  if (SITE_KEY_RE.test(key)) {
    const viewer = await currentViewer();
    if (!viewer) return null;
    const site = await getSite(key);
    // Someone else's site looks exactly like a missing one.
    return site && site.ownerId === viewer.id ? { site, via: "account", viewer } : null;
  }
  return null;
}
