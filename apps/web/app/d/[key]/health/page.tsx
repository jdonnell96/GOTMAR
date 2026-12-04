import { LINKS, newIssues } from "@gotmar/audit";
import { AuditReportView } from "@/components/audit-report";
import { PageHead } from "@/components/dash-bits";
import { computeStats } from "@/lib/stats";
import { loadDashboard, plural } from "@/lib/dashboard";
import { runSiteAudit } from "../actions";

export const dynamic = "force-dynamic";

export default async function Health({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { site, hits } = await loadDashboard(key);
  const stats = computeStats(hits);
  const audit = site.lastAudit;
  const facts = audit?.facts;
  const auditUrl = audit?.finalUrl ?? stats.siteUrl ?? "";
  const regressions = audit && site.prevAudit ? newIssues(site.prevAudit, audit).filter((i) => i.severity !== "info") : [];

  const checklist: Array<{ done: boolean; label: React.ReactNode }> = [
    { done: hits.some((h) => h.kind !== "event"), label: "Tracking is receiving visits" },
    { done: !!facts?.sitemap.found, label: "Sitemap is live" },
    { done: !!facts?.robotsTxt.found, label: "robots.txt is live" },
    { done: !!facts?.llmsTxt.found, label: "llms.txt is live (for AI tools)" },
    { done: (facts?.jsonLdTypes.length ?? 0) > 0, label: "Structured data on the homepage" },
    { done: !!facts?.ogImage, label: "Link preview image (og:image)" },
    {
      done: !!facts?.googleVerification,
      label: (
        <>
          Verified in{" "}
          <a href={LINKS.searchConsole} target="_blank" rel="noreferrer">
            Google Search Console
          </a>{" "}
          and sitemap submitted <span className="tag">you</span>
        </>
      ),
    },
    {
      done: !!facts?.bingVerification,
      label: (
        <>
          Imported into{" "}
          <a href={LINKS.bingWebmaster} target="_blank" rel="noreferrer">
            Bing Webmaster Tools
          </a>{" "}
          <span className="tag">you</span>
        </>
      ),
    },
  ];

  return (
    <main>
      <PageHead title="Site health">What Google and AI crawlers see when they read your site, with each fix written for your agent.</PageHead>

      <div className="grid grid-2">
        <div className="card">
          <h3>Setup checklist</h3>
          <ul className="checklist">
            {checklist.map((item, i) => (
              <li key={i}>
                <span className={`check ${item.done ? "done" : "todo"}`}>{item.done ? "✓" : ""}</span>
                <span>{item.label}</span>
              </li>
            ))}
          </ul>
          {!audit && <p className="muted" style={{ fontSize: "0.85rem", marginTop: 8 }}>Run an audit to fill in this checklist.</p>}
        </div>
        <div className="card">
          <h3>Fixing things</h3>
          <p>
            Copy a fix into your coding agent, deploy, then re-run the audit. To stop a broken page reaching production, add the free
            preview check: <code>npx gotmar ci</code>.
          </p>
          <p style={{ marginTop: 10 }}>
            After each deploy, <code>npx gotmar indexnow</code> tells Bing, Yandex and other IndexNow engines what changed.
          </p>
        </div>
      </div>

      <div className="card" id="audit" style={{ marginTop: 16 }}>
        <div className="spread" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>SEO + AI-search audit</h3>
          <form action={runSiteAudit} className="row">
            <input type="hidden" name="key" value={key} />
            <input
              name="url"
              defaultValue={auditUrl}
              placeholder="https://yourapp.com"
              aria-label="URL to audit"
              className="input"
              style={{ minWidth: 260 }}
              required
            />
            <button className="btn btn-primary btn-small" type="submit">
              {audit ? "Re-run audit" : "Run audit"}
            </button>
          </form>
        </div>
        {audit?.facts?.pagesCrawled ? (
          <p className="muted" style={{ fontSize: "0.9rem", marginTop: 0 }}>
            Checked the homepage plus {plural(audit.facts.pagesCrawled, "more page")} from the sitemap and internal links.
          </p>
        ) : null}
        {regressions.length ? (
          <div className="callout" style={{ marginBottom: 12 }}>
            <strong>New since the previous audit:</strong>
            <ul style={{ margin: "6px 0 0" }}>
              {regressions.map((i) => (
                <li key={i.id + (i.urls?.join() ?? "")}>
                  {i.title}
                  {i.urls?.length ? <span className="muted"> ({i.urls.slice(0, 3).join(", ")}{i.urls.length > 3 ? "…" : ""})</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {audit ? <AuditReportView report={audit} compact /> : <p className="muted">No audit yet. Free, and it runs automatically every week once scheduled jobs are live.</p>}
      </div>
    </main>
  );
}
