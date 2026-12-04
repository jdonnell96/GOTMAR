"use client";
/**
 * <GotmarScript />: aggregate click, scroll and in-app navigation counts.
 *
 * Privacy by construction: no cookie, no localStorage/sessionStorage, no visitor or
 * session ID, never reads form input values. Each message is "this happened on this
 * page", sent to /_gotmar on the site's own domain, where the gotmar() proxy relays it.
 *
 * Opened with ?gotmar_view=<token> (from the Gotmar dashboard), it records nothing and
 * instead draws the page's click counts over the real page.
 */
import { createElement, Fragment, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { RELAY_PATH } from "./relay-path.js";
import { cleanLabel } from "./label.js";

export { RELAY_PATH, cleanLabel };

const TRACKED = 'a[href],button,[role="button"],input[type="submit"],input[type="button"],summary,[data-gotmar]';
export interface ElementKey {
  /** a | button | input | other */
  tag: string;
  label: string;
  /** Internal destination path, or the external host for outbound links. */
  dest?: string;
  out?: boolean;
}

/** Same function for counting and for the overlay, so counts land on the right element. */
export function keyOf(el: Element): ElementKey | null {
  if (el.closest("[data-gotmar-ignore]")) return null;
  const named = el.getAttribute("data-gotmar");
  const tagName = el.tagName.toLowerCase();
  const tag = tagName === "a" || tagName === "button" || tagName === "input" ? tagName : "other";
  let label = named ?? "";
  if (!label) {
    const aria = el.getAttribute("aria-label");
    const input = tagName === "input" ? (el as HTMLInputElement).value : ""; // only submit/button inputs are tracked
    const img = el.querySelector("img[alt]")?.getAttribute("alt") ?? "";
    label = aria || input || (el as HTMLElement).innerText || el.textContent || img || el.getAttribute("title") || "";
  }
  label = cleanLabel(label);
  let dest: string | undefined;
  let out: boolean | undefined;
  if (tagName === "a") {
    try {
      const url = new URL((el as HTMLAnchorElement).href, location.href);
      if (url.origin === location.origin) dest = url.pathname;
      else if (/^https?:$/.test(url.protocol)) {
        dest = url.host;
        out = true;
      } else dest = url.protocol.replace(":", ""); // mailto, tel: the scheme only, never the address
    } catch {}
  }
  if (!label) label = dest ?? tag;
  return { tag, label, dest, out };
}

function send(payload: Record<string, unknown>): void {
  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon?.(RELAY_PATH, new Blob([body], { type: "text/plain" }))) return;
  } catch {}
  fetch(RELAY_PATH, { method: "POST", body, keepalive: true, headers: { "content-type": "text/plain" } }).catch(() => {});
}

function scrollDepth(): number {
  const doc = document.documentElement;
  const seen = window.scrollY + window.innerHeight;
  const total = Math.max(doc.scrollHeight, 1);
  const pct = Math.min(100, (seen / total) * 100);
  // Buckets keep it aggregate and comparable.
  return pct >= 99 ? 100 : pct >= 75 ? 75 : pct >= 50 ? 50 : pct >= 25 ? 25 : 0;
}

export function GotmarScript(): ReturnType<typeof createElement> {
  const pathname = usePathname();
  const prev = useRef<string | null>(null);
  const maxDepth = useRef(0);
  const reported = useRef(false); // one scroll report per page view
  const viewMode = useRef(false);

  // Clicks + scroll, set up once.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const token = params.get("gotmar_view");
    if (token) {
      viewMode.current = true;
      void drawOverlay(token, location.pathname);
      return;
    }
    const onClick = (e: MouseEvent) => {
      const target = (e.target as Element | null)?.closest?.(TRACKED);
      if (!target) return;
      const key = keyOf(target);
      if (!key) return;
      send({ t: "click", p: location.pathname, ...key });
    };
    const onScroll = () => {
      maxDepth.current = Math.max(maxDepth.current, scrollDepth());
    };
    const flushScroll = () => {
      if (document.visibilityState !== "hidden" || reported.current) return;
      send({ t: "scroll", p: location.pathname, d: Math.max(maxDepth.current, scrollDepth()) });
      reported.current = true;
    };
    document.addEventListener("click", onClick, { capture: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", flushScroll);
    onScroll();
    return () => {
      document.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", flushScroll);
    };
  }, []);

  // In-app navigations. The first page load is already counted by the proxy.
  useEffect(() => {
    if (viewMode.current || !pathname) return;
    const from = prev.current;
    prev.current = pathname;
    if (from === null || from === pathname) return;
    if (!reported.current) send({ t: "scroll", p: from, d: maxDepth.current });
    reported.current = false;
    maxDepth.current = 0;
    requestAnimationFrame(() => (maxDepth.current = scrollDepth()));
    send({ t: "nav", from, to: pathname });
  }, [pathname]);

  return createElement(Fragment);
}

