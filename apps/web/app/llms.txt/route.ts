import { gotmarLlmsTxt } from "@gotmar/next";

export const GET = gotmarLlmsTxt({
  name: "Gotmar",
  summary: "Go-to-market setup for vibe-coded apps: indexing, visitor tracking, SEO and AI-search visibility in one command, done by your coding agent.",
  details:
    "Run `npx gotmar init` in a Next.js project. It writes GOTMAR.md, step-by-step instructions your coding agent (Cursor, Claude Code, Copilot) follows to add server-side tracking, meta tags, sitemap, robots.txt, llms.txt, structured data and a blog. The owner then verifies the site in Google Search Console and Bing Webmaster Tools. The free plan covers tracking, audits and indexing. Pro (keyword research, blog briefs, AI-answer checks) is not available yet; there is a waitlist.",
  sections: [
    {
      title: "Key pages",
      links: [
        { title: "Home", url: "https://getgotmar.com/", note: "What Gotmar does and pricing" },
        { title: "Free audit", url: "https://getgotmar.com/audit", note: "See a site the way search and AI crawlers do" },
        { title: "Pro waitlist", url: "https://getgotmar.com/pro", note: "What Pro will add; join for first access" },
      ],
    },
    {
      title: "For agents",
      links: [{ title: "Audit API", url: "https://getgotmar.com/api/audit?url=example.com", note: "JSON report plus a fix prompt" }],
    },
  ],
});
