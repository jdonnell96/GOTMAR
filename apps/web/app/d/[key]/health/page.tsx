import { LINKS, newIssues } from "@gotmar/audit";
import { AuditReportView } from "@/components/audit-report";
import { PageHead } from "@/components/dash-bits";
import { LocalTime } from "@/components/live";
import { SubmitButton } from "@/components/submit-button";
import { settledIssueIds, siteAddress } from "@/lib/store";
import { loadDashboard, plural } from "@/lib/dashboard";
import { confirmBing, confirmGoogle, runSiteAudit, sendToBing } from "../actions";

export const dynamic = "force-dynamic";

export default async function Health({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ error?: string }> }) {
  const { key } = await params;
  const { error } = await searchParams;
  const { site, hits } = await loadDashboard(key);
  const audit = site.lastAudit;
  const facts = audit?.facts;
  const address = siteAddress(site);
  const auditUrl = audit?.finalUrl ?? address ?? "";
  const sent = site.indexNow;
  const auditedAt = audit ? Date.parse(audit.fetchedAt) : NaN;
  const firstHitAt = site.firstHitAt ? Date.parse(site.firstHitAt) : NaN;
  // Steps the owner told us they've done (DNS verification, Bing import) leave no trace the audit can see.
  const settled = settledIssueIds(site);
  const shownAudit = audit ? { ...audit, issues: audit.issues.filter((i) => !settled.has(i.id)) } : undefined;
  const googleDone = !!facts?.googleVerification || !!site.googleConfirmedAt;
  const bingDone = !!facts?.bingVerification || !!site.bingConfirmedAt;
  const regressions = audit && site.prevAudit ? newIssues(site.prevAudit, audit).filter((i) => i.severity !== "info") : [];

  const confirm = (action: (f: FormData) => Promise<void>) => (
    <form action={action} style={{ marginLeft: "auto" }}>
      <input type="hidden" name="key" value={key} />
      <button className="linklike" type="submit" style={{ fontSize: "0.85rem" }}>
        I&rsquo;ve done this
      </button>
    </form>
  );

  const checklist: Array<{ done: boolean; label: React.ReactNode; at?: number; confirm?: React.ReactNode }> = [
    { done: hits.some((h) => h.kind !== "event"), label: "Tracking is receiving visits", at: Number.isFinite(firstHitAt) ? firstHitAt : undefined },
    { done: !!facts?.sitemap.found, label: "Sitemap is live" },
    { done: !!facts?.robotsTxt.found, label: "robots.txt is live" },
    { done: !!facts?.llmsTxt.found, label: "llms.txt is live (for AI tools)" },
    { done: (facts?.jsonLdTypes.length ?? 0) > 0, label: "Structured data on the homepage" },
    { done: !!facts?.ogImage, label: "Link preview image (og:image)" },
    {
      done: !!sent?.ok,
      label: sent?.ok ? `${plural(sent.urls ?? 0, "page")} sent to Bing (IndexNow)` : "Pages sent to Bing (IndexNow)",
      at: sent?.ok ? Date.parse(sent.at) || undefined : undefined,
    },
    {
      done: googleDone,
      label: (
        <>
          Verified in{" "}
          <a href={LINKS.searchConsole} target="_blank" rel="noreferrer">
            Google Search Console
          </a>{" "}
          <span className="tag">you</span>
        </>
      ),
      at: !facts?.googleVerification && site.googleConfirmedAt ? Date.parse(site.googleConfirmedAt) || undefined : undefined,
      confirm: googleDone ? undefined : confirm(confirmGoogle),
    },
    {
      done: bingDone,
      at: !facts?.bingVerification && site.bingConfirmedAt ? Date.parse(site.bingConfirmedAt) || undefined : undefined,
      confirm: bingDone ? undefined : confirm(confirmBing),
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
                {item.confirm}
                {item.done && item.at ? (
                  <span className="setup-when" style={{ marginLeft: "auto", textAlign: "right" }}>
                    <LocalTime ts={item.at} />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {audit && Number.isFinite(auditedAt) ? (
            <p className="muted" style={{ fontSize: "0.85rem", margin: "8px 0 0" }}>
              Site last checked <LocalTime ts={auditedAt} />
            </p>
          ) : (
            <p className="muted" style={{ fontSize: "0.85rem", marginTop: 8 }}>Run an audit to fill in this checklist.</p>
          )}
        </div>
        <div className="card">
          <h3>Fixing things</h3>
          <p>
            Copy a fix into your coding agent, deploy, then re-run the audit. To stop a broken page reaching production, add the free
            preview check: <code>npx gotmar ci</code>. It also tells Bing about new pages after each production deploy.
          </p>
          <h3 style={{ marginTop: 18 }}>Tell Bing what changed</h3>
          {sent?.ok ? (
            <p>
              <span className="check done" style={{ display: "inline-grid", verticalAlign: "-4px", marginRight: 8 }}>
                ✓
              </span>
              {plural(sent.urls ?? 0, "page")} sent <LocalTime ts={Date.parse(sent.at)} />. Send again after you add pages, or let{" "}
              <code>npx gotmar ci</code> do it on every production deploy.
            </p>
          ) : sent?.message ? (
            <div className="callout" role="alert">
              {sent.message}
            </div>
          ) : (
            <p>One click sends every page in your sitemap to Bing, Yandex and other IndexNow engines.</p>
          )}
          {address ? (
            <form action={sendToBing} style={{ marginTop: 10 }}>
              <input type="hidden" name="key" value={key} />
              <SubmitButton pending="Sending…" className={sent?.ok ? "btn btn-small" : "btn btn-primary btn-small"}>
                {sent?.ok ? "Send again" : "Send my pages to Bing"}
              </SubmitButton>
            </form>
          ) : (
            <p className="muted">Run an audit first, so Gotmar knows your site&rsquo;s address.</p>
          )}
          <p className="muted" style={{ fontSize: "0.85rem", marginTop: 10, marginBottom: 0 }}>
            Your agent can do the same from the terminal: <code>npx gotmar indexnow</code>.
          </p>
        </div>
      </div>

      {error === "url" ? (
        <div className="callout" role="alert" style={{ marginTop: 16 }}>
          That address couldn&rsquo;t be checked. Use your live site&rsquo;s public address, like <code>https://yourapp.com</code>.
        </div>
      ) : null}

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
            <SubmitButton pending="Checking… about 30 seconds">{audit ? "Re-run audit" : "Run audit"}</SubmitButton>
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
        {shownAudit ? (
          <AuditReportView report={shownAudit} compact />
        ) : (
          <p className="muted">No audit yet. Run one now; after that Gotmar re-checks your site each day you open the dashboard and every Monday, and the Monday note says what changed.</p>
        )}
      </div>
    </main>
  );
}
