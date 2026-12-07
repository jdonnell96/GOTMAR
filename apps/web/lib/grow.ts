/**
 * The free "Grow" pages: what a scrappy founder does by hand for GTM, made into checklists with
 * links, copyable prompts for their agent, and green results once visits show up.
 *
 * Everything here is free to run: no paid APIs, no accounts connected, nothing posted for the owner.
 * The one network call is Hacker News search (hn.algolia.com, public and free).
 */
import { createHash } from "node:crypto";
import { slugify } from "./dashboard";
import type { Site, SiteProfile } from "./store";

const enc = encodeURIComponent;

// ---------------------------------------------------------------- Community

export interface SearchTerm {
  term: string;
  why: "name" | "problem" | "competitor";
}

/** What to search communities for: the product's name, the problems it solves, competitor names. */
export function communityTerms(site: Site): SearchTerm[] {
  const p = site.profile ?? {};
  const out: SearchTerm[] = [];
  if (site.name && site.name !== "My app") out.push({ term: site.name, why: "name" });
  for (const k of (p.keywords ?? []).slice(0, 5)) out.push({ term: k, why: "problem" });
  for (const c of (p.competitors ?? []).slice(0, 3)) out.push({ term: `${c} alternative`, why: "competitor" });
  return out;
}

export function communitySearchLinks(term: string): Array<{ name: string; url: string }> {
  return [
    { name: "Reddit", url: `https://www.reddit.com/search/?q=${enc(term)}&sort=new` },
    { name: "Hacker News", url: `https://hn.algolia.com/?q=${enc(term)}&sort=byDate&type=all` },
    { name: "X", url: `https://x.com/search?q=${enc(term)}&f=live` },
    { name: "LinkedIn", url: `https://www.linkedin.com/search/results/content/?keywords=${enc(term)}&sortBy=%22date_posted%22` },
    { name: "Bluesky", url: `https://bsky.app/search?q=${enc(term)}` },
    { name: "Indie Hackers", url: `https://www.google.com/search?q=${enc(`site:indiehackers.com ${term}`)}&tbs=qdr:m` },
  ];
}

/** Link to drop in a helpful reply, tagged so its visits show up under that community. */
export function communityLink(siteUrl: string, source: string): string {
  const u = new URL(siteUrl);
  u.searchParams.set("utm_source", source);
  u.searchParams.set("utm_medium", "community");
  return u.toString();
}

export const COMMUNITY_SOURCES = [
  { name: "Reddit", source: "reddit.com" },
  { name: "Hacker News", source: "news.ycombinator.com" },
  { name: "Indie Hackers", source: "indiehackers.com" },
  { name: "X", source: "x.com" },
  { name: "LinkedIn", source: "linkedin.com" },
  { name: "Bluesky", source: "bsky.app" },
];

export interface HnMention {
  id: string;
  kind: "story" | "comment";
  title: string;
  text: string;
  author: string;
  createdAt: string;
  points: number | null;
  comments: number | null;
  url: string;
  term: string;
}

function plainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&#x2F;/g, "/")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Recent Hacker News stories and comments matching the terms (last 30 days), via the free public
 * Algolia HN API. Cached for an hour; returns null when the API can't be reached.
 */
export async function hnMentions(terms: string[], now = Date.now()): Promise<HnMention[] | null> {
  if (!terms.length) return [];
  // Round to the day so the URL (and the cache entry) is stable for a day.
  const since = Math.floor((now - 30 * 864e5) / 864e5) * 86400;
  try {
    const lists = await Promise.all(
      terms.slice(0, 4).map(async (term) => {
        const url = `https://hn.algolia.com/api/v1/search_by_date?query=${enc(`"${term}"`)}&tags=(story,comment)&hitsPerPage=8&numericFilters=${enc(`created_at_i>${since}`)}`;
        const res = await fetch(url, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(5000) });
        if (!res.ok) throw new Error(`HN search ${res.status}`);
        const json = (await res.json()) as { hits?: Array<Record<string, unknown>> };
        return (json.hits ?? []).map((h): HnMention => {
          const isComment = Array.isArray(h._tags) && (h._tags as string[]).includes("comment");
          return {
            id: String(h.objectID),
            kind: isComment ? "comment" : "story",
            title: plainText(String((isComment ? h.story_title : h.title) ?? "")),
            text: plainText(String((isComment ? h.comment_text : h.story_text) ?? "")).slice(0, 220),
            author: String(h.author ?? ""),
            createdAt: String(h.created_at ?? ""),
            points: typeof h.points === "number" ? h.points : null,
            comments: typeof h.num_comments === "number" ? h.num_comments : null,
            url: `https://news.ycombinator.com/item?id=${enc(String(h.objectID))}`,
            term,
          };
        });
      }),
    );
    const seen = new Set<string>();
    // The monthly job threads match almost any keyword and are never a place to pitch.
    const jobThread = /^Ask HN: (Who is hiring|Who wants to be hired|Freelancer\? Seeking freelancer)/i;
    return lists
      .flat()
      .filter((m) => !jobThread.test(m.title))
      .filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 15);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- AI visibility

