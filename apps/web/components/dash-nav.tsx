"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const GROUPS: Array<{ title: string | null; items: Array<{ slug: string; label: string; also?: string[] }> }> = [
  {
    title: "Measure",
    items: [
      { slug: "", label: "Overview" },
      { slug: "traffic", label: "Traffic", also: ["p"] },
    ],
  },
  {
    title: "Grow",
    items: [
      { slug: "launch", label: "Launch" },
      { slug: "community", label: "Community" },
      { slug: "content", label: "Content" },
      { slug: "ai", label: "AI visibility" },
    ],
  },
  { title: "Fix", items: [{ slug: "health", label: "Site health" }] },
  {
    title: null,
    items: [
      { slug: "note", label: "Monday note" },
      { slug: "settings", label: "Settings" },
    ],
  },
];

/** Sidebar on wide screens, a scrolling tab row on phones. */
export function DashNav({ base }: { base: string }) {
  const pathname = usePathname();
  const section = pathname.startsWith(base) ? pathname.slice(base.length).split("/")[1] ?? "" : "";
  return (
    <nav className="dash-nav" aria-label="Dashboard">
      {GROUPS.map((g, gi) => (
        <div key={gi} className="dash-nav-group">
          {g.title ? <div className="dash-nav-title">{g.title}</div> : <div className="dash-nav-rule" aria-hidden="true" />}
          {g.items.map((item) => {
            const active = item.slug === section || !!item.also?.includes(section);
            return (
              <Link key={item.slug} href={item.slug ? `${base}/${item.slug}` : base} aria-current={active ? "page" : undefined}>
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
