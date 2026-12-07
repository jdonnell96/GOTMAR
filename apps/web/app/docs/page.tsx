import type { Metadata } from "next";
import { LAUNCH_CHANNELS } from "@gotmar/audit";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";

export const metadata: Metadata = {
  title: "Docs",
  description: "Set up Gotmar in a Next.js app: one command, then your coding agent follows GOTMAR.md. CLI reference, what's tracked, the dashboard and the Monday note.",
  alternates: { canonical: "/docs" },
};

const CLI: Array<[string, string]> = [
  ["npx gotmar init", "Writes GOTMAR.md for your agent, points AGENTS.md, CLAUDE.md and Cursor rules at it, and creates your site key and private dashboard link. The first run opens your dashboard (--no-open skips that)."],
  ["npx gotmar login", "Optional. Signs the CLI in to your Gotmar account so init adds sites to it directly. Also: logout, whoami."],
  ["npx gotmar audit <url>", "SEO and AI-search audit of a live URL, as crawlers see it. --pages N crawls more pages; --prompt prints fixes for your agent."],
  ["npx gotmar ci", "Adds a GitHub Action that audits every Vercel preview and fails only on new critical problems."],
  ["npx gotmar launch", "Writes launch/LAUNCH.md: where to launch, a tracked link for each place, and copy for your agent to fill in."],
  ["npx gotmar indexnow", "Submits your sitemap's URLs to Bing, Yandex and other IndexNow engines. Run it after each deploy."],
  ["npx gotmar dashboard", "Prints your dashboard links."],
];

export default function Docs() {
  return (
    <main className="wrap prose">
      <h1>Docs</h1>
      <p className="lede">Gotmar sets up the go-to-market plumbing for a Next.js app: indexing, tracking, crawl files, audits and a launch plan.</p>

      <h2 id="start">Quick start</h2>
      <ol>
        <li>
          In your app&rsquo;s folder, run:
          <div className="cmd" style={{ margin: "10px 0" }}>
            <span className="prompt">$</span>
            <code>npx gotmar init</code>
            <CopyButton text="npx gotmar init" />
          </div>
          It opens your dashboard. Keep that tab open: each setup step gets a green check and a time as it happens.
        </li>
        <li>
          Tell your coding agent (Cursor, Claude Code, Copilot, Lovable…):
          <div className="cmd" style={{ margin: "10px 0" }}>
            <code>Set up Gotmar by following GOTMAR.md, then show me the human steps.</code>
            <CopyButton text="Set up Gotmar by following GOTMAR.md, then show me the human steps." />
          </div>
        </li>
        <li>
          Do the few steps only you can do (verify in Google Search Console, import into Bing). Your agent lists them when it finishes,
          with links. About five minutes.
        </li>
        <li>
          Deploy. Once the first visit arrives and Gotmar knows your address, it checks your site and sends your pages to Bing by
          itself (within a day), and the dashboard shows
          each one as done. Click <strong>Create free account</strong> on the dashboard to keep it with your other sites. No password
          to copy, no key to paste.
        </li>
      </ol>
      <p>Works with Next.js 14, 15 and 16 (App Router). The tracking line goes in <code>proxy.ts</code> on Next 16 and <code>middleware.ts</code> on 14 and 15.</p>

      <h2 id="agent">What your agent sets up</h2>
      <ul>
        <li>Server-side visit and crawler counting: one line in proxy.ts or middleware.ts.</li>
        <li>An optional tiny script for clicks, scroll depth and page-to-page flow. No cookies.</li>
        <li>A social preview image, so shared links look right.</li>
        <li>Title, description, canonical and social preview tags in the root layout.</li>
        <li>sitemap.xml, robots.txt (allowing AI search crawlers) and llms.txt.</li>
        <li>Structured data (JSON-LD) for the homepage.</li>
        <li>Sign-up events and, with Stripe, purchase amounts, so the dashboard can show them next to traffic.</li>
        <li>Your product profile, which fills in the dashboard&rsquo;s Community, Content and AI visibility pages.</li>
      </ul>

      <h2 id="cli">CLI</h2>
      <table className="table">
        <tbody>
          {CLI.map(([cmd, what]) => (
            <tr key={cmd}>
              <td style={{ whiteSpace: "nowrap" }}>
                <code>{cmd}</code>
              </td>
              <td>{what}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 id="tracking">What&rsquo;s tracked</h2>
      <p>
        Counts, not people. No cookie, no browser storage, no visitor or session ID, no IP address and no user agent is stored. For
        each page view: the path, the referring site, utm tags, country and device type. With the script: click text (emails and long
        numbers removed), scroll depth and page moves. Crawlers are counted by name. Details are in the{" "}
        <Link href="/privacy">privacy policy</Link>.
      </p>
      <p>
        Whether you need a consent banner depends on the laws that apply to you and your visitors. Gotmar doesn&rsquo;t store anything
        on the visitor&rsquo;s device, but check with your own adviser.
      </p>

      <h2 id="dashboard">The dashboard</h2>
      <ul>
        <li><strong>Overview:</strong> what&rsquo;s live (Google, Bing, AI assistants, tracking, site health, launch), your next step, and the week&rsquo;s numbers.</li>
        <li><strong>Traffic:</strong> where visitors come from and land, pages and clicks, click maps.</li>
        <li><strong>Launch:</strong> {LAUNCH_CHANNELS.length} launch channels and more free listings, each with a tracked link that turns green when it sends visitors.</li>
        <li><strong>Community:</strong> recent Hacker News threads about your problem, and searches for Reddit, X, LinkedIn, Bluesky and Indie Hackers.</li>
        <li><strong>Content:</strong> pages worth having, with prompts for your agent, and a weekly update drafted from your numbers.</li>
        <li><strong>AI visibility:</strong> your buyers&rsquo; questions with one-click links to ChatGPT, Perplexity and Claude, and a weekly log.</li>
        <li><strong>Site health:</strong> the audit, re-run every Monday and whenever you open a dashboard whose last check is a day old, with each fix written for your agent.</li>
      </ul>
      <p>
        Gotmar never posts, submits a listing or connects to any of your accounts. The one thing it sends for you is your sitemap&rsquo;s
        page list to IndexNow (Bing and others), which your site authorizes with its <code>gotmar-indexnow.txt</code> key file.
      </p>

      <h2 id="monday">The Monday note</h2>
      <p>
        Every Monday, sites in an account get an email: visits and where they came from, what changed in the weekly audit, and one next step.
        Turn it off in the dashboard&rsquo;s Settings or with the link in any email.
      </p>

      <h2 id="faq">Questions</h2>
      <h3>Does it slow my site down?</h3>
      <p>The visit is recorded after the response is sent, so pages aren&rsquo;t held up. The optional script is a few kilobytes and loads after the page.</p>
      <h3>Is my dashboard private?</h3>
      <p>
        Yes. It&rsquo;s either your private link (keep it secret, like a password) or your account. Once the site is in your account you
        can turn the private link off in Settings, so only you can open the dashboard.
        Dashboards are never indexed.
      </p>
      <h3>What does Pro add?</h3>
      <p>
        Keyword research, blog briefs and automatic AI-answer tracking, which cost us per use. It isn&rsquo;t open yet:{" "}
        <Link href="/pro">join the waitlist</Link>.
      </p>
    </main>
  );
}
