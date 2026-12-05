import { trackedLink, type LaunchChannel } from "@gotmar/audit";
import { CopyButton } from "./copy-button";
import { StateIcon } from "./status-strip";

/**
 * The dashboard's Launch section: the same channels `gotmar launch` writes to launch/LAUNCH.md, each
 * with its tracked link, and a green check once that channel has actually sent visitors.
 */
export function LaunchPlan({
  siteUrl,
  settingsHref,
  rows,
}: {
  siteUrl: string | null;
  settingsHref: string;
  rows: Array<{ channel: LaunchChannel; visits: number }>;
}) {
  const base = siteUrl ? `${siteUrl.replace(/\/$/, "")}/` : null;
  const launched = rows.filter((r) => r.visits > 0);
  const total = launched.reduce((s, r) => s + r.visits, 0);
  const ordered = [...launched.sort((a, b) => b.visits - a.visits), ...rows.filter((r) => r.visits === 0)];

  return (
    <div className="card" id="launch">
      <div className="spread" style={{ alignItems: "flex-start", gap: 16 }}>
        <div>
          <h3 style={{ margin: 0 }}>Launch plan</h3>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: "0.9rem" }}>
            {launched.length
              ? `Launched on ${launched.length} of ${rows.length} channels · ${total.toLocaleString("en-US")} visits from launches in 28 days`
              : `${rows.length} places to launch. Post with each channel’s link and it turns green when visitors arrive.`}
          </p>
        </div>
        <div className="launch-cmd">
          <span className="muted" style={{ fontSize: "0.85rem" }}>Your agent writes the posts:</span>
          <code>npx gotmar launch</code>
          <CopyButton text="npx gotmar launch" />
        </div>
      </div>
      {!base ? (
        <p className="callout" style={{ marginTop: 12 }}>
          Add your site&rsquo;s address in <a href={settingsHref}>Settings</a> and your tracked links appear here.
        </p>
      ) : null}
      <div className="table-scroll">
        <table className="table launch-table">
          <thead>
            <tr>
              <th>Channel</th>
              <th>Result, 28 days</th>
              <th>Link to post</th>
              <th aria-label="Open the channel" />
            </tr>
          </thead>
          <tbody>
            {ordered.map(({ channel, visits }) => {
              const link = base ? trackedLink(base, channel.source) : null;
              return (
                <tr key={channel.id} className={visits ? "launched" : undefined}>
                  <td>
                    <div style={{ fontWeight: 600 }}>
                      {channel.name}
                      {channel.aiOnly ? <span className="tag" style={{ marginLeft: 6 }}>AI products</span> : null}
                      {channel.devOnly ? <span className="tag" style={{ marginLeft: 6 }}>Dev tools</span> : null}
                    </div>
                    <div className="muted" style={{ fontSize: "0.82rem" }}>{channel.when}</div>
                  </td>
                  <td>
                    <span className={`launch-result ${visits ? "done" : "todo"}`}>
                      <StateIcon state={visits ? "done" : "todo"} size={16} />
                      {visits ? `${visits.toLocaleString("en-US")} visit${visits === 1 ? "" : "s"}` : "Not yet"}
                    </span>
                  </td>
                  <td>
                    {link ? (
                      <div className="launch-link">
                        <code title={link}>{link.replace(/^https?:\/\//, "")}</code>
                        <CopyButton text={link} />
                      </div>
                    ) : (
                      <span className="muted">–</span>
                    )}
                    {!channel.source ? <div className="muted" style={{ fontSize: "0.78rem" }}>Plain link: the referrer is enough here.</div> : null}
                  </td>
                  <td>
                    {channel.url ? (
                      <a className="status-action" href={channel.url} target="_blank" rel="noreferrer">
                        Open ↗
                      </a>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: "0.82rem", margin: "10px 0 0" }}>
        Read each site&rsquo;s rules before posting; Gotmar never posts for you. Visits count per channel, but sign-ups
        aren&rsquo;t credited to a channel because Gotmar stores no visitor ID.
      </p>
    </div>
  );
}
