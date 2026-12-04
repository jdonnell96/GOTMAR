/**
 * Server-rendered Sankey (flow) diagram. Columns of nodes, bands between adjacent columns,
 * band thickness = count. One hue (the accent) for traffic that moves on; neutral gray for
 * traffic that went no further; muted for links off the site. Each band has a native
 * tooltip; the tables beside the chart are its table view.
 */
export interface SankeyNode {
  id: string;
  label: string;
  value: number;
  kind?: "source" | "page" | "out" | "none" | "focus";
}

export interface SankeyLink {
  from: string;
  to: string;
  value: number;
}

const W = 760;
const BAR = 10;
const LABEL_W = 190;
const PAD = 10;
const FONT = 12;

const trunc = (s: string, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function bandColor(kind: SankeyNode["kind"]): { fill: string; opacity: number } {
  if (kind === "none") return { fill: "var(--muted)", opacity: 0.18 };
  if (kind === "out") return { fill: "var(--muted)", opacity: 0.4 };
  return { fill: "var(--accent)", opacity: 0.3 };
}

export function Sankey({ columns, links, label }: { columns: SankeyNode[][]; links: SankeyLink[]; label: string }) {
  const visible = columns.map((col) => col.filter((n) => n.value > 0));
  const maxNodes = Math.max(1, ...visible.map((c) => c.length));
  const H = Math.max(160, maxNodes * 46);
  const top = 22; // room for middle-column labels
  const usable = H - top - 6;
  const scale = Math.min(
    ...visible.map((col) => {
      const total = col.reduce((a, n) => a + n.value, 0);
      return total ? (usable - PAD * (col.length - 1)) / total : Infinity;
    }),
  );
  const xs = visible.map((_, i) => (visible.length === 1 ? W / 2 : LABEL_W + (i * (W - 2 * LABEL_W - BAR)) / (visible.length - 1)));

  // Node rectangles, each column centred vertically.
  const pos = new Map<string, { x: number; y: number; h: number; col: number; node: SankeyNode; outY: number; inY: number }>();
  visible.forEach((col, ci) => {
    const heights = col.map((n) => Math.max(2, n.value * scale));
    const colH = heights.reduce((a, h) => a + h, 0) + PAD * (col.length - 1);
    let y = top + (usable - colH) / 2;
    col.forEach((n, i) => {
      pos.set(`${ci}:${n.id}`, { x: xs[ci], y, h: heights[i], col: ci, node: n, outY: y, inY: y });
      y += heights[i] + PAD;
    });
  });

  // Bands: stack in node order on both ends so they don't cross more than they must.
  const order = (ci: number, id: string) => visible[ci].findIndex((n) => n.id === id);
  const bands: Array<{ d: string; title: string; kind: SankeyNode["kind"] }> = [];
  for (let ci = 0; ci < visible.length - 1; ci++) {
    const colLinks = links
      .filter((l) => pos.has(`${ci}:${l.from}`) && pos.has(`${ci + 1}:${l.to}`) && l.value > 0)
      .sort((a, b) => order(ci, a.from) - order(ci, b.from) || order(ci + 1, a.to) - order(ci + 1, b.to));
    for (const l of colLinks) {
      const s = pos.get(`${ci}:${l.from}`)!;
      const t = pos.get(`${ci + 1}:${l.to}`)!;
      const h = Math.max(1, l.value * scale);
      const x1 = s.x + BAR;
      const x2 = t.x;
      const mx = (x1 + x2) / 2;
      const y1 = s.outY;
      const y2 = t.inY;
      s.outY += h;
      t.inY += h;
      bands.push({
        d: `M${x1},${y1}C${mx},${y1} ${mx},${y2} ${x2},${y2}L${x2},${y2 + h}C${mx},${y2 + h} ${mx},${y1 + h} ${x1},${y1 + h}Z`,
        title: `${s.node.label} → ${t.node.label}: ${l.value.toLocaleString("en-US")}`,
        kind: t.node.kind === "none" || t.node.kind === "out" ? t.node.kind : s.node.kind === "none" ? "none" : "page",
      });
    }
  }

  const last = visible.length - 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} className="sankey" style={{ display: "block", overflow: "visible" }}>
      <title>{label}</title>
      {bands.map((b, i) => {
        const c = bandColor(b.kind);
        return (
          <path key={i} d={b.d} fill={c.fill} fillOpacity={c.opacity} className="sankey-band">
            <title>{b.title}</title>
          </path>
        );
      })}
      {[...pos.values()].map(({ x, y, h, col, node }) => {
        const isFirst = col === 0;
        const isLast = col === last && last > 0;
        const tx = isFirst ? x - 8 : isLast ? x + BAR + 8 : x + BAR / 2;
        const ty = isFirst || isLast ? y + h / 2 : y - 8;
        const anchor = isFirst ? "end" : isLast ? "start" : "middle";
        const fill = node.kind === "focus" ? "var(--accent)" : node.kind === "none" ? "var(--muted)" : "var(--text)";
        return (
          <g key={`${col}:${node.id}`}>
            <rect x={x} y={y} width={BAR} height={h} rx={2} fill={fill} fillOpacity={node.kind === "none" ? 0.5 : 0.9}>
              <title>{`${node.label}: ${node.value.toLocaleString("en-US")}`}</title>
            </rect>
            <text x={tx} y={ty} dy={isFirst || isLast ? "0.35em" : 0} textAnchor={anchor} fontSize={FONT} fill="var(--text)">
              {trunc(node.label, isFirst || isLast ? 26 : 40)}
              <tspan fill="var(--muted)" dx={5}>
                {node.value.toLocaleString("en-US")}
              </tspan>
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Keep the top n items and fold the rest into one "Other" node. */
export function foldOther<T extends { name: string; count: number }>(rows: T[], n: number, otherName: string): Array<T | { name: string; count: number; other: true }> {
  if (rows.length <= n + 1) return rows;
  const rest = rows.slice(n).reduce((a, r) => a + r.count, 0);
  return [...rows.slice(0, n), { name: otherName, count: rest, other: true as const }];
}
