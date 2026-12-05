"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Re-fetches the page's server data every few seconds while setup is waiting for something
 * (the first visit, an audit that's running), so a step turns green without a manual reload.
 * Pauses while the tab is hidden and stops after `maxMinutes`.
 */
export function LiveRefresh({ everyMs = 5000, maxMinutes = 20 }: { everyMs?: number; maxMinutes?: number }) {
  const router = useRouter();
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => {
      if (Date.now() - started > maxMinutes * 60_000) return clearInterval(id);
      if (document.visibilityState === "visible") router.refresh();
    }, everyMs);
    return () => clearInterval(id);
  }, [router, everyMs, maxMinutes]);
  return null;
}

function relative(ts: number, now: number): string {
  const mins = Math.round((now - ts) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days}d ago` : "";
}

/**
 * A timestamp in the reader's own time zone: "5 Dec, 16:52 · 3 min ago". The server doesn't know
 * the time zone, so it renders the UTC time and the browser replaces it after loading.
 */
export function LocalTime({ ts }: { ts: number }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const show = () => {
      const d = new Date(ts);
      const day = d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
      const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
      const rel = relative(ts, Date.now());
      setText(`${day}, ${time}${rel ? ` · ${rel}` : ""}`);
    };
    show();
    const id = setInterval(show, 30_000);
    return () => clearInterval(id);
  }, [ts]);
  const iso = new Date(ts).toISOString();
  return (
    <time dateTime={iso} title={iso} suppressHydrationWarning>
      {text ?? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`}
    </time>
  );
}
