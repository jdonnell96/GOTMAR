import Link from "next/link";
import type { Count } from "@/lib/stats";

export const SOURCE_LABEL: Record<string, string> = {
  search: "Search",
  ai: "AI assistants",
  social: "Social",
  referral: "Other sites",
  campaign: "Campaigns",
  direct: "Direct / unknown",
};

export function PageHead({ title, children, aside }: { title: string; children?: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="page-head spread">
      <div>
        <h1>{title}</h1>
        {children ? <p>{children}</p> : null}
      </div>
      {aside}
    </div>
  );
}

export function Ranked({ rows, empty }: { rows: Count[]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <table className="table">
      <tbody>
        {rows.map((r) => (
          <tr key={r.name}>
            <td style={{ width: "100%" }}>
              <div style={{ overflowWrap: "anywhere" }}>{r.name}</div>
              <div className="meter">
                <span style={{ width: `${(r.count / max) * 100}%` }} />
              </div>
            </td>
            <td className="num">{r.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ago(ts: number, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - ts) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** Shown on pages that need the product profile when it's missing pieces. */
export function ProfileNeeded({ base, gaps, what }: { base: string; gaps: string[]; what: string }) {
  if (!gaps.length) return null;
  return (
    <div className="callout spread" style={{ marginBottom: 16 }}>
      <span>
        {what} Add {gaps.slice(0, 3).join(", ")}
        {gaps.length > 3 ? " and more" : ""} in Settings, or ask your agent to fill in <code>profile</code> in gotmar.config.json and run{" "}
        <code>npx gotmar init</code> again.
      </span>
      <Link className="btn btn-small" href={`${base}/settings`}>
        Open Settings
      </Link>
    </div>
  );
}

/** Green / grey result pill used in the grow pages. */
export function ResultPill({ done, children }: { done: boolean; children: React.ReactNode }) {
  return <span className={`launch-result ${done ? "done" : "todo"}`}>{children}</span>;
}
