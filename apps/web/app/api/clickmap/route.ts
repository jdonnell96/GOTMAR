import { computePageStats, WINDOW_DAYS } from "@/lib/pages";
import { readHits, SITE_KEY_RE } from "@/lib/store";
import { verifyViewToken } from "@/lib/token";

// Click-map data for the overlay drawn by <GotmarScript /> on the customer's own page.
// Reached server-to-server through the site's /_gotmar relay, with a token from the dashboard.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const siteKey = url.searchParams.get("k") ?? "";
  const token = url.searchParams.get("t") ?? "";
  const path = (url.searchParams.get("path") ?? "/").slice(0, 512);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  if (!SITE_KEY_RE.test(siteKey) || !verifyViewToken(siteKey, token)) return json({ error: "expired or invalid link" }, 403);

  const hits = await readHits(siteKey, Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const page = computePageStats(hits).detail(path);
  return json({
    path,
    views: page.views,
    days: WINDOW_DAYS,
    clicks: page.clickRows.slice(0, 200).map(({ tag, label, dest, count }) => ({ tag, label, dest, count })),
    scroll: page.scroll.reports ? page.scroll.reach : {},
  });
}
