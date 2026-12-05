import Link from "next/link";
import { gotmarJsonLd } from "@gotmar/next";
import { CopyButton } from "@/components/copy-button";
import { StatusStrip } from "@/components/status-strip";
import type { Milestone } from "@/lib/status";

const MANUAL_VS_GOTMAR: Array<{ task: string; how: string; plan: "Free" | "Pro (soon)" }> = [
  { task: "Get indexed by Google and Bing", how: "Your agent adds the sitemap, robots.txt and verification tag; Gotmar submits new URLs to Bing and IndexNow engines and gives you the two links to click for Google.", plan: "Free" },
  { task: "Know if anyone visits", how: "One line in proxy.ts counts visits, sources and sign-ups on the server. No script, no cookies.", plan: "Free" },
  { task: "Show up in ChatGPT, Claude and Perplexity", how: "llms.txt, structured data, server-rendered content, and a log of which AI crawlers read your site.", plan: "Free" },
  { task: "SEO and AI-search audits", how: "Weekly audit of what crawlers actually see, with fixes written as instructions for your agent.", plan: "Free" },
  { task: "Research search terms and competitors", how: "Keyword volumes, difficulty, the questions people ask, and who ranks today.", plan: "Pro (soon)" },
  { task: "Write blog posts that rank", how: "A brief per post; your agent drafts it, you approve it. One a week, never mass-produced.", plan: "Pro (soon)" },
  { task: "Track rankings and AI answers", how: "Weekly check of whether AI assistants mention you for your buyers' questions.", plan: "Pro (soon)" },
];

// Sample data for the landing page; the real strip is computed from a site's own traffic and audit.
const EXAMPLE_STATUS: Milestone[] = [
  { id: "google", short: "On Google", state: "done", headline: "You’re on Google", detail: "212 visits from Google search in the last 28 days." },
  { id: "bing", short: "Bing crawling", state: "progress", headline: "Bing is reading your site", detail: "Bingbot fetched 46 pages. Bing’s index also feeds DuckDuckGo and Copilot." },
  { id: "ai", short: "AI referrals", state: "done", headline: "AI assistants send you visitors", detail: "38 visits from ChatGPT, Perplexity, Claude in the last 28 days." },
  { id: "tracking", short: "Tracking", state: "done", headline: "Tracking is live", detail: "1,904 visits counted in 28 days, with clicks and scroll depth. No cookies, no IDs." },
  {
    id: "health",
    short: "Needs fixes",
    state: "todo",
    headline: "1 problem to fix",
    detail: "/pricing is hidden from Google (noindex). Each fix is written for your agent.",
    action: { label: "Run a free audit", href: "/audit" },
  },
  { id: "launch", short: "Launched ×3", state: "done", headline: "Launched on 3 channels", detail: "96 visits from launches in 28 days, most from Product Hunt and Reddit." },
];

