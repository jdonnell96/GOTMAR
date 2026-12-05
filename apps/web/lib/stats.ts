import type { StoredHit } from "./store";

const DAY = 24 * 60 * 60 * 1000;

export interface Count {
  name: string;
  count: number;
}

export interface SourceCount extends Count {
  type: string;
}

export interface Stats {
  views7: number;
  viewsPrev7: number;
  views28: number;
  daily: Array<{ day: string; views: number; bots: number }>;
  topPages: Count[];
  sourceTypes: Record<string, number>;
  topSources: SourceCount[];
  aiReferrals7: number;
  bots28: number;
  botsByName: Array<Count & { type: string; lastSeen: number }>;
  aiCrawlFiles: Array<{ bot: string; file: string; count: number }>;
  events7: Count[];
  events28: Count[];
  /** Sum of purchase + renewal amounts per currency (lowercase ISO code). */
  revenue7: Record<string, number>;
  revenue28: Record<string, number>;
  purchases7: number;
  countries: Count[];
  devices: Count[];
  /** Most common host in visit data. A hint for the owner only: anyone with the site key can send hits. */
  seenHost: string | null;
}

/** "$38.00 + €12.00", or null when there is no revenue. */
export function formatRevenue(byCurrency: Record<string, number>): string | null {
  const parts = Object.entries(byCurrency)
    .filter(([, v]) => v > 0)
    .map(([cur, v]) => {
      try {
        return new Intl.NumberFormat("en-US", { style: "currency", currency: cur.toUpperCase() }).format(v);
      } catch {
        return `${v.toFixed(2)} ${cur.toUpperCase()}`;
      }
    });
  return parts.length ? parts.join(" + ") : null;
}

function top<T extends string>(map: Map<T, number>, n: number): Count[] {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }));
}

function bump<K>(map: Map<K, number>, key: K, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

export function computeStats(hits: StoredHit[], now = Date.now()): Stats {
  const since7 = now - 7 * DAY;
  const since14 = now - 14 * DAY;
  const since28 = now - 28 * DAY;

  let views7 = 0;
  let viewsPrev7 = 0;
  let views28 = 0;
  let aiReferrals7 = 0;
  let bots28 = 0;
  const pages = new Map<string, number>();
  const sources = new Map<string, number>();
  const sourceType = new Map<string, string>();
  const sourceTypes: Record<string, number> = { direct: 0, search: 0, ai: 0, social: 0, referral: 0, campaign: 0 };
  const bots = new Map<string, number>();
  const botType = new Map<string, string>();
  const botLast = new Map<string, number>();
  const crawlFiles = new Map<string, number>();
  const events7 = new Map<string, number>();
  const events28 = new Map<string, number>();
  const countries = new Map<string, number>();
  const devices = new Map<string, number>();
  const hosts = new Map<string, number>();
  const revenue7: Record<string, number> = {};
  const revenue28: Record<string, number> = {};
  let purchases7 = 0;

  const dayKeys: string[] = [];
  const dailyViews = new Map<string, number>();
  const dailyBots = new Map<string, number>();
  for (let i = 27; i >= 0; i--) {
    const key = new Date(now - i * DAY).toISOString().slice(0, 10);
    dayKeys.push(key);
    dailyViews.set(key, 0);
    dailyBots.set(key, 0);
  }

  for (const hit of hits) {
    if (hit.ts < since28 || hit.ts > now + DAY) continue;
    const day = new Date(hit.ts).toISOString().slice(0, 10);
    if (hit.kind === "view") {
      views28++;
      if (hit.ts >= since7) views7++;
      else if (hit.ts >= since14) viewsPrev7++;
      bump(dailyViews, day);
      bump(pages, hit.path);
      bump(hosts, hit.host);
      const type = hit.src?.type ?? "direct";
      sourceTypes[type] = (sourceTypes[type] ?? 0) + 1;
      if (hit.src) {
        bump(sources, hit.src.name);
        sourceType.set(hit.src.name, hit.src.type);
        if (hit.src.type === "ai" && hit.ts >= since7) aiReferrals7++;
      }
      if (hit.country) bump(countries, hit.country);
      if (hit.device) bump(devices, hit.device);
    } else if (hit.kind === "bot") {
      bots28++;
      bump(dailyBots, day);
      bump(bots, hit.bot.name);
      bump(hosts, hit.host);
      botType.set(hit.bot.name, hit.bot.type);
      botLast.set(hit.bot.name, Math.max(botLast.get(hit.bot.name) ?? 0, hit.ts));
      if (hit.bot.type.startsWith("ai") && /^\/(robots\.txt|sitemap.*\.xml|llms.*\.txt)$/.test(hit.path)) {
        bump(crawlFiles, `${hit.bot.name}|${hit.path}`);
      }
    } else if (hit.kind === "event") {
      bump(events28, hit.name);
      if (hit.ts >= since7) bump(events7, hit.name);
      const amount = hit.props?.amount;
      if ((hit.name === "purchase" || hit.name === "renewal") && typeof amount === "number" && amount > 0 && amount < 1e7) {
        const cur = String(hit.props?.currency ?? "usd").toLowerCase().slice(0, 3);
        revenue28[cur] = (revenue28[cur] ?? 0) + amount;
        if (hit.ts >= since7) {
          revenue7[cur] = (revenue7[cur] ?? 0) + amount;
          if (hit.name === "purchase") purchases7++;
        }
      }
    }
  }

  const topHost = top(hosts, 1)[0]?.name ?? null;
  return {
    views7,
    viewsPrev7,
    views28,
    daily: dayKeys.map((day) => ({ day, views: dailyViews.get(day) ?? 0, bots: dailyBots.get(day) ?? 0 })),
    topPages: top(pages, 10),
    sourceTypes,
    topSources: top(sources, 10).map((s) => ({ ...s, type: sourceType.get(s.name) ?? "referral" })),
    aiReferrals7,
    bots28,
    botsByName: top(bots, 12).map((b) => ({ ...b, type: botType.get(b.name) ?? "other", lastSeen: botLast.get(b.name) ?? 0 })),
    aiCrawlFiles: top(crawlFiles, 20).map((c) => {
      const [bot, file] = c.name.split("|");
      return { bot, file, count: c.count };
    }),
    events7: top(events7, 10),
    events28: top(events28, 10),
    revenue7,
    revenue28,
    purchases7,
    countries: top(countries, 6),
    devices: top(devices, 3),
    seenHost: topHost,
  };
}