export interface AiPrompt {
  id: string;
  text: string;
  kind: "category" | "competitor" | "question" | "brand";
}

const promptId = (text: string) => createHash("sha256").update(text.toLowerCase()).digest("hex").slice(0, 10);

/** Questions a buyer would ask an AI assistant, built from the profile. At most 10. */
export function aiPrompts(site: Site): AiPrompt[] {
  const p: SiteProfile = site.profile ?? {};
  const out: AiPrompt[] = [];
  const add = (text: string, kind: AiPrompt["kind"]) => {
    const t = text.replace(/\s+/g, " ").trim();
    if (t && !out.some((o) => o.text.toLowerCase() === t.toLowerCase())) out.push({ id: promptId(t), text: t, kind });
  };
  if (p.category) add(p.audience ? `What's the best ${p.category} for ${p.audience}?` : `What's the best ${p.category}?`, "category");
  for (const c of (p.competitors ?? []).slice(0, 3)) add(`What are the best alternatives to ${c}?`, "competitor");
  for (const q of p.questions ?? []) add(q, "question");
  if (site.name && site.name !== "My app") add(`What is ${site.name}${p.category ? `, the ${p.category}` : ""}? Is it any good?`, "brand");
  return out.slice(0, 10);
}

export const AI_ENGINES: Array<{ name: string; url: (q: string) => string | null; home: string }> = [
  { name: "ChatGPT", url: (q) => `https://chatgpt.com/?q=${enc(q)}`, home: "https://chatgpt.com/" },
  { name: "Perplexity", url: (q) => `https://www.perplexity.ai/search?q=${enc(q)}`, home: "https://www.perplexity.ai/" },
  { name: "Claude", url: (q) => `https://claude.ai/new?q=${enc(q)}`, home: "https://claude.ai/new" },
  { name: "Gemini", url: () => null, home: "https://gemini.google.com/app" },
];

// ---------------------------------------------------------------- Listings (Launch page, beyond launch day)

export interface Listing {
  id: string;
  group: "Showcases for your stack" | "Review sites" | "Lists and newsletters" | "Alternatives pages";
  name: string;
  url: string;
  what: string;
  /** Rules change, or we couldn't confirm the submission route ourselves. */
  check?: string;
  /** Source names (from classifySource) that mean this listing sent visits. */
  sourceNames?: string[];
}

export function listings(site: Site): Listing[] {
  const p = site.profile ?? {};
  const category = p.category ?? "saas";
  const out: Listing[] = [
    {
      id: "made-with-supabase",
      group: "Showcases for your stack",
      name: "Made with Supabase",
      url: "https://github.com/zernonia/madewithsupabase",
      what: "Community-run gallery of apps built on Supabase. If you use Supabase, add yours.",
      check: "Community project: read its README for how projects are added today.",
    },
    {
      id: "lovable-launched",
      group: "Showcases for your stack",
      name: "Launched (Lovable)",
      url: "https://launched.lovable.app/",
      what: "Gallery of apps built with Lovable. If you built with Lovable, submit it.",
      check: "We couldn't confirm this from Lovable's own docs. Check it's still open.",
    },
    {
      id: "g2",
      group: "Review sites",
      name: "G2 (free profile)",
      url: "https://sell.g2.com/create-free-profile",
      what: "Free seller profile where customers can review you. Best for B2B software.",
      check: "G2 checks the product and that you work there, which can take several days.",
      sourceNames: ["G2"],
    },
    {
      id: "capterra",
      group: "Review sites",
      name: "Capterra (free listing)",
      url: "https://www.capterra.com/vendors/",
      what: "Free listing for packaged business software, reviewed by hand before it goes live.",
      check: "Packaged software only. The vendor sign-up may now go through G2 or Gartner.",
      sourceNames: ["Capterra"],
    },
    {
      id: "awesome-lists",
      group: "Lists and newsletters",
      name: `GitHub "awesome" lists for ${category}`,
      url: `https://github.com/search?q=${enc(`awesome ${category}`)}&type=repositories&s=stars&o=desc`,
      what: "Curated lists that take pull requests. Add one line in the list's format, only where you genuinely fit.",
      check: "Follow each list's CONTRIBUTING rules; many only accept open-source or free tools.",
      // No sourceNames: any GitHub referral (your own repo, an issue) would tick it. Tick it by hand.
    },
    {
      id: "newsletters",
      group: "Lists and newsletters",
      name: `Newsletters about ${category}`,
      url: `https://www.google.com/search?q=${enc(`${category} newsletter submit a tool`)}`,
      what: "Niche newsletters often feature reader-submitted tools for free. Pitch one line on why their readers care.",
    },
  ];
  for (const c of (p.competitors ?? []).slice(0, 3)) {
    out.push({
      id: `alt-${slugify(c)}`,
      group: "Alternatives pages",
      name: `AlternativeTo: alternatives to ${c}`,
      url: `https://alternativeto.net/browse/search/?q=${enc(c)}`,
      what: `People looking to leave ${c} browse its alternatives page. Suggest your app there.`,
      sourceNames: ["AlternativeTo"],
    });
  }
  return out;
}

