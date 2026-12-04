/**
 * Launch channels, shared by `gotmar launch` (writes launch/LAUNCH.md) and the dashboard's Launch section.
 * Tracked links use utm_source=<channel domain>, which the Gotmar tracker maps to the readable source
 * names listed in sourceNames, so the dashboard can tell which channels actually sent visitors.
 */

export interface LaunchChannel {
  id: string;
  name: string;
  /** Source names (as the tracker classifies visits) that count as this channel. */
  sourceNames: string[];
  /** Domain used as utm_source; null = don't tag (the referrer is enough, or tags are frowned upon). */
  source: string | null;
  url: string;
  when: string;
  fit: string;
  copy: string;
  aiOnly?: boolean;
  devOnly?: boolean;
}

// Links point at each site's home or documented submit page; check the current rules before posting.
export const LAUNCH_CHANNELS: LaunchChannel[] = [
  {
    id: "show-hn",
    name: "Show HN (Hacker News)",
    sourceNames: ["Hacker News"],
    source: null,
    url: "https://news.ycombinator.com/showhn.html",
    when: "Weekday morning US Eastern. Stay in the thread for the first 2-3 hours.",
    fit: "Things people can try right away, built by you. Technical audiences.",
    copy: "Title starting `Show HN:` (under 80 characters, no hype words) + a first comment: what it is, why you built it, how it works, what's next. Plain, honest, specific. Do not add tracking parameters to the URL.",
  },
  {
    id: "product-hunt",
    name: "Product Hunt",
    sourceNames: ["Product Hunt"],
    source: "producthunt.com",
    url: "https://www.producthunt.com/",
    when: "Launches run midnight to midnight Pacific; prepare the listing a week ahead.",
    fit: "Consumer and prosumer products, AI tools, dev tools.",
    copy: "Tagline (60 characters), description (260 characters), maker's first comment (story + what feedback you want), 3-5 gallery image captions.",
  },
  {
    id: "indie-hackers",
    name: "Indie Hackers",
    sourceNames: ["Indie Hackers"],
    source: "indiehackers.com",
    url: "https://www.indiehackers.com/",
    when: "Any time; post a build story rather than an ad.",
    fit: "Solo founders, bootstrapped SaaS.",
    copy: "A post titled with a lesson or number (e.g. 'I built X in 2 weeks with AI. Here's what worked'), 300-600 words, with the link once near the end.",
  },
  {
    id: "reddit",
    name: "Reddit",
    sourceNames: ["Reddit"],
    source: "reddit.com",
    url: "https://www.reddit.com/r/SideProject/",
    when: "Read each subreddit's rules first; many ban self-promotion outside set threads.",
    fit: "r/SideProject and the subreddit where your users already ask for this.",
    copy: "A genuinely useful post for the community (the problem, what you tried, what you built), not an ad. One subreddit at a time.",
  },
  {
    id: "betalist",
    name: "BetaList",
    sourceNames: ["BetaList"],
    source: "betalist.com",
    url: "https://betalist.com/",
    when: "Before or right after launch; there can be a queue.",
    fit: "Early-stage startups looking for first users.",
    copy: "One-line pitch + 2-3 sentence description + who it's for.",
  },
  {
    id: "alternativeto",
    name: "AlternativeTo",
    sourceNames: ["AlternativeTo"],
    source: "alternativeto.net",
    url: "https://alternativeto.net/",
    when: "Any time. List the product as an alternative to the 2-3 tools people compare you with.",
    fit: "Anything that replaces a known product.",
    copy: "Short description + the alternatives you list and why.",
  },
  {
    id: "saashub",
    name: "SaaSHub",
    sourceNames: ["SaaSHub"],
    source: "saashub.com",
    url: "https://www.saashub.com/",
    when: "Any time.",
    fit: "SaaS products.",
    copy: "Short and long description, category, competitors.",
  },
  {
    id: "uneed",
    name: "Uneed",
    sourceNames: ["Uneed"],
    source: "uneed.best",
    url: "https://www.uneed.best/",
    when: "Daily launch board; pick a date.",
    fit: "Tools and SaaS for makers.",
    copy: "Tagline + description + 3 key features.",
  },
  {
    id: "peerlist",
    name: "Peerlist Launchpad",
    sourceNames: ["Peerlist"],
    source: "peerlist.io",
    url: "https://peerlist.io/",
    when: "Weekly launchpad.",
    fit: "Products built by developers and designers.",
    copy: "Tagline + description + what's new.",
  },
  {
    id: "devhunt",
    name: "DevHunt",
    sourceNames: ["DevHunt"],
    source: "devhunt.org",
    url: "https://devhunt.org/",
    when: "Weekly.",
    fit: "Developer tools only.",
    copy: "Tagline + description.",
    devOnly: true,
  },
  {
    id: "taaft",
    name: "There's An AI For That",
    sourceNames: ["There's An AI For That"],
    source: "theresanaiforthat.com",
    url: "https://theresanaiforthat.com/",
    when: "Any time.",
    fit: "AI-powered products only.",
    copy: "Task the AI does (e.g. 'Invoice reminders'), short description.",
    aiOnly: true,
  },
  {
    id: "futurepedia",
    name: "Futurepedia",
    sourceNames: ["Futurepedia"],
    source: "futurepedia.io",
    url: "https://www.futurepedia.io/",
    when: "Any time.",
    fit: "AI-powered products only.",
    copy: "Short description, category, pricing model.",
    aiOnly: true,
  },
  {
    id: "own-posts",
    name: "Your own posts (X, LinkedIn, Bluesky, Threads)",
    sourceNames: ["X", "LinkedIn", "Bluesky", "Threads", "Facebook"],
    source: null,
    url: "",
    when: "Launch day, then a follow-up a week later with what you learned.",
    fit: "Your network. The referrer shows which network sent each visit.",
    copy: "One launch post per network, written for how people talk there (short on X/Bluesky, a story on LinkedIn). Include a screenshot or 20-second video.",
  },
];

/** The link to post on a channel: utm_source=<channel domain> where tagging is welcome. */
export function trackedLink(siteUrl: string, source: string | null): string {
  if (!source) return siteUrl;
  const u = new URL(siteUrl);
  u.searchParams.set("utm_source", source);
  u.searchParams.set("utm_medium", "launch");
  return u.toString();
}
