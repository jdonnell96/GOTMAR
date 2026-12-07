/**
 * Illustrations for the marketing pages. Everything here is sample data, labelled "Example" where
 * it's shown: the real versions are computed from a site's own traffic and audit.
 */
import { LAUNCH_CHANNELS } from "@gotmar/audit";
import { StateIcon } from "@/components/status-strip";

const HERO_STEPS: Array<{ text: string; when?: string; state: "done" | "progress" | "todo"; hint?: string }> = [
  { text: "Site created", when: "10:02", state: "done" },
  { text: "First visit received", when: "10:14", state: "done" },
  { text: "Site checked: grade A", when: "10:15", state: "done" },
  { text: "12 pages sent to Bing", when: "10:15", state: "done" },
  { text: "Verify with Google", state: "progress", hint: "The one step only you can do. About 2 minutes." },
  { text: "Launch", state: "todo" },
];

/** Hero: the terminal you start in, and the checklist it opens. Rows tick in one after another. */
export function HeroDemo() {
  return (
    <div className="demo" role="img" aria-label="Example: npx gotmar init runs in a terminal, then a setup checklist turns green step by step">
      <div className="demo-term" aria-hidden="true">
        <div className="demo-bar">
          <i />
          <i />
          <i />
          <span>~/my-app</span>
        </div>
        <pre>
          <span className="t-dim">$</span> npx gotmar init{"\n"}
          <span className="t-dim">  Stack:      </span>Next.js 16 App Router{"\n"}
          <span className="t-dim">  Site key:   </span>gm_4f1c… <span className="t-dim">(new)</span>
          {"\n"}
          <span className="t-dim">  GOTMAR.md:  </span>
          <span className="t-ok">written</span>
          {"\n"}
          <span className="t-dim">  Agents:     </span>AGENTS.md, CLAUDE.md, Cursor{"\n"}
          <span className="t-accent">  Opening your dashboard…</span>
        </pre>
      </div>
      <div className="demo-card" aria-hidden="true">
        <div className="demo-card-head">
          <strong>Get set up</strong>
          <span className="demo-tag">Example</span>
        </div>
        <ol>
          {HERO_STEPS.map((s, i) => (
            <li key={s.text} className={s.state} style={{ animationDelay: `${0.5 + i * 0.45}s` }}>
              <StateIcon state={s.state} size={18} />
              <span className="demo-step">
                <span>
                  <strong>{s.text}</strong>
                  {s.when ? <em>{s.when}</em> : null}
                </span>
                {s.hint ? <small>{s.hint}</small> : null}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

const DAILY = [18, 22, 19, 27, 31, 26, 24, 35, 41, 38, 44, 52, 47, 43, 58, 66, 61, 72, 69, 64, 81, 88, 79, 93, 104, 97, 91, 112];
const SOURCES: Array<{ name: string; count: number; kind: "search" | "ai" | "launch" }> = [
  { name: "Google", count: 212, kind: "search" },
  { name: "Product Hunt", count: 58, kind: "launch" },
  { name: "Reddit", count: 38, kind: "launch" },
  { name: "ChatGPT", count: 24, kind: "ai" },
  { name: "Perplexity", count: 9, kind: "ai" },
];
const CRAWLERS: Array<{ name: string; what: string; count: number }> = [
  { name: "OAI-SearchBot", what: "ChatGPT search", count: 41 },
  { name: "ClaudeBot", what: "Anthropic", count: 33 },
  { name: "PerplexityBot", what: "Perplexity search", count: 17 },
  { name: "GPTBot", what: "OpenAI training", count: 12 },
];
const LAUNCHES: Array<{ name: string; visits: number | null }> = [
  { name: "Product Hunt", visits: 58 },
  { name: "Reddit", visits: 38 },
  { name: "Show HN", visits: null },
  { name: "BetaList", visits: null },
];

/** "See what's working": a bento of the dashboard's main cards, with sample numbers. */
export function ExampleDashboard() {
  const max = Math.max(...DAILY);
  const top = SOURCES[0].count;
  return (
    <div className="bento">
      <div className="bento-card span-4">
        <div className="bento-head">
          <h3>Visits per day</h3>
          <span className="muted">1,904 in 28 days</span>
        </div>
        <div className="bars bento-bars" role="img" aria-label="Example chart: daily visits rising from about 20 to about 110 over 28 days">
          {DAILY.map((v, i) => (
            <div key={i} className="bar" style={{ height: `${(v / max) * 100}%` }} title={`Day ${i + 1}: ${v} visits`} />
          ))}
        </div>
        <p className="bento-foot">People only. Crawlers and scanners are counted separately, so the count means what you think it means.</p>
      </div>

      <div className="bento-card span-2">
        <div className="bento-head">
          <h3>Where they came from</h3>
        </div>
        <ul className="bento-rank">
          {SOURCES.map((s) => (
            <li key={s.name}>
              <span className="rank-name">
                {s.name}
                {s.kind === "ai" ? <span className="tag tag-pro">AI</span> : null}
              </span>
              <span className="rank-bar" aria-hidden="true">
                <span style={{ width: `${(s.count / top) * 100}%` }} />
              </span>
              <span className="rank-num">{s.count}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="bento-card span-2">
        <div className="bento-head">
          <h3>AI crawlers reading you</h3>
        </div>
        <ul className="bento-list">
          {CRAWLERS.map((c) => (
            <li key={c.name}>
              <span>
                <strong>{c.name}</strong>
                <small>{c.what}</small>
              </span>
              <span className="rank-num">{c.count}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="bento-card span-2">
        <div className="bento-head">
          <h3>Launch plan</h3>
          <span className="muted">2 of {LAUNCH_CHANNELS.length} live</span>
        </div>
        <ul className="bento-list">
          {LAUNCHES.map((l) => (
            <li key={l.name}>
              <span className="launch-row">
                <StateIcon state={l.visits ? "done" : "todo"} size={16} />
                <strong>{l.name}</strong>
              </span>
              <span className={l.visits ? "rank-num good" : "muted"}>{l.visits ? `${l.visits} visits` : "not posted"}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="bento-card span-2 bento-mail">
        <div className="mail-meta">
          <span className="mail-from">Gotmar</span>
          <span className="muted">Mon 9:00</span>
        </div>
        <div className="mail-subject">Tidy Invoice: 486 visits last week, 11 from AI</div>
        <p>486 visits last week, up 23% on the week before. Most came from Google (212), Product Hunt (58) and Reddit (38).</p>
        <div className="todo-box">
          <strong>One thing to do this week</strong>
          <br />
          /pricing is hidden from Google (noindex). Paste the fix into your agent.
        </div>
      </div>
    </div>
  );
}