// ---------------------------------------------------------------- Content

export interface PageIdea {
  id: string;
  path: string;
  title: string;
  why: string;
  prompt: string;
}

const AGENT_RULES =
  "Use only facts you can check (our own features and pricing, and the competitor's public pages); no made-up numbers or quotes. Add the page to the sitemap, give it a unique title and meta description, and link to it from at least one existing page.";

export function pageIdeas(site: Site): PageIdea[] {
  const p = site.profile ?? {};
  const name = site.name && site.name !== "My app" ? site.name : "our app";
  const out: PageIdea[] = [];
  for (const c of (p.competitors ?? []).slice(0, 3)) {
    const s = slugify(c);
    out.push({
      id: `compare-${s}`,
      path: `/compare/${s}`,
      title: `${name} vs ${c}`,
      why: `People comparing you with ${c} search for exactly this, and AI assistants quote comparison pages.`,
      prompt: `Create a page at /compare/${s} titled "${name} vs ${c}". Open with who each one is best for in two sentences, then a feature and pricing table, then an honest "choose ${c} if…" section. ${AGENT_RULES}`,
    });
    out.push({
      id: `alternatives-${s}`,
      path: `/alternatives/${s}`,
      title: `${c} alternatives`,
      why: `Someone searching "${c} alternatives" is already shopping.`,
      prompt: `Create a page at /alternatives/${s} titled "The best ${c} alternatives". List ${name} plus 3–5 real alternatives with one honest paragraph each and who it suits. ${AGENT_RULES}`,
    });
  }
  if (p.audience) {
    const s = slugify(p.audience);
    out.push({
      id: `for-${s}`,
      path: `/for/${s}`,
      title: `${name} for ${p.audience}`,
      why: `A page that speaks to ${p.audience} in their words, for searches and for links you share in their communities.`,
      prompt: `Create a page at /for/${s} for ${p.audience}: their problem in their words, how ${name} solves it step by step, and one call to action. ${AGENT_RULES}`,
    });
  }
  if (p.questions?.length) {
    out.push({
      id: "faq",
      path: "/faq",
      title: "FAQ: your buyers' questions",
      why: "Short, direct answers are what AI assistants and Google's answer boxes lift.",
      prompt: `Create /faq answering these questions in 2–4 sentences each, with FAQPage JSON-LD: ${p.questions.map((q) => `"${q}"`).join("; ")}. ${AGENT_RULES}`,
    });
  }
  out.push({
    id: "changelog",
    path: "/changelog",
    title: "Changelog",
    why: "Shows the product is alive, gives search engines fresh pages, and is your weekly update post.",
    prompt: `Create /changelog with one dated entry per week (newest first), written for customers, not developers. Start from the git history of the last 4 weeks. ${AGENT_RULES}`,
  });
  return out;
}

export interface ShareLoop {
  id: string;
  title: string;
  what: string;
  /** utm_source that means it's working; null when it's judged from the audit. */
  source: string | null;
  prompt: string;
}

export const SHARE_LOOPS: ShareLoop[] = [
  {
    id: "og-image",
    title: "Link previews",
    what: "Every link to your site on X, LinkedIn, Slack or iMessage shows an image and title, not a bare URL.",
    source: null,
    prompt:
      "Add Open Graph and Twitter card tags to every public page: og:title, og:description, og:image (1200×630) and twitter:card=summary_large_image. Generate the image per page with the framework's OG image support if it has one.",
  },
  {
    id: "share",
    title: "Share after the win",
    what: "A share button at the moment users get value (report ready, page published), with your link tagged.",
    source: "share",
    prompt:
      "Find the moment in the app where the user gets the result they came for, and add a Share button there (copy link, X, LinkedIn). Links to our site from it must carry ?utm_source=share.",
  },
  {
    id: "badge",
    title: "“Made with” badge",
    what: "If users publish things with your app (pages, forms, reports), a small removable badge links back to you.",
    source: "badge",
    prompt:
      'If our users publish anything public with the app, add a small "Made with <app name>" badge to it that links to our site with ?utm_source=badge. Let paying users turn it off.',
  },
  {
    id: "invite",
    title: "Invite a teammate",
    what: "An invite link inside the app, so one user brings the next.",
    source: "invite",
    prompt:
      "Add an \"Invite a teammate\" action in the app's settings or sidebar. The invite link goes to our sign-up page with ?utm_source=invite.",
  },
];
