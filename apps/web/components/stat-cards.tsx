import type { Stats } from "@/lib/stats";

/** The four headline numbers, shown on Overview and Traffic. */
export function StatCards({ stats }: { stats: Stats }) {
  const change = stats.viewsPrev7 ? Math.round(((stats.views7 - stats.viewsPrev7) / stats.viewsPrev7) * 100) : null;
  const signups7 = stats.events7.find((e) => e.name === "signup")?.count ?? 0;
  const aiBotHits = stats.botsByName.filter((b) => b.type.startsWith("ai")).reduce((s, b) => s + b.count, 0);
  return (
    <div className="grid grid-4">
      <div className="card">
        <div className="stat-label">Visits, last 7 days</div>
        <div className="stat">{stats.views7}</div>
        <div className="stat-sub">{change === null ? "No data for the week before" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}% vs previous 7 days`}</div>
      </div>
      <div className="card">
        <div className="stat-label">From AI assistants, 7 days</div>
        <div className="stat">{stats.aiReferrals7}</div>
        <div className="stat-sub">ChatGPT, Perplexity, Claude, Gemini…</div>
      </div>
      <div className="card">
        <div className="stat-label">AI crawler reads, 28 days</div>
        <div className="stat">{aiBotHits}</div>
        <div className="stat-sub">{stats.bots28} crawler requests in total</div>
      </div>
      <div className="card">
        <div className="stat-label">Sign-ups, 7 days</div>
        <div className="stat">{signups7}</div>
        <div className="stat-sub">{stats.events28.length ? `${stats.events28.map((e) => `${e.name} ${e.count}`).join(", ")} in 28 days` : "Send with gotmarEvent(\"signup\")"}</div>
      </div>
    </div>
  );
}
