import { toAgentPrompt, type AuditReport } from "@gotmar/audit";
import { CopyButton } from "./copy-button";

export function gradeClass(score: number): string {
  return score >= 75 ? "grade-good" : score >= 50 ? "grade-ok" : "grade-bad";
}

export function AuditReportView({ report, compact = false }: { report: AuditReport; compact?: boolean }) {
  const prompt = toAgentPrompt(report);
  const issues = compact ? report.issues.filter((i) => i.severity !== "info").slice(0, 5) : report.issues;
  const humanSteps = report.issues.filter((i) => i.humanStep);
  return (
    <div>
      <div className="spread">
        <div className="score">
          <div className={`score-num ${gradeClass(report.score)}`}>{report.score}</div>
          <div>
            <div style={{ fontWeight: 700 }}>
              Grade {report.grade} · {report.issues.filter((i) => i.severity === "critical").length} critical,{" "}
              {report.issues.filter((i) => i.severity === "warning").length} warnings
            </div>
            <div className="muted" style={{ fontSize: "0.9rem" }}>
              {report.finalUrl} · HTTP {report.status} · {report.responseMs} ms · {new Date(report.fetchedAt).toUTCString()}
            </div>
          </div>
        </div>
        <CopyButton text={prompt} label="Copy fixes for your agent" className="btn btn-primary" />
      </div>

      <div style={{ marginTop: 20 }}>
        {issues.map((issue) => (
          <div key={issue.id} className={`issue issue-${issue.severity}`}>
            <h4>
              <span className={`sev sev-${issue.severity}`}>{issue.severity}</span>
              {issue.title}
            </h4>
            <p>{issue.detail}</p>
            {!compact && (
              <p className="fix">
                <strong>Fix:</strong> {issue.fix}
              </p>
            )}
            {issue.humanStep && (
              <a className="human-step" href={issue.humanStep.url} target="_blank" rel="noreferrer">
                {issue.humanStep.label} →
              </a>
            )}
          </div>
        ))}
        {compact && report.issues.length > issues.length && (
          <p className="muted" style={{ fontSize: "0.9rem" }}>
            + {report.issues.length - issues.length} more (copy the fixes to see all)
          </p>
        )}
      </div>

      {!compact && report.passed.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <h3>What&rsquo;s already right</h3>
          {report.passed.map((p) => (
            <div key={p.id} className="pass">
              ✓ {p.title}
            </div>
          ))}
        </div>
      )}

      {!compact && humanSteps.length > 0 && (
        <div className="card" style={{ marginTop: 24 }}>
          <h3>Only you can do these</h3>
          <p>They need your own Google or Bing account. Each takes about two minutes.</p>
          <ul style={{ marginTop: 10 }}>
            {humanSteps.map((i) => (
              <li key={i.id}>
                <a href={i.humanStep!.url} target="_blank" rel="noreferrer">
                  {i.humanStep!.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!compact && (
        <details style={{ marginTop: 24 }}>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>Preview the prompt for your agent</summary>
          <pre className="prompt">{prompt}</pre>
        </details>
      )}
    </div>
  );
}
