import { LAUNCH_CHANNELS } from "@gotmar/audit";
import Link from "next/link";
import { gotmarJsonLd } from "@gotmar/next";
import { CopyButton } from "@/components/copy-button";
import { ExampleDashboard, HeroDemo } from "@/components/landing";
import { AGENT_SETUP_PROMPT } from "@/lib/setup";

const AGENTS = ["Cursor", "Claude Code", "GitHub Copilot", "Lovable", "anything that reads AGENTS.md"];

const PROBLEMS: Array<{ title: string; body: string; fix: string }> = [
  {
    title: "Google doesn’t know you exist",
    body: "A new domain with no sitemap, no verification and no links can sit unindexed for weeks.",
    fix: "Your agent adds the sitemap, robots.txt and tags. Gotmar sends your pages to Bing itself and walks you through Google in two minutes.",
  },
  {
    title: "ChatGPT may see a blank page",
    body: "Most AI crawlers don’t run JavaScript. If your content renders in the browser, they read nothing.",
    fix: "Gotmar reads your site the way they do, flags what’s invisible, and adds llms.txt and structured data.",
  },
  {
    title: "You can’t tell if anyone came",
    body: "No analytics means no idea whether the launch post worked or which channel to try again.",
    fix: "One line counts visits, sources, AI crawlers and sign-ups on your server, from the first deploy.",
  },
];

const AGENT_ADDS = ["Tracking in proxy.ts", "Titles and descriptions", "sitemap.xml", "robots.txt", "llms.txt", "Structured data", "Social preview image", "A blog you can grow"];

const FEATURES: Array<{ task: string; how: string; plan: "Free" | "Pro (soon)" }> = [
  { task: "Get indexed by Google and Bing", how: "Your agent adds the sitemap, robots.txt and verification tag. Gotmar sends your pages to Bing and other IndexNow engines, and gives you the one Google step only you can do.", plan: "Free" },
  { task: "Know who visits and from where", how: "One line in proxy.ts counts visits, sources and sign-ups on your server. No cookies and no visitor IDs. Add one small component if you also want clicks and scroll depth.", plan: "Free" },
  { task: "Show up in ChatGPT, Claude and Perplexity", how: "llms.txt, structured data and server-rendered content, plus a log of which AI crawlers read your site and how many people they send.", plan: "Free" },
  { task: "A weekly check of your live site", how: "Every week Gotmar re-reads your site as a crawler would. Each problem comes with the fix written as a prompt for your agent.", plan: "Free" },
  { task: "A launch plan with tracked links", how: `${LAUNCH_CHANNELS.length} places to launch and a tracked link for each, so you can see which one actually sent people. You post; Gotmar counts.`, plan: "Free" },
  { task: "The Monday note", how: "One short email a week: who found you, what changed, and the one thing to fix next.", plan: "Free" },
  { task: "Research search terms and competitors", how: "Keyword volumes, difficulty, the questions people ask, and who ranks today.", plan: "Pro (soon)" },
  { task: "Blog briefs that rank", how: "A brief per post. Your agent drafts it, you approve it. One a week, never mass-produced.", plan: "Pro (soon)" },
  { task: "Automatic AI answer tracking", how: "A weekly check of whether AI assistants name you when buyers ask their questions.", plan: "Pro (soon)" },
];

