import Link from "next/link";
import { PageHead, Ranked, SOURCE_LABEL } from "@/components/dash-bits";
import { StatCards } from "@/components/stat-cards";
import { Sankey, type SankeyLink, type SankeyNode } from "@/components/sankey";
import { loadDashboard } from "@/lib/dashboard";
import { computePageStats, type PageStats } from "@/lib/pages";
import { computeStats } from "@/lib/stats";

export const dynamic = "force-dynamic";

/** Sources -> landing pages, top 6 of each, the rest folded into "Other". */
function buildSiteFlow(landings: PageStats["landings"]): { columns: SankeyNode[][]; links: SankeyLink[] } {
  const totals = (key: "source" | "page") => {
    const m = new Map<string, number>();
    for (const l of landings) m.set(l[key], (m.get(l[key]) ?? 0) + l.count);
    return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  };
  const keep = (rows: Array<{ name: string; count: number }>) => new Set(rows.length > 7 ? rows.slice(0, 6).map((r) => r.name) : rows.map((r) => r.name));
  const srcKeep = keep(totals("source"));
  const pageKeep = keep(totals("page"));
  const src = (n: string) => (srcKeep.has(n) ? n : "Other sources");
  const pg = (n: string) => (pageKeep.has(n) ? n : "Other pages");
  const links = new Map<string, SankeyLink>();
  const left = new Map<string, number>();
  const right = new Map<string, number>();
  for (const l of landings) {
    const s = src(l.source);
    const p = pg(l.page);
    left.set(s, (left.get(s) ?? 0) + l.count);
    right.set(p, (right.get(p) ?? 0) + l.count);
    const id = `${s}→${p}`;
    const link = links.get(id) ?? { from: `s:${s}`, to: `p:${p}`, value: 0 };
    link.value += l.count;
    links.set(id, link);
  }
  // "Other" always last, so the largest named flows stay on top.
  const nodes = (m: Map<string, number>, prefix: string, other: string, kind: SankeyNode["kind"]): SankeyNode[] =>
    [...m.entries()]
      .sort((a, b) => (a[0] === other ? 1 : b[0] === other ? -1 : b[1] - a[1]))
      .map(([name, value]) => ({ id: `${prefix}${name}`, label: name, value, kind }));
  return { columns: [nodes(left, "s:", "Other sources", "source"), nodes(right, "p:", "Other pages", "page")], links: [...links.values()] };
}

export default async function Traffic({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { hits } = await loadDashboard(key);
  const stats = computeStats(hits);
  const pageStats = computePageStats(hits);
  const siteFlow = buildSiteFlow(pageStats.landings);

  return (
    <main>
      <PageHead title="Traffic">Last 28 days · every number counts page views or clicks, not people. No cookies, no visitor IDs.</PageHead>

      <StatCards stats={stats} />

      <div className="card" style={{ marginTop: 16 }}>
        <div className="spread">
          <h3 style={{ margin: 0 }}>Where visitors land</h3>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            Source → first page · hover a band for its count
          </span>
        </div>
        {siteFlow.links.length ? (
          <Sankey columns={siteFlow.columns} links={siteFlow.links} label="Traffic sources flowing to landing pages" />
        ) : (
          <p className="muted">No landings yet.</p>
        )}
      </div>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Where visitors come from</h3>
          <div className="row" style={{ margin: "8px 0 12px" }}>
            {Object.entries(stats.sourceTypes)
              .filter(([, n]) => n > 0)
              .map(([type, n]) => (
                <span key={type} className="tag">
                  {SOURCE_LABEL[type] ?? type}: {n}
                </span>
              ))}
          </div>
          <Ranked rows={stats.topSources} empty="No referrers yet. Direct visits only." />
        </div>
        <div className="card">
          <h3>Top landing pages</h3>
          <Ranked rows={stats.topPages} empty="No visits yet." />
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="spread" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>Pages and clicks</h3>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            {pageStats.pageviews} page views · {pageStats.clicks} clicks · open a page for its click map
          </span>
        </div>
        {!pageStats.hasScript && (
          <p className="callout" style={{ marginTop: 4 }}>
            Add <code>{"<GotmarScript />"}</code> to the root layout to see clicks, scroll depth and in-app page changes (GOTMAR.md step 2). No cookie and no visitor ID.
          </p>
        )}
        {pageStats.pages.length ? (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Page</th>
                  <th style={{ textAlign: "right" }}>Views</th>
                  <th style={{ textAlign: "right" }}>Landed</th>
                  <th style={{ textAlign: "right" }}>Went on</th>
                  <th style={{ textAlign: "right" }}>Clicks</th>
                  <th>Most clicked</th>
                </tr>
              </thead>
              <tbody>
                {pageStats.pages.slice(0, 25).map((p) => (
                  <tr key={p.path}>
                    <td style={{ overflowWrap: "anywhere" }}>
                      <Link className="pagelink" href={`/d/${key}/p?path=${encodeURIComponent(p.path)}`}>
                        {p.path}
                      </Link>
                    </td>
                    <td className="num">{p.views}</td>
                    <td className="num">{p.entries}</td>
                    <td className="num">{p.views ? `${Math.round((p.onward / p.views) * 100)}%` : "–"}</td>
                    <td className="num">{p.clicks}</td>
                    <td className="muted" style={{ fontSize: "0.85rem" }}>
                      {p.topClick ? `${p.topClick.label} (${p.topClick.count})` : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No page views yet.</p>
        )}
      </div>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Countries</h3>
          <Ranked rows={stats.countries.slice(0, 8)} empty="No country data yet (your host adds it on Vercel and Cloudflare)." />
        </div>
        <div className="card">
          <h3>Devices</h3>
          <Ranked rows={stats.devices} empty="No visits yet." />
        </div>
      </div>
    </main>
  );
}
