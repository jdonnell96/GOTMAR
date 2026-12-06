/**
 * Classification of crawlers and traffic sources. Pure functions, no Next.js imports,
 * so they run in Edge and Node runtimes and are easy to test.
 */

export type BotType = "ai-training" | "ai-search" | "ai-user" | "search" | "seo-tool" | "social" | "other";

export interface BotInfo {
  name: string;
  type: BotType;
}

// Order matters: more specific tokens first.
const BOTS: Array<[RegExp, string, BotType]> = [
  [/OAI-SearchBot/i, "OAI-SearchBot (ChatGPT search)", "ai-search"],
  [/ChatGPT-User/i, "ChatGPT-User (ChatGPT browsing)", "ai-user"],
  [/GPTBot/i, "GPTBot (OpenAI training)", "ai-training"],
  [/Claude-SearchBot/i, "Claude-SearchBot (Claude search)", "ai-search"],
  [/Claude-User/i, "Claude-User (Claude browsing)", "ai-user"],
  [/ClaudeBot|anthropic-ai/i, "ClaudeBot (Anthropic training)", "ai-training"],
  [/Perplexity-User/i, "Perplexity-User (Perplexity browsing)", "ai-user"],
  [/PerplexityBot/i, "PerplexityBot (Perplexity search)", "ai-search"],
  [/Google-CloudVertexBot/i, "Google-CloudVertexBot", "ai-user"],
  [/Gemini-Deep-Research/i, "Gemini Deep Research", "ai-user"],
  [/MistralAI-User/i, "MistralAI-User (Le Chat)", "ai-user"],
  [/DuckAssistBot/i, "DuckAssistBot (DuckDuckGo AI)", "ai-search"],
  [/meta-externalagent|meta-externalfetcher/i, "Meta AI", "ai-training"],
  [/Bytespider/i, "Bytespider (ByteDance)", "ai-training"],
  [/CCBot/i, "CCBot (Common Crawl)", "ai-training"],
  [/Amazonbot/i, "Amazonbot", "ai-training"],
  [/Applebot/i, "Applebot (Siri/Spotlight)", "search"],
  [/cohere-ai|cohere-training/i, "Cohere", "ai-training"],
  [/YouBot/i, "YouBot (You.com)", "ai-search"],
  [/Googlebot|Google-InspectionTool|GoogleOther/i, "Googlebot", "search"],
  [/bingbot|BingPreview/i, "Bingbot", "search"],
  [/DuckDuckBot/i, "DuckDuckBot", "search"],
  [/YandexBot/i, "YandexBot", "search"],
  [/Baiduspider/i, "Baiduspider", "search"],
  [/AhrefsBot|SemrushBot|MJ12bot|DotBot|rogerbot|Screaming Frog/i, "SEO tool", "seo-tool"],
  [/facebookexternalhit|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|WhatsApp|redditbot|Embedly/i, "Link preview", "social"],
  [/GotmarAudit|GotmarBot/i, "Gotmar audit", "other"],
  [/bot\b|crawler|spider|crawling|headless|python-requests|curl\/|wget|httpclient|axios|node-fetch|undici|go-http-client/i, "Other bot", "other"],
];

export function classifyBot(userAgent: string | null | undefined): BotInfo | null {
  if (!userAgent) return { name: "No user agent", type: "other" };
  for (const [re, name, type] of BOTS) if (re.test(userAgent)) return { name, type };
  return null;
}

export type SourceType = "ai" | "search" | "social" | "referral" | "campaign";

export interface SourceInfo {
  type: SourceType;
  name: string;
}