const WONT: Array<{ title: string; body: string }> = [
  { title: "It never posts for you", body: "Launch posts, replies and listings are written for you to review. You’re the one who presses publish." },
  { title: "No cookies, no visitor IDs", body: "Gotmar counts visits, not people. It stores no IP address and nothing on your visitor’s device." },
  { title: "No access to your accounts", body: "It doesn’t connect to your Google, Bing or social accounts. The steps that need them stay in your hands." },
  { title: "No page spam", body: "No thousand generated pages. One post a week at most, from real questions, and only with your approval." },
];

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "What does my coding agent actually change?",
    a: "It follows GOTMAR.md, a checklist that gotmar init writes into your repo: one tracking line in proxy.ts or middleware.ts, page titles and descriptions, sitemap.xml, robots.txt, llms.txt, structured data and a social preview image. It’s a normal diff. Review it like any other change.",
  },
  {
    q: "Which frameworks does it support?",
    a: "Next.js 14, 15 and 16 with the App Router today. The free audit works on any public site, whatever it’s built with.",
  },
  {
    q: "Do I need an account?",
    a: "No. gotmar init gives you a private dashboard link straight away. A free account keeps your sites in one place, lets you turn the private link off, and sends you the Monday note.",
  },
  {
    q: "How long until Google shows my site?",
    a: "Usually days to a few weeks for a new domain, and nobody can promise a date. Gotmar shows each stage honestly: verified, crawled, then “You’re on Google” only once people actually arrive from Google search.",
  },
  {
    q: "What do you collect about my visitors?",
    a: "Counts, not people: the page, the referring site, campaign tags, country and device type, plus, if you add the optional script, which named buttons were clicked and how far pages were scrolled, in aggregate. No cookie, no browser storage, no visitor ID and no IP address. Whether you need a consent banner depends on the laws that apply to you, so check with your own adviser.",
  },
  {
    q: "Is it really free?",
    a: "Everything that costs us nothing per use is free, up to 10,000 visits a month. Research and writing cost us per use, so they’ll be on Pro, which opens to the waitlist first.",
  },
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
              offers: [{ "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" }],
            },
            {
              "@type": "FAQPage",
              mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            },
          ]),
        }}
      />

      <section className="hero-wrap" id="top">
        <div className="wrap hero-grid">
          <div>
            <span className="eyebrow">Go-to-market, set up by your coding agent</span>
            <h1>
              You shipped it.
              <br />
              <span className="accent">Now get it found.</span>
            </h1>
            <p className="lede">
              One command gets your app indexed by Google and Bing, readable by ChatGPT and Perplexity, and measured from the first
              visitor. Your agent does the setup. You watch each step turn green.
            </p>

            <ol className="hero-steps">
              <li>
                <span className="hero-step-label">1. Run this in your app</span>
                <div className="cmd">
                  <span className="prompt">$</span>
                  <code>npx gotmar init</code>
                  <CopyButton text="npx gotmar init" label="Copy" />
                </div>
              </li>
              <li>
                <span className="hero-step-label">2. Paste this into your agent</span>
                <div className="cmd cmd-soft">
                  <code>{AGENT_SETUP_PROMPT}</code>
                  <CopyButton text={AGENT_SETUP_PROMPT} label="Copy" />
                </div>
              </li>
            </ol>
            <p className="hero-note">Free. No account and no card to start. Next.js 14, 15 and 16.</p>
          </div>
          <HeroDemo />
        </div>
        <div className="wrap agents-row" aria-label="Works with">
          <span className="muted">Works with</span>
          {AGENTS.map((a) => (
            <span key={a} className="agent-chip">
              {a}
            </span>
          ))}
        </div>
      </section>

      <section className="wrap section audit-band-wrap">
        <div className="audit-band">
          <div>
            <h2>Not ready to install? Start with a free check.</h2>
            <p>See your site the way Google and AI crawlers read it, with every fix written as a prompt for your agent. It takes a few seconds and needs no sign-up.</p>
          </div>
          <form className="audit-form" action="/audit" method="get">
            <input name="url" type="text" placeholder="yourapp.com" aria-label="Your site's URL" required />
            <button className="btn btn-primary" type="submit" data-gotmar="hero-audit">
              Check my site
            </button>
          </form>
        </div>
      </section>

      <section className="wrap section" id="why">
        <div className="section-head">
          <span className="kicker">The problem</span>
          <h2>Building takes a weekend now. Getting found still takes a checklist nobody gave you.</h2>
        </div>
        <div className="grid grid-3">
          {PROBLEMS.map((p) => (
            <div className="card problem" key={p.title}>
              <h3>{p.title}</h3>
              <p>{p.body}</p>
              <p className="problem-fix">
                <span aria-hidden="true">→</span> {p.fix}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap section" id="how">
        <div className="section-head">
          <span className="kicker">How it works</span>
          <h2>Three steps, and two of them aren&rsquo;t yours</h2>
          <p>No tags to paste from five different products and no accounts to connect. Gotmar gives your agent exact instructions and does the rest itself.</p>
        </div>
        <div className="steps">
          <div className="step">
            <span className="step-num">1</span>
            <div>
              <h3>You run one command</h3>
              <p>
                <code>npx gotmar init</code> detects your stack, writes <code>GOTMAR.md</code> (the setup guide for your agent), points
                AGENTS.md, CLAUDE.md and Cursor rules at it, and opens your dashboard.
              </p>
            </div>
          </div>
          <div className="step">
            <span className="step-num">2</span>
            <div>
              <h3>Your agent does the setup</h3>
              <p>One prompt, one pull request. It adds everything a new site needs, and rules so every page it writes later is search-ready too.</p>
              <ul className="chip-row" aria-label="What your agent adds">
                {AGENT_ADDS.map((a) => (
                  <li key={a} className="agent-chip">
                    {a}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="step">
            <span className="step-num">3</span>
            <div>
              <h3>Gotmar takes it from there</h3>
              <p>
                Once your first visitor arrives and Gotmar knows your address, it checks your live site and sends your pages to Bing by
                itself, within a day. Each step on your
                dashboard gets a green tick and a time. The only thing left for you is two minutes in Google Search Console.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="wrap section" id="dashboard">
        <div className="section-head">
          <span className="kicker">Your dashboard</span>
          <h2>See what&rsquo;s working, in plain numbers</h2>
          <p>
            Who came, which launch sent them, which AI crawlers are reading you, and the one thing to fix next. It only says
            &ldquo;You&rsquo;re on Google&rdquo; once people actually arrive from Google.
          </p>
        </div>
        <div className="example-frame">
          <span className="example-label">Example dashboard</span>
          <ExampleDashboard />
        </div>
      </section>

      <section className="wrap section" id="features">
        <div className="section-head">
          <span className="kicker">What you get</span>
          <h2>The whole go-to-market checklist, done</h2>
          <p>Anything that costs us nothing to run is free.</p>
        </div>
        <div className="feature-grid">
          {FEATURES.map((f) => (
            <div key={f.task} className={`feature ${f.plan === "Free" ? "" : "feature-pro"}`}>
              <div className="feature-top">
                <h3>{f.task}</h3>
                <span className={`tag ${f.plan === "Free" ? "tag-free" : "tag-pro"}`}>{f.plan}</span>
              </div>
              <p>{f.how}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap section" id="trust">
        <div className="section-head">
          <span className="kicker">What it won&rsquo;t do</span>
          <h2>Your site, your accounts, your call</h2>
        </div>
        <div className="grid grid-4 wont-grid">
          {WONT.map((w) => (
            <div key={w.title} className="wont">
              <h3>{w.title}</h3>
              <p>{w.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap section" id="pricing">
        <div className="section-head">
          <span className="kicker">Pricing</span>
          <h2>Free until you need research</h2>
          <p>Free covers everything that gets you indexed and measured. Research and content come with Pro, which opens to the waitlist first.</p>
        </div>
        <div className="grid grid-3">
          <div className="card plan featured">
            <h3>Free</h3>
            <div className="price">$0</div>
            <ul>
              <li>Setup guide and ongoing rules for your agent</li>
              <li>Visitor tracking on your server (10k visits/mo)</li>
              <li>AI crawler and AI referral tracking</li>
              <li>Sitemap, robots.txt, llms.txt, IndexNow</li>
              <li>Weekly check of your live site</li>
              <li>Launch plan with tracked links</li>
              <li>Monday note by email</li>
            </ul>
            <a className="btn btn-primary" href="#top" data-gotmar="pricing-free">
              Start free: npx gotmar init
            </a>
          </div>
          <div className="card plan">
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

      <section className="wrap section" id="faq">
        <div className="section-head">
          <span className="kicker">Questions</span>
          <h2>Before you run it</h2>
        </div>
        <div className="faq">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="wrap final-wrap">
        <div className="final">
          <h2>
            The app is done. <span className="accent">Go get its first users.</span>
          </h2>
          <p>One command now. A dashboard that turns green as it happens.</p>
          <div className="cmd">
            <span className="prompt">$</span>
            <code>npx gotmar init</code>
            <CopyButton text="npx gotmar init" label="Copy" />
          </div>
          <div className="final-links">
            <Link href="/audit" data-gotmar="final-audit">
              Or check your site first →
            </Link>
            <Link href="/docs">Read the docs →</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
