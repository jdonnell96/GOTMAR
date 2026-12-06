import type { Metadata } from "next";
import Link from "next/link";
import { WAITLIST_FROM } from "@/lib/store";

export const metadata: Metadata = {
  title: "Gotmar Pro waitlist",
  description:
    "Keyword research, blog briefs for your coding agent and a weekly check of whether AI assistants recommend you. Join the waitlist for first access.",
  alternates: { canonical: "/pro" },
};

const FEATURES: Array<{ value: string; title: string; body: string; sample: Array<[string, string]>; sampleTitle: string }> = [
  {
    value: "research",
    title: "Keyword research",
    body: "Search volumes, difficulty and the questions your buyers ask, for your niche and your competitors.",
    sampleTitle: "Example: an invoicing app",
    sample: [
      ["invoice reminder email", "2,400 / mo · easy"],
      ["chase late invoices", "880 / mo · easy"],
      ["invoicing app for freelancers", "1,900 / mo · hard"],
    ],
  },
  {
    value: "briefs",
    title: "Blog briefs for your agent",
    body: "One brief a week. Your agent drafts the post from it; you approve it before anything is published.",
    sampleTitle: "Example brief",
    sample: [
      ["Target", "“how to chase a late invoice”"],
      ["Outline", "5 sections, 3 buyer questions"],
      ["Then", "Your agent drafts, you approve"],
    ],
  },
  {
    value: "ai-check",
    title: "AI answer check",
    body: "Every week we ask ChatGPT and Perplexity your buyers’ top questions and show whether you’re mentioned.",
    sampleTitle: "Example week",
    sample: [
      ["“best invoicing app for freelancers”", "Mentioned"],
      ["“how do I get clients to pay on time”", "Not yet"],
      ["Trend", "3 of 8 answers, up from 1"],
    ],
  },
  {
    value: "journeys",
    title: "Visitor journeys",
    body: "Funnels and revenue by source, for visitors who agree to it. Comes with a consent banner your agent adds.",
    sampleTitle: "Example funnel",
    sample: [
      ["Landed from Google", "212"],
      ["Opened pricing", "64"],
      ["Signed up", "11"],
    ],
  },
];

export default async function ProPage({
  searchParams,
}: {
  searchParams: Promise<{ joined?: string; again?: string; error?: string; from?: string }>;
}) {
  const { joined, again, error, from } = await searchParams;
  const source = (WAITLIST_FROM as readonly string[]).includes(from ?? "") ? from : "pro";

  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <section className="hero" style={{ paddingBottom: 28 }}>
        <span className="eyebrow">Coming soon</span>
        <h1 className="h1-page">
          Free gets you found. <span className="accent">Pro tells you what to do next.</span>
        </h1>
        <p className="lede">
          What to write, which searches to go after, and whether AI assistants recommend you when buyers ask. These cost us money each
          time they run, so Pro opens to the waitlist first.
        </p>
      </section>

      <div className="pro-layout">
        <div className="pro-features">
          {FEATURES.map((f) => (
            <div className="card pro-feature" key={f.value}>
              <div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </div>
              <div className="pro-sample">
                <div className="pro-sample-title">{f.sampleTitle}</div>
                <dl>
                  {f.sample.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          ))}
          <p className="muted" style={{ fontSize: "0.9rem", margin: "4px 2px 0" }}>
            The examples show the kind of output planned, with made-up numbers. Everything in <Link href="/#features">Free</Link> stays
            free.
          </p>
        </div>

        <section className="card waitlist" id="join">
          {joined ? (
            <div className="notice-ok" role="status">
              <strong>{again ? "You’re already on the list. We’ve updated your answers." : "You’re on the list."}</strong>
              <p>
                We’ll email you when Pro opens. Until then, everything in Free is yours to use: <Link href="/#top">run npx gotmar init</Link>.
              </p>
            </div>
          ) : (
            <>
              <h2 style={{ marginTop: 0 }}>Join the waitlist</h2>
              <p className="muted" style={{ marginTop: 0, marginBottom: 20 }}>
                Planned price: $19/mo, or $49/mo for up to 10 projects. No card now.
              </p>
              {error === "email" ? (
                <div className="error-box" role="alert" style={{ marginBottom: 12 }}>
                  That email address doesn’t look right. Check it and try again.
                </div>
              ) : error === "busy" ? (
                <div className="error-box" role="alert" style={{ marginBottom: 12 }}>
                  Too many tries just now. Wait a minute and try again.
                </div>
              ) : null}
              <form className="waitlist-form" action="/api/waitlist" method="post">
                <label>
                  Email
                  <input name="email" type="email" autoComplete="email" required maxLength={254} />
                </label>
                <label>
                  <span>
                    Your site <span className="muted">(optional)</span>
                  </span>
                  <input name="site" type="text" placeholder="yourapp.com" maxLength={200} />
                </label>
                <fieldset>
                  <legend>What would you use first?</legend>
                  {FEATURES.map((f) => (
                    <label className="choice" key={f.value}>
                      <input type="radio" name="want" value={f.value} /> {f.title}
                    </label>
                  ))}
                </fieldset>
                <input type="hidden" name="from" value={source} />
                <div className="hp" aria-hidden="true">
                  <label>
                    Company
                    <input name="company" type="text" tabIndex={-1} autoComplete="off" />
                  </label>
                </div>
                <button className="btn btn-primary" type="submit" data-gotmar="waitlist-join">
                  Join the waitlist
                </button>
                <p className="muted" style={{ fontSize: "0.85rem", margin: 0 }}>
                  We use your email only to tell you when Pro opens.
                </p>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