const SOURCES: Array<[RegExp, string, SourceType]> = [
  [/(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$/, "ChatGPT", "ai"],
  [/(^|\.)perplexity\.ai$/, "Perplexity", "ai"],
  [/(^|\.)claude\.ai$/, "Claude", "ai"],
  [/(^|\.)gemini\.google\.com$|(^|\.)bard\.google\.com$/, "Gemini", "ai"],
  [/(^|\.)copilot\.microsoft\.com$/, "Copilot", "ai"],
  [/(^|\.)you\.com$/, "You.com", "ai"],
  [/(^|\.)phind\.com$/, "Phind", "ai"],
  [/(^|\.)chat\.deepseek\.com$/, "DeepSeek", "ai"],
  [/(^|\.)meta\.ai$/, "Meta AI", "ai"],
  [/(^|\.)grok\.com$/, "Grok", "ai"],
  [/(^|\.)google\.[a-z.]+$/, "Google", "search"],
  [/(^|\.)bing\.com$/, "Bing", "search"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo", "search"],
  [/(^|\.)search\.yahoo\.com$|(^|\.)yahoo\.com$/, "Yahoo", "search"],
  [/(^|\.)ecosia\.org$/, "Ecosia", "search"],
  [/(^|\.)search\.brave\.com$/, "Brave Search", "search"],
  [/(^|\.)yandex\.[a-z]+$/, "Yandex", "search"],
  [/(^|\.)baidu\.com$/, "Baidu", "search"],
  [/(^|\.)news\.ycombinator\.com$/, "Hacker News", "social"],
  [/(^|\.)reddit\.com$/, "Reddit", "social"],
  [/(^|\.)x\.com$|(^|\.)twitter\.com$|^t\.co$/, "X", "social"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, "LinkedIn", "social"],
  [/(^|\.)facebook\.com$|^fb\.me$/, "Facebook", "social"],
  [/(^|\.)instagram\.com$/, "Instagram", "social"],
  [/(^|\.)threads\.net$/, "Threads", "social"],
  [/(^|\.)bsky\.app$/, "Bluesky", "social"],
  [/(^|\.)youtube\.com$|^youtu\.be$/, "YouTube", "social"],
  [/(^|\.)tiktok\.com$/, "TikTok", "social"],
  [/(^|\.)producthunt\.com$/, "Product Hunt", "social"],
  [/(^|\.)indiehackers\.com$/, "Indie Hackers", "social"],
  [/(^|\.)github\.com$/, "GitHub", "referral"],
  // Launch directories (see `gotmar launch`).
  [/(^|\.)betalist\.com$/, "BetaList", "referral"],
  [/(^|\.)alternativeto\.net$/, "AlternativeTo", "referral"],
  [/(^|\.)saashub\.com$/, "SaaSHub", "referral"],
  [/(^|\.)uneed\.best$/, "Uneed", "referral"],
  [/(^|\.)peerlist\.io$/, "Peerlist", "social"],
  [/(^|\.)devhunt\.org$/, "DevHunt", "referral"],
  [/(^|\.)theresanaiforthat\.com$/, "There's An AI For That", "referral"],
  [/(^|\.)futurepedia\.io$/, "Futurepedia", "referral"],
  // Review sites (dashboard Launch page, "Review sites").
  [/(^|\.)g2\.com$/, "G2", "referral"],
  [/(^|\.)capterra\.[a-z.]+$/, "Capterra", "referral"],
];

/** Classify where a visit came from, using utm_source first, then the referrer host. */
export function classifySource(referrerHost: string | null, utmSource: string | null, ownHost: string): SourceInfo | null {
  if (utmSource) {
    const s = utmSource.toLowerCase();
    // ChatGPT adds utm_source=chatgpt.com to links in answers.
    for (const [re, name, type] of SOURCES) if (re.test(s)) return { name, type };
    if (/chatgpt|openai/.test(s)) return { name: "ChatGPT", type: "ai" };
    if (/perplexity/.test(s)) return { name: "Perplexity", type: "ai" };
    return { name: utmSource, type: "campaign" };
  }
  if (!referrerHost) return null;
  const host = referrerHost.toLowerCase().replace(/^www\./, "");
  const own = ownHost.toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
  // Internal navigation, including the site's own subdomains (a sign-in page on accounts.example.com).
  if (host === own || host.endsWith(`.${own}`) || own.endsWith(`.${host}`)) return null;
  for (const [re, name, type] of SOURCES) if (re.test(host)) return { name, type };
  return { name: host, type: "referral" };
}

export function deviceFromUa(ua: string | null): "mobile" | "tablet" | "desktop" {
  if (!ua) return "desktop";
  if (/iPad|Tablet/i.test(ua)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "mobile";
  return "desktop";
}
