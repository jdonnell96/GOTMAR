/**
 * Keeps junk out of the visit numbers. Applied when a hit is stored and again when hits are read,
 * so sites on an older @gotmar/next and hits stored before this existed are cleaned too.
 *
 * Two kinds of junk look like people:
 * - Scanners that fetch /.env, /wp-login.php or /ads.txt with a browser's user agent. They are
 *   counted with the crawlers, as "Scanner", instead of as visits.
 * - "Referrals" from the site's own subdomains (a sign-in page on accounts.example.com) and from
 *   the owner's hosting dashboard. Those lose their source and count as direct visits.
 */

interface ViewLike {
  kind: string;
  ts: number;
  host?: string;
  path?: string;
  ref?: string;
  src?: { type: string; name: string };
}

const PROBE_PATHS = [
  /^\/\./, // dotfiles: /.env, /.git/config, /.well-known/…
  /\.(?:txt|php\d?|aspx?|jsp|cgi|env|ini|bak|sql|log|ya?ml|xml|conf|sh|py|rb|pl)$/i,
  /^\/(?:wp-|wordpress|xmlrpc|phpmyadmin|pma|cgi-bin|vendor\/|administrator\/|actuator|autodiscover|owa\/|telescope|_profiler)/i,
  /%5c|\\|\.\.\/|%00/i, // broken or traversal paths
];

export function isProbePath(path: string): boolean {
  return PROBE_PATHS.some((re) => re.test(path));
}

/** Hosting and deploy dashboards: a click from there is the owner checking their own site. */
const OWNER_TOOL_HOSTS = new Set(["vercel.com", "app.netlify.com", "dash.cloudflare.com", "railway.com", "railway.app", "dashboard.render.com", "localhost"]);

const bare = (host: string) => host.toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");

/** True when the referrer is the site itself, one of its subdomains, or its parent domain. */
export function isOwnHost(referrer: string, siteHost: string): boolean {
  const a = bare(referrer);
  const b = bare(siteHost);
  if (!a || !b) return false;
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

export function cleanHit<T extends ViewLike>(hit: T): T {
  if (hit.kind !== "view" || !hit.path) return hit;
  if (isProbePath(hit.path)) {
    return { kind: "bot", ts: hit.ts, host: hit.host ?? "", path: hit.path, bot: { name: "Scanner", type: "other" } } as unknown as T;
  }
  const src = hit.src;
  if (src && src.type === "referral" && (OWNER_TOOL_HOSTS.has(bare(src.name)) || (hit.host && isOwnHost(src.name, hit.host)))) {
    const { src: _src, ref: _ref, ...rest } = hit;
    return rest as T;
  }
  return hit;
}
