import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CopyButton } from "@/components/copy-button";
import { StatusChips } from "@/components/status-strip";
import { authMode, currentViewer, signInPath } from "@/lib/auth";
import { CLAIM_COOKIE, CLAIM_FINISH_PATH, readClaim } from "@/lib/claim";
import { computeMilestones, milestoneOptions } from "@/lib/status";
import { computeStats } from "@/lib/stats";
import { listSitesByOwner, readHits, siteAddress } from "@/lib/store";

export const metadata: Metadata = { title: "Your sites", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SitesPage({ searchParams }: { searchParams: Promise<{ claim?: string }> }) {
  const viewer = await currentViewer();
  if (!viewer) redirect(signInPath("/sites"));
  // Signed in with a "save to my account" still waiting (sign-up came back here instead): finish it.
  if (readClaim((await cookies()).get(CLAIM_COOKIE)?.value)) redirect(CLAIM_FINISH_PATH);
  const { claim } = await searchParams;
  const sites = await listSitesByOwner(viewer.id);
  const since = Date.now() - 28 * 24 * 60 * 60 * 1000;
  const rows = await Promise.all(
    sites.map(async (site) => {
      const hits = await readHits(site.siteKey, since);
      const stats = computeStats(hits);
      return { site, views7: stats.views7, siteUrl: siteAddress(site), milestones: computeMilestones(hits, site.lastAudit, milestoneOptions(site, `/d/${site.siteKey}`)) };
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

      {claim === "owned-by-other" ? (
        <div className="callout" role="alert" style={{ marginBottom: 20 }}>
          That site is already in another Gotmar account, so it can&rsquo;t be added to yours. If it&rsquo;s your site, sign in with the
          account that added it.
        </div>
      ) : claim === "not-found" ? (
        <div className="callout" role="alert" style={{ marginBottom: 20 }}>
          That private link doesn&rsquo;t match a site any more. Run <code>npx gotmar dashboard</code> in your app&rsquo;s folder for the
          current one.
        </div>
      ) : null}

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
          <div className="cmd" style={{ margin: "10px 0" }}>
            <span className="prompt">$</span>
            <code>npx gotmar init</code>
            <CopyButton text="npx gotmar init" />
          </div>
          <p>
            It opens your new dashboard in this browser. Click <strong>Add to my account</strong> there and the site shows up here.
          </p>
          <p className="muted" style={{ marginBottom: 0 }}>
            Already ran it? <code>npx gotmar dashboard</code> prints the link again.
          </p>
        </div>
      )}
    </main>
  );
}
