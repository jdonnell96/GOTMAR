import type { Metadata } from "next";
import Link from "next/link";
import { runAudit } from "@gotmar/audit";
import { AuditReportView, CrawlerView } from "@/components/audit-report";
import { CopyButton } from "@/components/copy-button";
import { headers } from "next/headers";
import { BlockedUrlError, guardedFetch } from "@/lib/guard";
import { allowRequest, AUDITS_PER_MINUTE, callerIp } from "@/lib/limits";

export const metadata: Metadata = {
  title: "Free SEO + AI search audit",
  description: "See your site the way Google, ChatGPT and Perplexity crawlers see it, with fixes your coding agent can apply.",
  alternates: { canonical: "/audit" },
};

const CHECKS: Array<{ title: string; intro: string; items: string[] }> = [
  {
    title: "Can search engines index it?",
    intro: "The basics that decide whether a page can appear in Google or Bing at all.",
    items: ["HTTPS and a working page", "No accidental noindex", "Canonical URL", "robots.txt allows search crawlers", "Sitemap present and valid", "Google verification tag"],
  },
  {
    title: "Can AI assistants read it?",
    intro: "Most AI crawlers don’t run JavaScript, so they only get what’s in the HTML.",
    items: ["Text in the HTML, not only in the browser", "AI search crawlers allowed in robots.txt", "llms.txt", "Structured data (JSON-LD)"],
  },
  {
    title: "Will the result look right?",
    intro: "What people see in search results and when the link is shared.",
    items: ["Title and description length", "One clear H1", "Link preview image", "Image alt text", "Response time"],
  },
];

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  const { url } = await searchParams;
  let content: React.ReactNode = null;
  if (url && !allowRequest("audit", callerIp(await headers()), AUDITS_PER_MINUTE)) {
    content = <div className="error-box">You&rsquo;ve run a lot of audits in the last minute. Wait a moment and try again.</div>;
  } else if (url) {
    try {
      const report = await runAudit(url, { fetch: guardedFetch });
      content = (
        <>
          <AuditReportView report={report} />
          <div style={{ marginTop: 24 }}>
            <CrawlerView report={report} />
          </div>
        </>
      );
    } catch (err) {
      content = (
        <div className="error-box">
          {err instanceof BlockedUrlError || err instanceof TypeError ? (err as Error).message : "The audit failed. Check the URL and try again."}
        </div>
      );
    }
  }

  return (
    <main className="wrap" style={{ paddingBottom: 56 }}>
      <section className="hero" style={{ paddingBottom: 28 }}>
        <span className="eyebrow">Free, no sign-up</span>
        <h1 className="h1-page">What do Google and ChatGPT actually see on your site?</h1>
        <p className="lede">
          Gotmar fetches your page the way crawlers do, without running JavaScript, and checks whether it can be indexed, read by AI
          assistants and shown properly in results. Every problem comes with a prompt your coding agent can act on.
        </p>
        <form className="audit-form" action="/audit" method="get">
          <input name="url" type="text" defaultValue={url ?? ""} placeholder="yourapp.com" aria-label="Your site's URL" required />
          <button className="btn btn-primary" type="submit" data-gotmar="audit-run">
            {url ? "Check again" : "Check my site"}
          </button>
        </form>
        {!url ? <p className="hero-note">It checks your homepage and takes a few seconds. Works on any public site.</p> : null}
      </section>

      {content}

      {!url ? (
        <>
          <section className="grid grid-3" aria-label="What the audit checks">
            {CHECKS.map((c) => (
              <div className="card" key={c.title}>
                <h3>{c.title}</h3>
                <p>{c.intro}</p>
                <ul className="tick-list">
                  {c.items.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
          <section className="card sample-fix" style={{ marginTop: 16 }}>
            <div>
              <h3>Fixes your agent can apply</h3>
              <p>
                You don&rsquo;t get a score and a shrug. Each finding is written as an instruction, and one button copies all of them
                for Cursor, Claude Code or Copilot.
              </p>
            </div>
            <div className="issue issue-critical" aria-label="Example finding">
              <h4>
                <span className="sev sev-critical">critical</span>
                Crawlers see an empty page (client-rendered app) <span className="demo-tag">Example</span>
              </h4>
              <p>The HTML has 12 words. The rest appears only after JavaScript runs, which most AI crawlers skip.</p>
              <p className="fix">
                <strong>Prompt for your agent:</strong> Render the homepage&rsquo;s text on the server: remove &ldquo;use client&rdquo; from the page
                file and move interactive parts into small client components.
              </p>
            </div>
          </section>
        </>
      ) : (
        <section className="audit-next">
          <div>
            <h2>Fix all of it with one command</h2>
            <p>
              Run this in your project, then tell your agent to follow GOTMAR.md. It applies these fixes and adds visitor tracking, AI
              crawler tracking and a weekly re-check of your live site. Free.
            </p>
          </div>
          <div>
            <div className="cmd">
              <span className="prompt">$</span>
              <code>npx gotmar init</code>
              <CopyButton text="npx gotmar init" label="Copy" />
            </div>
            <p className="hero-note" style={{ marginTop: 10 }}>
              <Link href="/#how">See how it works →</Link>
            </p>
          </div>
        </section>
      )}
    </main>
  );
}
