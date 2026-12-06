/**
 * The name a site is shown under. `gotmar init` registers a site with its package.json name
 * ("@acme/web", "vite-react-starter"), which is a folder name, not what the product is called.
 * Until the owner types a name in Settings, show the brand from the live site's title, else its
 * domain. The owner's own name always wins.
 */

interface Nameable {
  name: string;
  nameSet?: boolean;
  siteUrl?: string;
  lastAudit?: { finalUrl?: string; facts?: { title?: string | null } | null };
}

/** npm-style names: scoped, a path, or all lowercase with no spaces. Also the placeholder "My app". */
export function looksLikePackageName(name: string): boolean {
  const n = name.trim();
  return !n || n === "My app" || n.startsWith("@") || n.includes("/") || /^[a-z0-9._-]+$/.test(n);
}

/** "Gotmar: go-to-market for vibe-coded apps" -> "Gotmar". Null when the title has no short brand part. */
export function brandFromTitle(title: string | null | undefined): string | null {
  if (!title) return null;
  const parts = title
    .split(/\s+[|·•–—-]\s+|:\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;
  // The brand is the short end: "Brand: tagline" or "Tagline | Brand".
  const candidates = [parts[0], parts[parts.length - 1]].filter((p) => p.length >= 2 && p.length <= 30 && p.split(/\s+/).length <= 3);
  if (!candidates.length) return null;
  return candidates.sort((a, b) => a.length - b.length)[0];
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

export function siteLabel(site: Nameable): string {
  const name = (site.name ?? "").trim();
  if (site.nameSet && name) return name;
  if (name && !looksLikePackageName(name)) return name;
  return brandFromTitle(site.lastAudit?.facts?.title) ?? hostOf(site.siteUrl) ?? hostOf(site.lastAudit?.finalUrl) ?? (name || "My app");
}
