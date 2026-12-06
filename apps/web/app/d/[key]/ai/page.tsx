import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { PageHead, ProfileNeeded, Ranked, ago } from "@/components/dash-bits";
import { isoWeek, lastWeeks, loadDashboard, profileGaps } from "@/lib/dashboard";
import { AI_ENGINES, aiPrompts } from "@/lib/grow";
import { computeStats } from "@/lib/stats";
import { logAiCheck } from "../actions";

export const dynamic = "force-dynamic";

/** Plain names for the catch-all groups. */
const OTHER_BOT_LABEL: Record<string, string> = {
  "Other bot": "Unidentified scripts and bots",
  Scanner: "Scanners probing for files",
  "No user agent": "Requests with no name",
};

export default async function AiVisibility({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { site, hits } = await loadDashboard(key);
  const base = `/d/${key}`;
  const stats = computeStats(hits);
  const prompts = aiPrompts(site);
  const week = isoWeek();
  const thisWeek = site.aiChecks?.[week] ?? {};
  const history = lastWeeks(4).map((w) => {
    const log = site.aiChecks?.[w] ?? {};
    const answers = Object.values(log);
    return { week: w, checked: answers.length, yes: answers.filter((a) => a === "yes").length };
  });
  const aiCounts = new Map<string, number>();
  for (const h of hits) if (h.kind === "view" && h.src?.type === "ai") aiCounts.set(h.src.name, (aiCounts.get(h.src.name) ?? 0) + 1);
  const aiSources = [...aiCounts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  const aiBots = stats.botsByName.filter((b) => b.type.startsWith("ai"));
  const otherBots = stats.botsByName.filter((b) => !b.type.startsWith("ai"));
  const gaps = profileGaps(site.profile).filter((g) => ["a category", "competitors", "buyer questions"].includes(g));

  return (
    <main>
      <PageHead title="AI visibility">
        Do ChatGPT, Perplexity, Claude and Gemini recommend you when buyers ask? Check your questions once a week; it takes about five
        minutes.
      </PageHead>

      <ProfileNeeded base={base} gaps={gaps} what="The questions below come from your category, competitors and buyer questions." />

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        {history.map((h, i) => (
          <div key={h.week} className="card">
            <div className="stat-label">{i === 0 ? "This week" : `${i} week${i === 1 ? "" : "s"} ago`}</div>
            <div className="stat">{h.checked ? `${h.yes}/${h.checked}` : "–"}</div>
            <div className="stat-sub">{h.checked ? "answers mentioned you" : "not checked"}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="spread" style={{ alignItems: "flex-start" }}>
          <div>
            <h3 style={{ margin: 0 }}>This week&rsquo;s questions</h3>
            <p className="muted" style={{ margin: "4px 0 0", fontSize: "0.9rem" }}>
              Open each one, read the answer, and mark whether it named you. Use a private window: your chat history changes the answers.
            </p>
          </div>
          <span className="tag">{week}</span>
        </div>
        {prompts.length ? (
          <ul className="prompt-list">
            {prompts.map((p) => {
              const answer = thisWeek[p.id];
              return (
                <li key={p.id} className={answer ? `answered ${answer}` : undefined}>
                  <div className="prompt-text">{p.text}</div>
                  <div className="link-row">
                    {AI_ENGINES.map((e) => {
                      const url = e.url(p.text);
                      return (
                        <a key={e.name} className="chip-link" href={url ?? e.home} target="_blank" rel="noreferrer" title={url ? `Ask ${e.name}` : `Open ${e.name}, then paste the question`}>
                          {e.name}
                          {url ? " ↗" : " (paste) ↗"}
                        </a>
                      );
                    })}
                    <CopyButton text={p.text} label="Copy" className="chip-link" />
                  </div>
                  <form action={logAiCheck} className="answer-row">
                    <input type="hidden" name="key" value={key} />
                    <input type="hidden" name="id" value={p.id} />
                    <span className="muted">Did it mention you?</span>
                    <button className={`btn btn-small ${answer === "yes" ? "btn-yes" : ""}`} name="answer" value="yes" type="submit" aria-pressed={answer === "yes"}>
                      Yes
                    </button>
                    <button className={`btn btn-small ${answer === "no" ? "btn-no" : ""}`} name="answer" value="no" type="submit" aria-pressed={answer === "no"}>
                      No
                    </button>
                    {answer ? (
                      <button className="btn btn-small btn-ghost" name="answer" value="clear" type="submit">
                        Undo
                      </button>
                    ) : null}
                  </form>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted" style={{ marginTop: 12 }}>
            Add a category, competitors or buyer questions in <Link href={`${base}/settings`}>Settings</Link> to get your questions.
          </p>
        )}
      </div>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Visits from AI assistants</h3>
          <p style={{ marginBottom: 8 }}>The real result: people who clicked through from an answer, last 28 days.</p>
          <Ranked rows={aiSources} empty="None yet. They usually follow once AI search crawlers read your pages." />
        </div>
        <div className="card">
          <h3>AI crawlers reading your site</h3>
          {aiBots.length ? (
            <table className="table">
              <tbody>
                {aiBots.map((b) => (
                  <tr key={b.name}>
                    <td>
                      {b.name} <span className="tag">{b.type}</span>
                    </td>
                    <td className="muted" style={{ whiteSpace: "nowrap" }}>
                      {ago(b.lastSeen)}
                    </td>
                    <td className="num">{b.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No AI crawlers yet. They find you through llms.txt, your sitemap and links from other sites.</p>
          )}
          {stats.aiCrawlFiles.length > 0 && (
            <p className="muted" style={{ marginTop: 10, fontSize: "0.85rem" }}>
              Fetched: {stats.aiCrawlFiles.map((f) => `${f.file} by ${f.bot.split(" (")[0]} (${f.count})`).join(", ")}
            </p>
          )}
          {otherBots.length ? (
            <p className="muted" style={{ marginTop: 10, fontSize: "0.85rem" }}>
              Other crawlers: {otherBots.map((b) => `${OTHER_BOT_LABEL[b.name] ?? b.name} ${b.count}`).join(", ")}
            </p>
          ) : null}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>How to get mentioned more</h3>
        <ul className="plain-list">
          <li>
            Answer each question above on your own site in plain words: assistants quote pages that answer directly. The{" "}
            <Link href={`${base}/content`}>Content</Link> page has prompts for comparison, alternatives and FAQ pages.
          </li>
          <li>When an answer cites other pages, open them: being listed on those pages is how you get into the next answer.</li>
          <li>
            Keep llms.txt and structured data live (<Link href={`${base}/health`}>Site health</Link> checks both).
          </li>
        </ul>
        <p className="muted" style={{ fontSize: "0.85rem", marginTop: 10 }}>
          Pro (coming soon) asks these questions for you every week through the assistants&rsquo; APIs and charts the trend.
        </p>
      </div>
    </main>
  );
}