export default function Home() {
  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: gotmarJsonLd([
            { "@type": "Organization", name: "Gotmar", url: "https://getgotmar.com" },
            { "@type": "WebSite", name: "Gotmar", url: "https://getgotmar.com" },
            {
              "@type": "SoftwareApplication",
              name: "Gotmar",
              applicationCategory: "DeveloperApplication",
              operatingSystem: "Web",
              description: "Go-to-market setup for vibe-coded apps: indexing, analytics, SEO and AI search in one command.",
              offers: [
                { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
              ],
            },
          ]),
        }}
      />

      <section className="wrap hero" id="top">
        <span className="eyebrow">Clerk made auth one line. This is GTM.</span>
        <h1>
          You shipped it.
          <br />
          <span className="accent">Now get it found.</span>
        </h1>
        <p className="lede">
          Gotmar sets up everything that gets a new app discovered: Google and Bing indexing, visitor tracking, SEO,
          and visibility in ChatGPT and Perplexity. You run one command. Your coding agent does the rest.
        </p>
        <div className="cmd" style={{ marginTop: 28 }}>
          <span className="prompt">$</span>
          <code>npx gotmar init</code>
          <CopyButton text="npx gotmar init" label="Copy" />
        </div>
        <p className="muted" style={{ marginTop: 12, fontSize: "0.95rem" }}>
          Then tell your agent: <em>&ldquo;Set up Gotmar by following GOTMAR.md.&rdquo;</em> Works with Cursor, Claude Code,
          Copilot and Lovable.
        </p>

        <form className="audit-form" action="/audit" method="get">
          <input name="url" type="text" placeholder="yourapp.com" aria-label="Your site's URL" required />
          <button className="btn btn-primary" type="submit" data-gotmar="hero-audit">
            See what ChatGPT sees
          </button>
        </form>
        <p className="muted" style={{ fontSize: "0.85rem", marginTop: 8 }}>
          Free audit, no sign-up.
        </p>
      </section>

      <section className="wrap section" id="how">
        <div className="section-head">
          <h2>How it works</h2>
          <p>No dashboards to configure and no accounts to connect. Gotmar gives your agent precise instructions, and you the three links only you can click.</p>
        </div>
        <div className="grid grid-3">
          <div className="card">
            <span className="step-num">1</span>
            <h3>Run one command</h3>
            <p>
              <code>npx gotmar init</code> writes <code>GOTMAR.md</code>, a step-by-step setup guide for your coding agent,
              and points AGENTS.md, CLAUDE.md and Cursor rules at it.
            </p>
          </div>
          <div className="card">
            <span className="step-num">2</span>
            <h3>Your agent does the setup</h3>
            <p>
              Tracking in one line, meta tags, sitemap, robots.txt, llms.txt, structured data, a blog, and rules so every
              future page it writes is search-ready.
            </p>
          </div>
          <div className="card">
            <span className="step-num">3</span>
            <h3>You click three links</h3>
            <p>
              Verify in Google Search Console, import into Bing, bookmark your dashboard. Then a plain-English note every
              Monday tells you who found you and the one thing to fix next.
            </p>
          </div>
        </div>
      </section>

      <section className="wrap section" id="dashboard">
        <div className="section-head">
          <h2>See the work turn green</h2>
          <p>
            Sign in and your dashboard shows what&rsquo;s live, what&rsquo;s on its way, and the one thing left to do,
            plus a launch plan that shows which channels actually sent you visitors. It
            only says you&rsquo;re on Google once people actually arrive from Google search.
          </p>
        </div>
        <div className="example-frame">
          <span className="example-label">Example dashboard</span>
          <StatusStrip milestones={EXAMPLE_STATUS} example />
        </div>
      </section>

      <section className="wrap section">
        <div className="section-head">
          <h2>Everything you&rsquo;d do by hand</h2>
          <p>The GTM checklist every new app needs, done for you. Anything that costs us nothing to run is free.</p>
        </div>
        <div className="card" style={{ padding: 8 }}>
          <table className="table">
            <thead>
              <tr>
                <th>The job</th>
                <th>How Gotmar does it</th>
                <th>Plan</th>
              </tr>
            </thead>
            <tbody>
              {MANUAL_VS_GOTMAR.map((row) => (
                <tr key={row.task}>
                  <td style={{ fontWeight: 600, width: "28%" }}>{row.task}</td>
                  <td className="muted">{row.how}</td>
                  <td>
                    <span className={`tag ${row.plan === "Free" ? "tag-free" : "tag-pro"}`}>{row.plan}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="wrap section" id="pricing">
        <div className="section-head">
          <h2>Pricing</h2>
          <p>Free covers everything that gets you indexed and measured. Research and content come with Pro, opening to the waitlist first.</p>
        </div>
        <div className="grid grid-3">
          <div className="card plan">
            <h3>Free</h3>
            <div className="price">$0</div>
            <ul>
              <li>Agent setup guide + ongoing rules</li>
              <li>Server-side visitor tracking (10k visits/mo)</li>
              <li>AI crawler and AI referral tracking</li>
              <li>Sitemap, robots.txt, llms.txt, IndexNow</li>
              <li>Weekly SEO + AI-search audit</li>
              <li>Monday note by email</li>
            </ul>
            <a className="btn btn-primary" href="#top" data-gotmar="pricing-free">
              Start free: npx gotmar init
            </a>
          </div>
          <div className="card plan featured">
            <h3>
              Pro<span className="soon">Coming soon</span>
            </h3>
            <div className="price">
              $19<small>/mo planned</small>
            </div>
            <ul>
              <li>Everything in Free, unlimited visits</li>
              <li>Keyword and competitor research</li>
              <li>Blog briefs for your agent (1 post/week)</li>
              <li>Weekly &ldquo;do AI assistants recommend you?&rdquo; check</li>
              <li>Visitor journeys and funnels, with consent</li>
            </ul>
            <Link className="btn" href="/pro?from=pricing" data-gotmar="pricing-pro">
              Join the waitlist
            </Link>
          </div>
          <div className="card plan">
            <h3>
              Studio<span className="soon">Coming soon</span>
            </h3>
            <div className="price">
              $49<small>/mo planned</small>
            </div>
            <ul>
              <li>Pro for up to 10 projects</li>
              <li>One Monday note across all of them</li>
              <li>For people who ship a lot of apps</li>
            </ul>
            <Link className="btn" href="/pro?from=pricing" data-gotmar="pricing-studio">
              Join the waitlist
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