// ---------------------------------------------------------------------------
// Click map overlay (dashboard "view on your site").

interface MapData {
  path: string;
  views: number;
  days: number;
  clicks: Array<{ tag: string; label: string; dest?: string; count: number }>;
  scroll: Record<string, number>; // "25" | "50" | "75" | "100" -> share of reports reaching it
}

const ACCENT = "#ff5b14";

async function drawOverlay(token: string, path: string): Promise<void> {
  history.replaceState(null, "", location.pathname + location.hash); // don't leave the token in the address bar
  let data: MapData;
  try {
    const res = await fetch(`${RELAY_PATH}?view=${encodeURIComponent(token)}&path=${encodeURIComponent(path)}`);
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
  } catch (err) {
    return panel(`Gotmar could not load the click map (${(err as Error).message}). Open it again from your dashboard.`);
  }

  const layer = document.createElement("div");
  layer.setAttribute("data-gotmar-ignore", "");
  layer.style.cssText = "position:absolute;left:0;top:0;width:100%;pointer-events:none;z-index:2147483646;";
  document.body.appendChild(layer);

  const max = Math.max(1, ...data.clicks.map((c) => c.count));
  const byKey = new Map(data.clicks.map((c) => [`${c.tag}|${c.label}|${c.dest ?? ""}`, c]));

  let present = new Set<string>();
  const render = () => {
    layer.innerHTML = "";
    present = new Set<string>();
    layer.style.height = `${document.documentElement.scrollHeight}px`;
    const used = new Set<string>();
    for (const el of Array.from(document.querySelectorAll(TRACKED))) {
      const key = keyOf(el);
      if (!key) continue;
      const id = `${key.tag}|${key.label}|${key.dest ?? ""}`;
      present.add(id);
      const hit = byKey.get(id);
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const top = rect.top + window.scrollY;
      const left = rect.left + window.scrollX;
      const box = document.createElement("div");
      const share = hit ? hit.count / max : 0;
      box.style.cssText = `position:absolute;top:${top - 3}px;left:${left - 3}px;width:${rect.width + 6}px;height:${rect.height + 6}px;border-radius:8px;` +
        (hit
          ? `outline:2px solid ${ACCENT};background:rgba(255,91,20,${0.08 + share * 0.32});`
          : "outline:1px dashed rgba(120,120,120,.55);");
      layer.appendChild(box);
      if (!hit || used.has(id)) continue; // same button twice on a page: badge the first
      used.add(id);
      const pct = data.views ? Math.round((hit.count / data.views) * 100) : 0;
      const badge = document.createElement("div");
      badge.textContent = `${hit.count} · ${pct}%`;
      badge.title = `${hit.count} clicks on "${hit.label}" in ${data.days} days (${pct}% of page views)`;
      badge.style.cssText = `position:absolute;top:${top - 14}px;left:${left + rect.width - 8}px;transform:translateX(-50%);background:${ACCENT};color:#fff;` +
        "font:600 11px/1 system-ui,sans-serif;padding:4px 6px;border-radius:999px;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.25);";
      layer.appendChild(badge);
    }
    // Scroll-reach lines.
    const height = document.documentElement.scrollHeight;
    for (const d of ["25", "50", "75"]) {
      const share = data.scroll[d];
      if (share === undefined) continue;
      const line = document.createElement("div");
      line.style.cssText = `position:absolute;left:0;right:0;top:${(height * Number(d)) / 100}px;border-top:1px dashed rgba(120,120,120,.7);`;
      const tag = document.createElement("span");
      tag.textContent = `${Math.round(share * 100)}% of visitors scrolled this far`;
      tag.style.cssText = "position:absolute;right:8px;top:-10px;background:#222;color:#fff;font:500 11px/1 system-ui,sans-serif;padding:4px 6px;border-radius:4px;";
      line.appendChild(tag);
      layer.appendChild(line);
    }
  };
  render();
  window.addEventListener("resize", render);
  setTimeout(render, 600); // after fonts/images settle

  const unmatched = data.clicks.filter((c) => !present.has(`${c.tag}|${c.label}|${c.dest ?? ""}`));
  panel(
    `Gotmar click map · ${data.path} · ${data.views} page views in ${data.days} days. Counts are totals, not people.` +
      (unmatched.length ? ` ${unmatched.length} clicked element${unmatched.length === 1 ? " is" : "s are"} not on the page right now (menus, changed text).` : ""),
  );
}

function panel(text: string): void {
  const el = document.createElement("div");
  el.setAttribute("data-gotmar-ignore", "");
  el.textContent = text;
  el.style.cssText = "position:fixed;left:12px;bottom:12px;max-width:420px;z-index:2147483647;background:#191919;color:#fff;" +
    "font:500 13px/1.4 system-ui,sans-serif;padding:10px 12px;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.3);";
  document.body.appendChild(el);
}
