import type { Metadata } from "next";
import { DashNav } from "@/components/dash-nav";
import Link from "next/link";
import { loadDashboard } from "@/lib/dashboard";
import { siteAddress } from "@/lib/store";

// Private pages: never index, never leak the key via referrers.
export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function DashboardLayout({ children, params }: { children: React.ReactNode; params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { site } = await loadDashboard(key);
  // Only the owner-supplied address: hit hosts can be sent by anyone with the public site key.
  const address = siteAddress(site);

  return (
    <div className="dash">
      <aside className="dash-side">
        <div className="dash-site">
          <strong>{site.name}</strong>
          {address ? (
            <span className="muted">{new URL(address).host}</span>
          ) : (
            <Link className="muted" href={`/d/${key}/settings`}>
              Add your site address
            </Link>
          )}
          <span className="tag tag-free">{site.plan === "pro" ? "Pro" : "Free"}</span>
        </div>
        <DashNav base={`/d/${key}`} />
      </aside>
      <div className="dash-main">{children}</div>
    </div>
  );
}
