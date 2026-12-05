import { CopyButton } from "@/components/copy-button";
import { PageHead, ProfileNeeded, ResultPill } from "@/components/dash-bits";
import { StateIcon } from "@/components/status-strip";
import { DAY, loadDashboard, plural, profileGaps, viewsFromSource, viewsUnder } from "@/lib/dashboard";
import { pageIdeas, SHARE_LOOPS } from "@/lib/grow";
import { computeStats } from "@/lib/stats";
import { siteAddress } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Content({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { site, hits } = await loadDashboard(key);
  const base = `/d/${key}`;
  const stats = computeStats(hits);
  const ideas = pageIdeas(site).map((i) => ({ ...i, visits: viewsUnder(hits, i.path) }));
  const gaps = profileGaps(site.profile).filter((g) => ["competitors", "who it's for", "buyer questions"].includes(g));

  // Weekly "build in public" update, drafted from real numbers. Placeholders in [brackets] are for the owner.
  const name = site.name;
  const weekNo = Math.max(1, Math.floor((Date.now() - Date.parse(site.createdAt)) / (7 * DAY)) + 1);
  const change = stats.viewsPrev7 ? Math.round(((stats.views7 - stats.viewsPrev7) / stats.viewsPrev7) * 100) : null;
  const topSource = stats.topSources[0]?.name;
  const signups7 = stats.events7.find((e) => e.name === "signup")?.count ?? 0;
  const link = siteAddress(site) ?? "[your link]";
  const numbers = [
    `${plural(stats.views7, "visit")}${change !== null ? ` (${change >= 0 ? "+" : ""}${change}% on last week)` : ""}`,
    signups7 ? plural(signups7, "sign-up") : null,
    topSource ? `most from ${topSource}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  const drafts = [
    {
      id: "x",
      name: "X / Bluesky / Threads",
      text: `Week ${weekNo} building ${name} in public:\n\n• Shipped: [the one thing you shipped]\n• Numbers: ${numbers}\n• Learned: [one surprise]\n\nNext week: [one goal]\n\n${link}`,
    },
    {
      id: "linkedin",
      name: "LinkedIn",
      text: `${weekNo === 1 ? `This week I launched ${name}` : `Week ${weekNo} of building ${name}`}${site.profile?.oneLiner ? `: ${site.profile.oneLiner.replace(/\.$/, "")}` : ""}.\n\n[What you shipped, and the customer problem behind it, in 2–3 sentences.]\n\nWhere it stands: ${numbers}.\n\nThe lesson: [one thing you'd tell another founder].\n\nIf you're one of the ${site.profile?.audience ?? "[who it's for]"} I built this for, I'd love your feedback: ${link}`,
    },
    {
      id: "ih",
      name: "Indie Hackers / community update",
      text: `Title: ${name}, week ${weekNo}: [headline result or lesson]\n\nWhat I shipped: [list]\nNumbers (last 7 days): ${numbers}\nWhat worked: [channel or tactic, with the number]\nWhat didn't: [honest miss]\nNext: [one goal]\n\nQuestion for you: [ask for specific advice]`,
    },
  ];

  return (
    <main>
      <PageHead title="Content">
        Pages that bring in searchers and AI answers, a weekly update to post, and small loops that make every user an advert. Your
        agent writes each page from the prompt; it turns green when the page gets visits.
      </PageHead>

      <ProfileNeeded base={base} gaps={gaps} what="Page ideas come from your competitors, audience and buyer questions." />

      <div className="card">
        <h3 style={{ margin: 0 }}>Pages worth having</h3>
        <p className="muted" style={{ margin: "4px 0 0", fontSize: "0.9rem" }}>
          {ideas.filter((i) => i.visits).length} of {ideas.length} live with visits in the last 28 days.
        </p>
        <ul className="idea-list">
          {ideas.map((i) => (
            <li key={i.id} className={i.visits ? "done" : undefined}>
              <StateIcon state={i.visits ? "done" : "todo"} size={20} />
              <div className="listing-body">
                <div className="listing-title">
                  <span>{i.title}</span>
                  <code className="muted">{i.path}</code>
                  {i.visits ? <ResultPill done>{plural(i.visits, "visit")}</ResultPill> : null}
                </div>
                <div className="muted listing-what">{i.why}</div>
                <details className="prompt-details">
                  <summary>Prompt for your agent</summary>
                  <pre className="prompt-box">{i.prompt}</pre>
                  <CopyButton text={i.prompt} label="Copy prompt" />
                </details>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ margin: 0 }}>This week&rsquo;s update, drafted</h3>
        <p className="muted" style={{ margin: "4px 0 12px", fontSize: "0.9rem" }}>
          Built from your real numbers. Fill in the [brackets], cut what you don&rsquo;t want public, and post it yourself.
        </p>
        <div className="grid grid-3">
          {drafts.map((d) => (
            <div key={d.id} className="draft">
              <div className="spread" style={{ marginBottom: 6 }}>
                <strong style={{ fontSize: "0.9rem" }}>{d.name}</strong>
                <CopyButton text={d.text} />
              </div>
              <pre className="prompt-box draft-text">{d.text}</pre>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ margin: 0 }}>Share loops</h3>
        <p className="muted" style={{ margin: "4px 0 0", fontSize: "0.9rem" }}>
          Small things in your app that bring the next user. Each one is tagged, so it turns green when it sends visits.
        </p>
        <ul className="idea-list">
          {SHARE_LOOPS.map((l) => {
            const visits = l.source ? viewsFromSource(hits, [l.source]) : 0;
            const done = l.source ? visits > 0 : !!site.lastAudit?.facts?.ogImage;
            return (
              <li key={l.id} className={done ? "done" : undefined}>
                <StateIcon state={done ? "done" : "todo"} size={20} />
                <div className="listing-body">
                  <div className="listing-title">
                    <span>{l.title}</span>
                    {l.source && visits ? <ResultPill done>{plural(visits, "visit")}</ResultPill> : null}
                    {!l.source && done ? <ResultPill done>Found on your homepage</ResultPill> : null}
                  </div>
                  <div className="muted listing-what">{l.what}</div>
                  <details className="prompt-details">
                    <summary>Prompt for your agent</summary>
                    <pre className="prompt-box">{l.prompt}</pre>
                    <CopyButton text={l.prompt} label="Copy prompt" />
                  </details>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <p className="muted" style={{ fontSize: "0.85rem", marginTop: 16 }}>
        Keyword research and full blog drafts are coming with Pro. Until then, the best posts answer the questions your customers already
        ask you.
      </p>
    </main>
  );
}
