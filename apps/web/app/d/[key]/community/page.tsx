import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { PageHead, ProfileNeeded, ResultPill, ago } from "@/components/dash-bits";
import { loadDashboard, plural, profileGaps, viewsFromSource } from "@/lib/dashboard";
import { COMMUNITY_SOURCES, communityLink, communitySearchLinks, communityTerms, hnMentions } from "@/lib/grow";
import { siteAddress } from "@/lib/store";

export const dynamic = "force-dynamic";

const WHY_LABEL = { name: "Mentions of you", problem: "Your problem, in their words", competitor: "Leaving a competitor" } as const;

export default async function Community({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { site, hits } = await loadDashboard(key);
  const base = `/d/${key}`;
  const terms = communityTerms(site);
  const gaps = profileGaps(site.profile).filter((g) => g === "keywords" || g === "competitors");
  const hn = await hnMentions(terms.map((t) => t.term));
  const address = siteAddress(site);
  const siteUrl = address ? `${address}/` : null;

  return (
    <main>
      <PageHead title="Community">
        Find conversations where people need what you built, and answer them yourself. Being genuinely helpful beats any launch post;
        Gotmar finds the threads, you write the replies.
      </PageHead>

      <ProfileNeeded base={base} gaps={gaps} what="Community search works from your keywords and competitors." />

      <div className="card">
        <div className="spread" style={{ alignItems: "flex-start" }}>
          <div>
            <h3 style={{ margin: 0 }}>On Hacker News this month</h3>
            <p className="muted" style={{ margin: "4px 0 0", fontSize: "0.9rem" }}>
              Stories and comments matching your terms in the last 30 days, newest first. Refreshed hourly from HN&rsquo;s free public search.
            </p>
          </div>
        </div>
        {hn === null ? (
          <p className="callout" style={{ marginTop: 12 }}>
            Hacker News search didn&rsquo;t answer just now. Use the search links below, or reload in a minute.
          </p>
        ) : !terms.length ? (
          <p className="muted" style={{ marginTop: 12 }}>Add keywords in Settings to see matching threads.</p>
        ) : hn.length ? (
          <ul className="mention-list">
            {hn.map((m) => (
              <li key={m.id}>
                <a href={m.url} target="_blank" rel="noreferrer" className="mention-title">
                  {m.kind === "comment" ? "Comment on: " : ""}
                  {m.title || "(untitled)"} ↗
                </a>
                {m.text ? <div className="mention-text">{m.text}</div> : null}
                <div className="muted mention-meta">
                  {m.author} · {m.createdAt ? ago(Date.parse(m.createdAt)) : ""}
                  {m.kind === "story" && m.points !== null ? ` · ${plural(m.points, "point")}` : ""}
                  {m.kind === "story" && m.comments !== null ? ` · ${plural(m.comments, "comment")}` : ""} · matched &ldquo;{m.term}&rdquo;
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" style={{ marginTop: 12 }}>Nothing on Hacker News matching your terms in the last 30 days.</p>
        )}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ margin: 0 }}>Search every community</h3>
        <p className="muted" style={{ margin: "4px 0 12px", fontSize: "0.9rem" }}>
          Each link opens that site&rsquo;s own search, newest first. Ten minutes a day here finds most of your early users.
        </p>
        {terms.length ? (
          <div className="table-scroll">
            <table className="table term-table">
              <tbody>
                {terms.map((t) => (
                  <tr key={t.term}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{t.term}</div>
                      <div className="muted" style={{ fontSize: "0.8rem" }}>
                        {WHY_LABEL[t.why]}
                      </div>
                    </td>
                    <td>
                      <div className="link-row">
                        {communitySearchLinks(t.term).map((l) => (
                          <a key={l.name} className="chip-link" href={l.url} target="_blank" rel="noreferrer">
                            {l.name} ↗
                          </a>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Add your product name and keywords in Settings.</p>
        )}
      </div>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>How to reply without getting banned</h3>
          <ul className="plain-list">
            <li>Answer the question fully first. If the answer works without your product, give it that way.</li>
            <li>Mention your app only when it fits, and say you made it (&ldquo;I built X for this&rdquo;).</li>
            <li>Read each community&rsquo;s rules: many subreddits ban self-promotion or allow it only on set days.</li>
            <li>Never post the same reply twice, and don&rsquo;t use extra accounts to upvote.</li>
            <li>One good reply a day beats ten short ones.</li>
          </ul>
        </div>
        <div className="card">
          <h3>Links to use in replies</h3>
          <p style={{ marginBottom: 10 }}>Tagged so visits from your replies show up here and under Traffic.</p>
          {siteUrl ? (
            <ul className="plain-list compact">
              {COMMUNITY_SOURCES.map((c) => {
                const visits = viewsFromSource(hits, [c.name], { community: true });
                const link = communityLink(siteUrl, c.source);
                return (
                  <li key={c.name} className="spread" style={{ gap: 8 }}>
                    <span>
                      {c.name} {visits ? <ResultPill done>{plural(visits, "visit")}</ResultPill> : null}
                    </span>
                    <CopyButton text={link} label="Copy link" />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">
              Add your site&rsquo;s address in <Link href={`/d/${key}/settings`}>Settings</Link> and your links appear here.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
