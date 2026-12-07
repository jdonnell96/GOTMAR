import { PageHead, ResultPill } from "@/components/dash-bits";
import { LaunchPlan } from "@/components/launch-plan";
import { StateIcon } from "@/components/status-strip";
import { loadDashboard, plural, viewsFromSource } from "@/lib/dashboard";
import { listings, type Listing } from "@/lib/grow";
import { siteAddress } from "@/lib/store";
import { launchVisits } from "@/lib/status";
import { toggleListing } from "../actions";

export const dynamic = "force-dynamic";

export default async function Launch({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { site, hits } = await loadDashboard(key);
  const all = listings(site);
  const done = new Set(site.listingsDone ?? []);
  const groups = new Map<Listing["group"], Listing[]>();
  for (const l of all) groups.set(l.group, [...(groups.get(l.group) ?? []), l]);

  return (
    <main>
      <PageHead title="Launch">
        Launch day, then the listings that keep sending people for months. Gotmar never posts or submits for you: you do the posting,
        we track what works.
      </PageHead>

      <LaunchPlan siteUrl={siteAddress(site)} settingsHref={`/d/${key}/settings`} rows={launchVisits(hits)} />

      <div className="card" style={{ marginTop: 16 }}>
        <div className="spread" style={{ alignItems: "flex-start" }}>
          <div>
            <h3 style={{ margin: 0 }}>After launch day: free listings</h3>
            <p className="muted" style={{ margin: "4px 0 0", fontSize: "0.9rem" }}>
              {done.size} of {all.length} done. Tick each one when you&rsquo;ve submitted; it turns green on its own once it sends visits.
            </p>
          </div>
        </div>
        {[...groups.entries()].map(([group, items]) => (
          <div key={group} style={{ marginTop: 18 }}>
            <div className="dash-nav-title" style={{ padding: 0, marginBottom: 6 }}>
              {group}
            </div>
            <ul className="listing-list">
              {items.map((l) => {
                const visits = l.sourceNames ? viewsFromSource(hits, l.sourceNames, { community: false }) : 0;
                const isDone = done.has(l.id);
                return (
                  <li key={l.id} className={isDone || visits ? "done" : undefined}>
                    <form action={toggleListing}>
                      <input type="hidden" name="key" value={key} />
                      <input type="hidden" name="id" value={l.id} />
                      <button className="tick" type="submit" aria-pressed={isDone} aria-label={isDone ? `Mark ${l.name} as not done` : `Mark ${l.name} as submitted`}>
                        <StateIcon state={isDone || visits ? "done" : "todo"} size={20} />
                      </button>
                    </form>
                    <div className="listing-body">
                      <div className="listing-title">
                        <a href={l.url} target="_blank" rel="noreferrer">
                          {l.name} ↗
                        </a>
                        {visits ? <ResultPill done>{plural(visits, "visit")}</ResultPill> : null}
                      </div>
                      <div className="muted listing-what">{l.what}</div>
                      {l.check ? <div className="listing-check">Check first: {l.check}</div> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {!site.profile?.competitors?.length ? (
          <p className="muted" style={{ fontSize: "0.85rem", marginTop: 12 }}>
            Add competitors in Settings to get &ldquo;alternative to&rdquo; listings for each of them.
          </p>
        ) : null}
      </div>
    </main>
  );
}
