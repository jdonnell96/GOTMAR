import type { Metadata } from "next";
import { WAITLIST_FROM } from "@/lib/store";

export const metadata: Metadata = {
  title: "Gotmar Pro waitlist",
  description:
    "Keyword research, blog briefs for your coding agent and a weekly check of whether AI assistants recommend you. Join the waitlist for first access.",
  alternates: { canonical: "/pro" },
};

const FEATURES: Array<{ value: string; title: string; body: string }> = [
  {
    value: "research",
    title: "Keyword research",
    body: "Search volumes, difficulty and the questions your buyers ask, for your niche and your competitors.",
  },
  {
    value: "briefs",
    title: "Blog briefs for your agent",
    body: "One brief a week. Your agent drafts the post from it; you approve it before anything is published.",
  },
  {
    value: "ai-check",
    title: "AI answer check",
    body: "Every week we ask ChatGPT and Perplexity your buyers’ top questions and show whether you’re mentioned.",
  },
  {
    value: "journeys",
    title: "Visitor journeys",
    body: "Funnels and revenue by source, for visitors who agree to it. Comes with a consent banner your agent adds.",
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
      <section className="hero" style={{ paddingBottom: 24 }}>
        <span className="eyebrow">Coming soon</span>
        <h1 style={{ fontSize: "2.6rem" }}>Gotmar Pro</h1>
        <p className="lede">
          Free gets you indexed and measured. Pro tells you what to write next and whether AI assistants recommend you.
          It costs us per use, so it opens to the waitlist first.
        </p>
      </section>

      <div className="grid grid-4">
        {FEATURES.map((f) => (
          <div className="card" key={f.value}>
            <h3>{f.title}</h3>
            <p>{f.body}</p>
          </div>
        ))}
      </div>

      <section className="card waitlist" id="join" style={{ marginTop: 32 }}>
        {joined ? (
          <div className="notice-ok" role="status">
            <strong>{again ? "You’re already on the list. We’ve updated your answers." : "You’re on the list."}</strong>
            <p>We’ll email you when Pro opens. Until then, everything in Free is yours to use.</p>
          </div>
        ) : (
          <>
            <h2 style={{ marginTop: 0 }}>Join the waitlist</h2>
            <p className="muted" style={{ marginTop: 0, marginBottom: 20 }}>
              Planned price: $19/mo, or $49/mo for up to 10 projects.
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
              <button className="btn btn-primary" type="submit">
                Join the waitlist
              </button>
              <p className="muted" style={{ fontSize: "0.85rem", margin: 0 }}>
                We use your email only to tell you when Pro opens.
              </p>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
