import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusChips } from "@/components/status-strip";
import { authMode, currentViewer, signInPath } from "@/lib/auth";
import { computeMilestones } from "@/lib/status";
import { computeStats } from "@/lib/stats";
import { listSitesByOwner, readHits, siteAddress } from "@/lib/store";

export const metadata: Metadata = { title: "Your sites", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SitesPage() {
  const viewer = await currentViewer();
  if (!viewer) redirect(signInPath("/sites"));
  const sites = await listSitesByOwner(viewer.id);
  const since = Date.now() - 28 * 24 * 60 * 60 * 1000;
  const rows = await Promise.all(
    sites.map(async (site) => {
      const hits = await readHits(site.siteKey, since);
      const stats = computeStats(hits);
      return { site, views7: stats.views7, siteUrl: siteAddress(site), milestones: computeMilestones(hits, site.lastAudit, `/d/${site.siteKey}`) };
    }),
  );

  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <div className="spread" style={{ margin: "12px 0 24px" }}>
        <div>
          <h1 style={{ fontSize: "2rem", marginBottom: 4 }}>Your sites</h1>
          <div className="muted" style={{ fontSize: "0.9rem" }}>
            Signed in as {viewer.email ?? "you"}
            {authMode() === "dev" ? (
              <>
                {" · "}
                <form className="inline-form" action="/api/dev-auth/sign-out" method="post">
                  <button className="linklike" type="submit">
                    Sign out
                  </button>
                </form>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {rows.length ? (
        <div className="site-list">
          {rows.map(({ site, views7, siteUrl, milestones }) => (
            <Link className="card site-row" href={`/d/${site.siteKey}`} key={site.siteKey}>
              <div>
                <h3 style={{ margin: 0 }}>{site.name}</h3>
                <div className="muted" style={{ fontSize: "0.9rem" }}>
                  {siteUrl ? new URL(siteUrl).host : "No site address yet"}
                </div>
                <StatusChips milestones={milestones} />
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="stat">{views7}</div>
                <div className="stat-label">visits, last 7 days</div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="card" style={{ maxWidth: 640 }}>
          <h3>No sites yet</h3>
          <p>In your app&rsquo;s folder, run:</p>
          <pre className="prompt">
            <code>{"npx gotmar login\nnpx gotmar init"}</code>
          </pre>
          <p>
            Already ran <code>gotmar init</code> before signing in? Open the private dashboard link it printed (or run{" "}
            <code>npx gotmar dashboard</code>) and click <strong>Add to my account</strong>.
          </p>
        </div>
      )}
    </main>
  );
}
