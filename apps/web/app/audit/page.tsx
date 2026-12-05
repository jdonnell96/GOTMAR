import type { Metadata } from "next";
import { runAudit } from "@gotmar/audit";
import { AuditReportView } from "@/components/audit-report";
import { headers } from "next/headers";
import { BlockedUrlError, guardedFetch } from "@/lib/guard";
import { allowRequest, AUDITS_PER_MINUTE, callerIp } from "@/lib/limits";

export const metadata: Metadata = {
  title: "Free SEO + AI search audit",
  description: "See your site the way Google, ChatGPT and Perplexity crawlers see it, with fixes your coding agent can apply.",
  alternates: { canonical: "/audit" },
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  const { url } = await searchParams;
  let content: React.ReactNode = null;
  if (url && !allowRequest("audit", callerIp(await headers()), AUDITS_PER_MINUTE)) {
    content = <div className="error-box">You&rsquo;ve run a lot of audits in the last minute. Wait a moment and try again.</div>;
  } else if (url) {
    try {
      const report = await runAudit(url, { fetch: guardedFetch });
      content = <AuditReportView report={report} />;
    } catch (err) {
      content = (
        <div className="error-box">
          {err instanceof BlockedUrlError || err instanceof TypeError ? (err as Error).message : "The audit failed. Check the URL and try again."}
        </div>
      );
    }
  }

  return (
    <main className="wrap" style={{ paddingBottom: 48 }}>
      <section className="hero" style={{ paddingBottom: 24 }}>
        <h1 style={{ fontSize: "2.4rem" }}>What do crawlers see on your site?</h1>
        <p className="lede">
          Most AI crawlers don&rsquo;t run JavaScript. Gotmar fetches your page the way they do and checks indexing, SEO and
          AI-search setup, then writes the fixes as instructions for your coding agent.
        </p>
        <form className="audit-form" action="/audit" method="get">
          <input name="url" type="text" defaultValue={url ?? ""} placeholder="yourapp.com" aria-label="Your site's URL" required />
          <button className="btn btn-primary" type="submit">
            Run audit
          </button>
        </form>
      </section>
      {content}
      {url && (
        <div className="card" style={{ marginTop: 32 }}>
          <h3>Fix all of this automatically</h3>
          <p>
            Run <code>npx gotmar init</code> in your project and tell your agent &ldquo;Set up Gotmar by following
            GOTMAR.md.&rdquo; You also get visitor tracking, AI-crawler tracking and a weekly re-audit, free.
          </p>
        </div>
      )}
    </main>
  );
}
