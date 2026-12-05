import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { foldOther, Sankey, type SankeyLink, type SankeyNode } from "@/components/sankey";
import { computePageStats, WINDOW_DAYS, type Flow } from "@/lib/pages";
import { siteForKey } from "@/lib/access";
import { readHits, siteAddress } from "@/lib/store";
import { mintViewToken } from "@/lib/token";

export const metadata: Metadata = { title: "Page", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–");

function flowNodes(flows: Flow[], side: "in" | "out"): SankeyNode[] {
  return foldOther(flows, 6, side === "in" ? "Other" : "Other pages").map((f) => {
    const kind = "other" in f ? "page" : (f as Flow).kind;
    const label = kind === "out" ? `↗ ${f.name}` : f.name;
    return { id: `${side}:${f.name}`, label, value: f.count, kind };
  });
}

export default async function PagePage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ path?: string }>;
}) {
  const { key } = await params;
  const { path: rawPath } = await searchParams;
  const access = await siteForKey(key);
  if (!access) notFound();
  const { site } = access;
  const path = rawPath && rawPath.startsWith("/") ? rawPath.slice(0, 512) : "/";

  const hits = await readHits(site.siteKey, Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const pageStats = computePageStats(hits);
  const page = pageStats.detail(path);
  const siteUrl = siteAddress(site);
  const mapUrl = siteUrl ? `${siteUrl}${path}?gotmar_view=${encodeURIComponent(mintViewToken(site.siteKey))}` : null;

  const left = flowNodes(page.arrivedFrom, "in");
  const right = flowNodes(page.wentTo, "out");
  const focus: SankeyNode = { id: "focus", label: path, value: page.views, kind: "focus" };
  const links: SankeyLink[] = [
    ...left.map((n) => ({ from: n.id, to: "focus", value: n.value })),
    ...right.map((n) => ({ from: "focus", to: n.id, value: n.value })),
  ];
  const maxClick = Math.max(1, ...page.clickRows.map((c) => c.count));

  return (
    <main>
      <p className="muted" style={{ fontSize: "0.9rem" }}>
        <Link href={`/d/${key}/traffic`}>← Traffic</Link> · Last {WINDOW_DAYS} days · every number counts page views or clicks, not people
      </p>
      <h1 style={{ fontSize: "1.8rem", margin: "8px 0 20px", overflowWrap: "anywhere" }}>{path}</h1>

      <div className="grid grid-4">
        <div className="card">
          <div className="stat-label">Page views</div>
          <div className="stat">{page.views}</div>
          <div className="stat-sub">{page.entries} landed here from outside</div>
        </div>
        <div className="card">
          <div className="stat-label">Went on to another page</div>
          <div className="stat">{pct(page.onward, page.views)}</div>
          <div className="stat-sub">{page.onward} of {page.views} views</div>
        </div>
        <div className="card">
          <div className="stat-label">Clicks</div>
          <div className="stat">{page.clicks}</div>
          <div className="stat-sub">{page.views ? (page.clicks / page.views).toFixed(1) : "0"} per page view</div>
        </div>
        <div className="card">
          <div className="stat-label">Scrolled halfway</div>
          <div className="stat">{page.scroll.reports ? `${Math.round(page.scroll.reach["50"] * 100)}%` : "–"}</div>
          <div className="stat-sub">{page.scroll.reports ? `${Math.round(page.scroll.reach["100"] * 100)}% reached the bottom` : "Needs <GotmarScript />"}</div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>How traffic moves through this page</h3>
        <p className="muted" style={{ fontSize: "0.85rem", marginTop: 0 }}>
          Left: where page views came from (outside sources and other pages). Right: what happened next. Hover a band for its count.
        </p>
        {page.views ? (
          <Sankey columns={[left, [focus], right]} links={links} label={`Traffic into and out of ${path}`} />
        ) : (
          <p className="muted">No views of this page yet.</p>
        )}
      </div>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>What people clicked</h3>
          {page.clickRows.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th>Element</th>
                  <th style={{ textAlign: "right" }}>Clicks</th>
                  <th style={{ textAlign: "right" }}>Of views</th>
                </tr>
              </thead>
              <tbody>
                {page.clickRows.slice(0, 15).map((c) => (
                  <tr key={`${c.tag}|${c.label}|${c.dest ?? ""}`}>
                    <td style={{ width: "100%" }}>
                      <div style={{ overflowWrap: "anywhere" }}>
                        {c.label} <span className="tag">{c.out ? "link out" : c.tag === "a" ? "link" : c.tag === "other" ? "element" : c.tag}</span>
                      </div>
                      {c.dest && c.dest !== c.label ? <div className="muted" style={{ fontSize: "0.8rem" }}>→ {c.dest}</div> : null}
                      <div className="meter">
                        <span style={{ width: `${(c.count / maxClick) * 100}%` }} />
                      </div>
                    </td>
                    <td className="num">{c.count}</td>
                    <td className="num">{pct(c.count, page.views)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">No clicks recorded. Clicks need {"<GotmarScript />"} in the root layout (see GOTMAR.md).</p>
          )}
        </div>
        <div className="card">
          <h3>How far down people scrolled</h3>
          {page.scroll.reports ? (
            <table className="table">
              <tbody>
                {(["25", "50", "75", "100"] as const).map((d) => (
                  <tr key={d}>
                    <td style={{ width: "100%" }}>
                      {d === "100" ? "Reached the bottom" : `Passed ${d}% of the page`}
                      <div className="meter">
                        <span style={{ width: `${page.scroll.reach[d] * 100}%` }} />
                      </div>
                    </td>
                    <td className="num">{Math.round(page.scroll.reach[d] * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">No scroll data yet.</p>
          )}
          <p className="muted" style={{ fontSize: "0.8rem" }}>
            Share of {page.scroll.reports} page views that reported scroll depth.
          </p>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="spread" style={{ marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>Click map</h3>
            <p className="muted" style={{ fontSize: "0.85rem", margin: "4px 0 0" }}>
              Your live page with click counts on each button and link, and how far down people scrolled. Opening it is not counted as a visit.
            </p>
          </div>
          {mapUrl ? (
            <a className="btn btn-small" href={mapUrl} target="_blank" rel="noreferrer">
              Open on your site ↗
            </a>
          ) : null}
        </div>
        {mapUrl ? (
          <iframe src={mapUrl} title={`Click map of ${path}`} className="clickmap-frame" loading="lazy" />
        ) : (
          <p className="muted">
            Add your site&rsquo;s address in <Link href={`/d/${key}/settings`}>Settings</Link> to see the click map.
          </p>
        )}
        <p className="muted" style={{ fontSize: "0.8rem", marginBottom: 0 }}>
          If the frame stays blank, your site blocks being embedded; use “Open on your site”. The link works for an hour.
        </p>
      </div>
    </main>
  );
}
