import type { Metadata } from "next";
import { DashNav } from "@/components/dash-nav";
import { loadDashboard } from "@/lib/dashboard";

// Private pages: never index, never leak the key via referrers.
export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function DashboardLayout({ children, params }: { children: React.ReactNode; params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { site, hits } = await loadDashboard(key);
  let host: string | null = null;
  for (let i = hits.length - 1; i >= 0 && !host; i--) {
    const h = hits[i];
    if (h.kind === "view") host = h.host;
  }
  if (!host && site.lastAudit?.finalUrl) host = new URL(site.lastAudit.finalUrl).host;

  return (
    <div className="dash">
      <aside className="dash-side">
        <div className="dash-site">
          <strong>{site.name}</strong>
          <span className="muted">{host ?? "Waiting for the first visit"}</span>
          <span className="tag tag-free">{site.plan === "pro" ? "Pro" : "Free"}</span>
        </div>
        <DashNav base={`/d/${key}`} />
      </aside>
      <div className="dash-main">{children}</div>
    </div>
  );
}
