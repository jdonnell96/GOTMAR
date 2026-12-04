/**
 * Aggregate page behaviour: where traffic lands, where it goes next, what it clicks,
 * how far it scrolls. Every number is a count of events, never a count of people:
 * there is no visitor or session id to group by.
 */
import type { StoredHit } from "./store";

export const WINDOW_DAYS = 28;
const DAY = 24 * 60 * 60 * 1000;

export interface Flow {
  name: string;
  count: number;
  /** "source" = arrived from outside, "page" = another page on the site, "out" = clicked a link off the site, "none" = no further page */
  kind: "source" | "page" | "out" | "none";
}

export interface ClickRow {
  tag: string;
  label: string;
  dest?: string;
  out?: boolean;
  count: number;
}

export interface PageRow {
  path: string;
  views: number;
  entries: number;
  onward: number;
  clicks: number;
  topClick?: ClickRow;
}

export interface PageDetail extends PageRow {
  arrivedFrom: Flow[];
  wentTo: Flow[];
  clickRows: ClickRow[];
  /** Share of scroll reports reaching each depth, plus how many reports there were. */
  scroll: { reports: number; reach: Record<"25" | "50" | "75" | "100", number> };
}

export interface PageStats {
  hasScript: boolean;
  pageviews: number;
  clicks: number;
  pages: PageRow[];
  /** Source -> landing page, for the site flow diagram. */
  landings: Array<{ source: string; page: string; count: number }>;
  detail(path: string): PageDetail;
}

export const clickKey = (c: { tag: string; label: string; dest?: string }) => `${c.tag}|${c.label}|${c.dest ?? ""}`;

function bump<K>(map: Map<K, number>, key: K, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

const sorted = <T extends { count: number }>(rows: T[]) => rows.sort((a, b) => b.count - a.count);

export function computePageStats(hits: StoredHit[], now = Date.now()): PageStats {
  const since = now - WINDOW_DAYS * DAY;
  const views = new Map<string, number>();
  const entries = new Map<string, number>();
  const entrySources = new Map<string, Map<string, number>>(); // page -> source -> n
  const transitions = new Map<string, Map<string, number>>(); // from -> to -> n
  const incoming = new Map<string, Map<string, number>>(); // to -> from -> n
  const clicks = new Map<string, Map<string, ClickRow>>(); // page -> key -> row
  const scrolls = new Map<string, number[]>(); // page -> depths
  let hasScript = false;
  let totalClicks = 0;

  const move = (from: string, to: string) => {
    if (!transitions.has(from)) transitions.set(from, new Map());
    bump(transitions.get(from)!, to);
    if (!incoming.has(to)) incoming.set(to, new Map());
    bump(incoming.get(to)!, from);
  };

  for (const hit of hits) {
    if (hit.ts < since || hit.ts > now + DAY) continue;
    if (hit.kind === "view") {
      bump(views, hit.path);
      if (hit.from) move(hit.from, hit.path);
      else {
        bump(entries, hit.path);
        if (!entrySources.has(hit.path)) entrySources.set(hit.path, new Map());
        bump(entrySources.get(hit.path)!, hit.src?.name ?? "Direct / unknown");
      }
    } else if (hit.kind === "nav") {
      hasScript = true;
      bump(views, hit.to);
      move(hit.from, hit.to);
    } else if (hit.kind === "click") {
      hasScript = true;
      totalClicks++;
      if (!clicks.has(hit.path)) clicks.set(hit.path, new Map());
      const rows = clicks.get(hit.path)!;
      const key = clickKey(hit);
      const row = rows.get(key) ?? { tag: hit.tag, label: hit.label, dest: hit.dest, out: hit.out, count: 0 };
      row.count++;
      rows.set(key, row);
    } else if (hit.kind === "scroll") {
      hasScript = true;
      if (!scrolls.has(hit.path)) scrolls.set(hit.path, []);
      scrolls.get(hit.path)!.push(hit.depth);
    }
  }

  const sum = (m?: Map<string, number>) => [...(m?.values() ?? [])].reduce((a, b) => a + b, 0);
  const clickRows = (path: string) => sorted([...(clicks.get(path)?.values() ?? [])]);

  const pages: PageRow[] = sorted(
    [...views.entries()].map(([path, count]) => {
      const rows = clickRows(path);
      return {
        path,
        views: count,
        count,
        entries: entries.get(path) ?? 0,
        onward: sum(transitions.get(path)),
        clicks: rows.reduce((a, r) => a + r.count, 0),
        topClick: rows[0],
      };
    }),
  ).map(({ count: _c, ...row }) => row);

  const landings: PageStats["landings"] = [];
  for (const [page, bySource] of entrySources) for (const [source, count] of bySource) landings.push({ source, page, count });

  return {
    hasScript,
    pageviews: sum(views),
    clicks: totalClicks,
    pages,
    landings: sorted(landings),
    detail(path: string): PageDetail {
      const row = pages.find((p) => p.path === path) ?? { path, views: 0, entries: 0, onward: 0, clicks: 0 };
      const rows = clickRows(path);
      const arrivedFrom: Flow[] = sorted([
        ...[...(entrySources.get(path)?.entries() ?? [])].map(([name, count]) => ({ name, count, kind: "source" as const })),
        ...[...(incoming.get(path)?.entries() ?? [])].map(([name, count]) => ({ name, count, kind: "page" as const })),
      ]);
      const outbound = new Map<string, number>();
      for (const r of rows) if (r.out && r.dest) bump(outbound, r.dest, r.count);
      const next: Flow[] = [
        ...[...(transitions.get(path)?.entries() ?? [])].map(([name, count]) => ({ name, count, kind: "page" as const })),
        ...[...outbound.entries()].map(([name, count]) => ({ name, count, kind: "out" as const })),
      ];
      const continued = next.reduce((a, f) => a + f.count, 0);
      const stayed = Math.max(0, row.views - continued);
      const wentTo = sorted(next);
      if (stayed) wentTo.push({ name: "No further page", count: stayed, kind: "none" });
      const depths = scrolls.get(path) ?? [];
      const reach = (d: number) => (depths.length ? depths.filter((x) => x >= d).length / depths.length : 0);
      return {
        ...row,
        arrivedFrom,
        wentTo,
        clickRows: rows,
        scroll: { reports: depths.length, reach: { "25": reach(25), "50": reach(50), "75": reach(75), "100": reach(100) } },
      };
    },
  };
}
