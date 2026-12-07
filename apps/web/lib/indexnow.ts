/**
 * Submits a site's sitemap URLs to IndexNow (Bing, Yandex, Seznam, Naver) from the server, so the
 * owner doesn't need a terminal. Same steps as `npx gotmar indexnow`:
 *
 * 1. read the key the site serves at /gotmar-indexnow.txt (the agent adds that route in setup);
 * 2. collect the sitemap's URLs on the same host;
 * 3. POST them to api.indexnow.org.
 *
 * The key is public by design (IndexNow fetches the same file to check it), and every request here
 * goes through the SSRF-guarded fetch. Google doesn't use IndexNow: that stays a Search Console step.
 */
import { readText } from "@gotmar/audit";

export interface IndexNowResult {
  /** ISO time of the attempt. */
  at: string;
  ok: boolean;
  /** URLs submitted (when ok). */
  urls?: number;
  /** Why it didn't work, in words the owner can act on. */
  message?: string;
  /** The fix is in the site's code (key file or sitemap missing), so the dashboard offers a prompt for the agent. */
  agentFix?: boolean;
}

const KEY_RE = /^[A-Za-z0-9-]{8,128}$/;
const MAX_URLS = 2000;
const MAX_BYTES = 2_000_000;
const ENDPOINT = "https://api.indexnow.org/indexnow";

async function text(fetcher: typeof fetch, url: string): Promise<string | null> {
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(10_000), headers: { "user-agent": "Mozilla/5.0 (compatible; GotmarAudit/0.1; +https://getgotmar.com/bot)" } });
    if (!res.ok) return null;
    return await readText(res, MAX_BYTES);
  } catch {
    return null;
  }
}

/** <loc> values from a sitemap, following one level of sitemap index. Same host only. */
export async function sitemapUrls(fetcher: typeof fetch, origin: string): Promise<string[]> {
  const host = new URL(origin).host;
  const sameHost = (u: string) => {
    try {
      return new URL(u).host === host;
    } catch {
      return false;
    }
  };
  const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
  const root = await text(fetcher, `${origin}/sitemap.xml`);
  if (!root) return [];
  const urls = new Set<string>();
  const add = (xml: string) => {
    for (const loc of locs(xml)) if (urls.size < MAX_URLS && sameHost(loc)) urls.add(loc);
  };
  if (/<sitemapindex[\s>]/i.test(root)) {
    for (const child of locs(root).filter(sameHost).slice(0, 5)) {
      const xml = await text(fetcher, child);
      if (xml) add(xml);
    }
  } else add(root);
  return [...urls];
}

export async function submitIndexNow(siteUrl: string, fetcher: typeof fetch, now = Date.now()): Promise<IndexNowResult> {
  const at = new Date(now).toISOString();
  const origin = new URL(siteUrl).origin;
  const keyLocation = `${origin}/gotmar-indexnow.txt`;
  const key = (await text(fetcher, keyLocation))?.trim();
  if (!key || !KEY_RE.test(key)) {
    return { at, ok: false, agentFix: true, message: "Your live site doesn’t serve /gotmar-indexnow.txt yet. Paste the prompt below into your agent, deploy, then try again." };
  }
  const urlList = await sitemapUrls(fetcher, origin);
  if (!urlList.length) return { at, ok: false, agentFix: true, message: "No pages found in /sitemap.xml on your live site. Paste the prompt below into your agent, deploy, then try again." };
  try {
    const res = await fetcher(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(origin).host, key, keyLocation, urlList }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 200 || res.status === 202) return { at, ok: true, urls: urlList.length };
    const why: Record<number, string> = {
      403: "IndexNow couldn’t confirm the key file. Check /gotmar-indexnow.txt opens on your live site, then try again.",
      422: "IndexNow refused some pages because they aren’t on this site’s domain. Check the sitemap’s URLs.",
      429: "IndexNow is busy. Try again in a few minutes.",
    };
    return { at, ok: false, message: why[res.status] ?? `IndexNow answered with an error (HTTP ${res.status}). Try again later.` };
  } catch {
    return { at, ok: false, message: "Couldn’t reach IndexNow. Try again in a few minutes." };
  }
}
