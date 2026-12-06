# Gotmar

Go-to-market for vibe-coded apps. Clerk made auth one line; Gotmar does the same for getting found:
indexing, visitor tracking, SEO and AI-search setup. Launching free; keyword research and blog briefs
come later on Pro, which has a waitlist.

**How it works for a user**

1. `npx gotmar init` writes `GOTMAR.md` (step-by-step instructions for their coding agent), points
   `AGENTS.md`, `CLAUDE.md` and Cursor rules at it, creates a site key and a private dashboard link, and
   opens that dashboard. Its setup checklist shows one step at a time; each finished step gets a green
   check and a time. **Create free account** on the dashboard adds the site to an account in one go
   (`npx gotmar login` before `init` does the same from the terminal).
2. They tell their agent: *"Set up Gotmar by following GOTMAR.md."* The agent adds one line of tracking
   (`proxy.ts`), metadata, sitemap, robots.txt, llms.txt, structured data, an IndexNow key file and a blog.
3. They click the links only they can: Google Search Console, then Bing Webmaster Tools.
   Gotmar never connects to their Google account.

## What's in the repo

| Path | What it is |
|---|---|
| `packages/cli` | `gotmar` CLI: `init`, `audit`, `indexnow`, `research` (Pro, waitlist), `dashboard`. `templates/GOTMAR.md` is the core of the product. |
| `packages/next` | `@gotmar/next`: `gotmar()` proxy wrapper (server-side tracking, no script/cookie/IP), `gotmarEvent()`, and `gotmarSitemap`, `gotmarRobots`, `gotmarLlmsTxt`, `gotmarIndexNowKey`, `gotmarJsonLd` helpers. |
| `packages/audit` | `@gotmar/audit`: SEO + AI-search audit of raw HTML (what crawlers see), with every fix written as an agent instruction. |
| `apps/web` | getgotmar.com: landing page, free `/audit`, Pro waitlist `/pro`, `/docs`, `/privacy`, `/terms`, private dashboard `/d/<key>`, and the APIs (`/api/collect`, `/api/sites`, `/api/audit`, `/api/research`, `/api/waitlist`, `/api/cron/weekly`, `/api/unsubscribe`, `/api/health`). |
| `examples/demo` | "Tidy Invoice", a sample app set up by following GOTMAR.md. Used for the end-to-end test. |
| `scripts/server-test.mjs` | Storage (file store and Postgres via in-process PGlite), SSRF guard, collector limits and email rendering. |
| `scripts/smoke-test.mjs` | Unit checks, plus `--live` traffic, accounts, weekly email and unsubscribe tests against the running demo + collector. |

## Run it locally

```powershell
npm install
npm run build:packages
npm run dev:web        # getgotmar.com on http://localhost:3000
npm run dev:demo       # demo app on http://localhost:3001
npm test               # server tests, then unit checks + crawl/CI/launch/init against local fixture sites (no servers needed)
npm run test:server    # storage on files and on Postgres (PGlite), SSRF guard, limits, email
npm test -- --live     # also sends simulated people, crawlers and Stripe purchases to the demo
node packages/cli/dist/index.js audit https://any-site.com --pages 25
```

## CLI

| Command | What it does |
|---|---|
| `gotmar login` / `logout` / `whoami` | Device-code sign-in (like `gh auth login`): prints a link and a code, the person approves it while signed in to getgotmar.com, the CLI stores a token in `~/.gotmar/credentials.json`. `logout` revokes it on the server. |
| `gotmar init` | Writes GOTMAR.md for the coding agent (adds a Clerk sign-up step and a Stripe revenue step when it detects them), points AGENTS.md / CLAUDE.md / Cursor rules at it, registers the site. |
| `gotmar audit <url>` | SEO + AI-search audit. `--pages N` also crawls N sitemap pages and their internal links (broken pages, noindex, duplicate titles, canonicals pointing elsewhere, broken links, pages missing from the sitemap). |
| `gotmar audit <preview> --preview --against <prod> --fail-on critical` | CI mode: ignores Vercel's preview-only `X-Robots-Tag`, compares with production, and exits 1 only on **new** issues. Fails too if the preview can't be audited at all. Writes a GitHub job summary. |
| `gotmar ci` | Adds `.github/workflows/gotmar-check.yml`, which runs the line above on every Vercel preview deployment (`deployment_status`). Needs the `VERCEL_AUTOMATION_BYPASS_SECRET` repo secret. |
| `gotmar launch` | Writes `launch/LAUNCH.md`: pre-launch checklist, 13 channels (Show HN, Product Hunt, directories, Reddit) with rules links and a UTM-tracked link each, and placeholders the agent fills. Never overwrites without `--force`; never posts. |
| `gotmar indexnow` | Submits sitemap URLs to IndexNow engines. |
| `gotmar research` | Pro, not open yet: prints the waitlist link. Internal Pro keys get a labelled sample brief. |
| `gotmar dashboard` | Prints the dashboard links: `/d/<site key>` when signed in, and the private link from `.env.local`. |

## Accounts and login

Sign-in uses **Clerk** in production (we use it ourselves, like our users do). Set
`CLERK_SECRET_KEY` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in `apps/web`, and in the Clerk dashboard set
the sign-in URL to `/sign-in` and sign-up to `/sign-up`. Without keys:
- **`next dev`** uses a local email-only sign-in (no password) so the whole account flow runs and is
  tested without creating a Clerk application. Clerk's "keyless" mode is never triggered: the provider
  only renders when keys are set.
- **a production build** (`next start`, Vercel) has sign-in turned off; private links still work.

How sites belong to accounts:
- `gotmar init` after `gotmar login` registers the site under that account. Its dashboard is then
  `/d/<site key>`, which only the owner can open (anyone else gets the same 404 as a missing site).
- A site set up before signing in keeps working through its private link `/d/<dashboard key>`. Signed
  out, **Create free account** or **Sign in** there adds it to the account as soon as sign-in finishes
  (the key travels in a signed, HttpOnly, 30-minute cookie, never in a URL). Signed in, the button is
  **Add to my account**. A site can belong to one account; the private link keeps working after it's
  added until the owner turns it off in Settings.
- `/sites` lists the signed-in account's sites with visits for the last 7 days.

Security notes: device codes and CLI tokens are stored only as SHA-256 hashes; a device code expires in
10 minutes and hands out its token once. Approving a code, claiming a site and the local sign-in require a
same-origin form post. The CLI only opens a browser for a URL on its own endpoint with no shell
metacharacters.

## "Working for you" status strip

The top of every dashboard shows six outcomes, each a green check only when there's evidence:

| Outcome | Live (green) | In progress | To do (with the link or fix) |
|---|---|---|---|
| Google | visits from Google search | Googlebot is crawling, or the verification tag is live | Verify in Search Console |
| Bing | visits from Bing or DuckDuckGo | Bingbot is crawling, or verified | Import in Bing Webmaster Tools |
| AI assistants | visits from ChatGPT, Perplexity, Claude… | AI search crawlers read the site, or llms.txt is live | Add llms.txt (GOTMAR.md step 5) |
| Tracking | any visit counted | | Finish step 2 and deploy |
| Site health | latest audit has no critical problems | | Run an audit / see the fixes |
| Launch | any visit from a launch channel | | See your launch plan |

Gotmar never connects to Google, so it only says "You're on Google" once people arrive from Google
search. The first unfinished item becomes "Your next step". `/sites` shows the same as chips per site,
and the landing page shows a labelled example (`lib/status.ts`, `components/status-strip.tsx`).

## Dashboard pages (sidebar)

`/d/<key>` has a sidebar (a scrolling tab row on phones), `app/d/[key]/layout.tsx`:

| Page | What it does |
|---|---|
| Overview | Status strip, headline numbers, visits per day, a "Grow this week" card per growth page, Pro waitlist |
| Traffic | Source → landing-page flow, sources, top pages, pages and clicks (→ page detail and click map), countries, devices |
| Launch | The 13 launch channels from `LAUNCH_CHANNELS` with tracked links (green on visits), then free listings: stack showcases, G2/Capterra, awesome lists, newsletters, AlternativeTo per competitor. The owner ticks what they submitted |
| Community | Live Hacker News matches for the last 30 days (free public Algolia API, cached an hour, job threads dropped), search links per term for Reddit, HN, X, LinkedIn, Bluesky and Indie Hackers, reply rules, and `utm_medium=community` links that turn green on visits |
| Content | Page ideas from the profile (`/compare/<x>`, `/alternatives/<x>`, `/for/<audience>`, `/faq`, `/changelog`) with copyable agent prompts, green once the path gets visits; this week's build-in-public update drafted from real numbers for X, LinkedIn and Indie Hackers; share loops (link previews, share button, badge, invites) tagged with utm_source |
| AI visibility | Up to 10 buyer questions from the profile with one-click ChatGPT, Perplexity and Claude links (Gemini: copy and paste), a yes/no "did it mention you" log per ISO week (4-week history), AI referrals and AI crawler reads |
| Site health | Setup checklist, the audit and what's new since the last one |
| Monday note | The email preview |
| Settings | Product name and profile |

Everything on these pages is free to run: no paid APIs, no accounts connected, and Gotmar never posts
or submits anything for the owner. Listing URLs were checked on 2026-12-04; the ones we couldn't confirm
from the site itself (Lovable's showcase, the Capterra sign-up route) say "Check first".

**Product profile** (`Site.profile`: one-liner, category, audience, keywords, competitors, buyer
questions) drives Community, Content, AI visibility and the per-competitor listings. GOTMAR.md step 11
has the agent fill `profile` in `gotmar.config.json`; `gotmar init` sends it and the server fills only
empty fields, so edits on the Settings page win.

## Aggregate behaviour (free, core)

`<GotmarScript />` (from `@gotmar/next/script`, added to the root layout by GOTMAR.md) counts clicks,
scroll depth and in-app page changes. It sets no cookie, uses no browser storage, has no visitor or
session ID and never reads form fields. Button text is scrubbed of emails and long numbers, and
`data-gotmar-ignore` keeps account menus out entirely. It posts to `/_gotmar` on the site's own domain;
the `gotmar()` proxy relays it (bots and other origins are dropped).

The dashboard shows:
- **Where visitors land:** a flow diagram from source to landing page.
- **Pages and clicks:** views, landings, % that went on to another page, clicks, most-clicked element.
- **Page detail** (`/d/<key>/p?path=/pricing`): a flow of where page views came from (sources and
  other pages) and what happened next (next page, link off the site, no further page), the click table,
  and scroll reach.
- **Click map:** the real page, embedded or opened on the site, with click counts drawn on each
  button and link and scroll-reach lines. A signed link valid for an hour, fetched through the site's
  relay; opening it is not counted.

Every number counts events, not people. Per-visitor journeys, uniques across days and revenue by source
need a visitor ID and consent: planned for the paid tier. `node scripts/seed-demo.mjs` fills the demo
with simulated traffic for screenshots.

Revenue: the Stripe webhook step sends `gotmarEvent("purchase" | "renewal", { props: { amount, currency } })`.
The dashboard and Monday note show it **next to** traffic sources, never attributed to them, because
Gotmar stores no visitor identifier. The note also reports problems that are new since the previous
dashboard audit of the same URL (the dashboard audit crawls 25 pages).

The demo was registered with `gotmar init --dir examples/demo --endpoint http://localhost:3000`. Its
dashboard link is printed by `node ../../packages/cli/dist/index.js dashboard` run inside `examples/demo`.

## Free vs Pro (by what it costs us)

**Launch plan (decided 2026-12-04): free only, with a Pro waitlist.** It tests demand before paying
for keyword data and building billing.

- **Free:** agent setup, tracking, AI-crawler + AI-referral tracking, aggregate clicks and flows,
  sitemap/robots/llms.txt/IndexNow, audits, Monday note, and the Grow pages (launch and listings,
  community search, content prompts and update drafts, manual AI answer log). Marginal cost is about zero.
- **Pro ($19/mo planned), Studio ($49/mo planned, 10 projects): waitlist only.** Keyword and competitor
  research, blog briefs, weekly AI-answer check, visitor journeys with consent. These cost per use
  (keyword data, model tokens).

The waitlist (`/pro`, plain HTML form, works without JavaScript) posts to `/api/waitlist`, which keeps
one entry per email (the `waitlist` record in storage): email, optional site (origin only), what they'd use first,
and which surface sent them (`pricing`, `dashboard`, `cli`, `pro`, `api`). A hidden honeypot field drops
form-filling bots. Free users' agents see the link from `gotmar research` and the dashboard. Until Pro
opens, GOTMAR.md has agents write posts from the owner's real customer questions instead of keywords.

## Going live

Copy `apps/web/.env.example` and fill it in. Deploy `apps/web` to Vercel (root directory `apps/web`).

| Piece | How it works | Needs |
|---|---|---|
| **Storage** | `lib/db.ts`: Postgres when `DATABASE_URL` is set (tables are created on first use; `apps/web/db/schema.sql` if you'd rather run it yourself), JSON files in `.data` otherwise. A production build refuses to use files unless `GOTMAR_ALLOW_FILE_STORE=1`. Use a pooled URL (Supabase/Neon pooler); prepared statements are off for poolers. Hits are kept 90 days. | `DATABASE_URL` |
| **Secrets** | `GOTMAR_SECRET` signs click-map tokens, dev sessions and unsubscribe links. Production refuses to start signing without it. | `GOTMAR_SECRET` (32+ random bytes) |
| **Weekly job** | `vercel.json` calls `/api/cron/weekly` daily at 13:00 UTC. Each run re-audits up to `GOTMAR_CRON_BATCH` (40) sites not audited for 6.5 days, oldest first, and prunes old hits. On Mondays it also emails the Monday note to every owner (a failed send is retried on the next daily run). `?site=<gm_key>` runs one site. | `CRON_SECRET` (Vercel sends it as a bearer token) |
| **Email** | `lib/email.ts` posts to Resend's HTTP API. Only sites in an account get it; every email has RFC 8058 one-click unsubscribe (`List-Unsubscribe-Post`) and a link to a confirm page, so link scanners can't unsubscribe anyone. Owners can also turn it off in Settings. Without a key, development writes emails to `.data/outbox`. | `RESEND_API_KEY`, `EMAIL_FROM` on a verified domain |
| **Collector limits** | `/api/collect` rejects unregistered site keys (404) and rate-limits per site (`GOTMAR_RATE_PER_MIN`, 1200) with a daily cap (`GOTMAR_DAILY_CAP`, 200k). The per-minute rate is per server instance (burst control). The daily cap is global: each instance adds its count to `gotmar_usage` every 100 hits or 15 seconds, after the response is sent, so all instances together stop close to the cap. | — |
| **Audit SSRF guard** | `lib/guard.ts` checks the scheme, port and host, then checks every resolved IP inside the connection's own DNS lookup (undici `connect.lookup`), so DNS rebinding can't reach a private address. Redirects are followed by hand and re-checked. | — |
| **Health** | `/api/health` returns 200 with the storage kind and which env vars are missing, or 503 if storage is down. Point uptime monitoring at it. | — |
| **Legal** | `/privacy` and `/terms` are drafts that match what the code collects, with `[BRACKETS]` to fill in, and show a "draft" notice until `GOTMAR_LEGAL_REVIEWED=1`. Both pages and the sitemap are static: change their env vars, then redeploy. | A lawyer |
| **npm** | `packages/*` have READMEs, `engines`, `publishConfig.access=public` and `prepublishOnly` builds. `@gotmar/next` was tested in a fresh Next.js 15 app with `middleware.ts` and `moduleResolution: "node"` (views, crawlers, clicks and scroll all arrive). Publish order: `@gotmar/audit`, `@gotmar/next`, then `gotmar`. | npm account, `@gotmar` scope (done) |

## What's real and what's stubbed

Real and tested: the CLI, GOTMAR.md generation, server-side tracking in Next.js 16 `proxy.ts` and
Next.js 15 `middleware.ts`, crawler and source classification, the collector and its limits, Postgres and
file storage, the audit engine and its SSRF guard, the weekly job, the Monday email and unsubscribe,
IndexNow (dry run tested; live submit not exercised) and the dashboard.

Not done yet (none of these block a free launch):
- **Clerk** is wired in but untested against a real Clerk application (the tests use the local dev
  sign-in). No team or organization accounts, no way to remove a site from an account or rotate a private
  link yet, and no "your CLI tokens" page.
- **Research** returns 402 with the waitlist link, and a clearly labelled *sample* brief for internal
  Pro keys (`GOTMAR_PRO_KEYS`). When Pro opens: a keyword-data provider (e.g. DataForSEO), an outline
  step and Stripe billing.
- **Waitlist** has no rate limit beyond the honeypot (we store no IPs), no double opt-in, and nothing
  that emails the list yet.
- **Hits** live in Postgres. Fine for launch volumes; move them to ClickHouse/Tinybird when a few sites
  send millions of rows.
- **Server-side IndexNow re-ping** after audits isn't scheduled; users run `gotmar indexnow` after deploys.
- **No error monitoring** (Sentry or similar) and no delete-my-account button (deletion is by email).
- **Counting:** only full page loads (`Sec-Fetch-Dest: document`) count as visits. Next.js 16 strips its
  router headers in Proxy, so client-side navigations are not counted server-side (the optional script
  reports them as page moves). There are no unique-visitor counts, by design (no identifiers).
- **Privacy claims:** have a lawyer confirm before saying "no cookie banner needed".
- **Frameworks:** Next.js App Router only. Vite/React SPAs (Lovable, Bolt) need a prerender story.

## License

The npm packages in `packages/` (`gotmar`, `@gotmar/next`, `@gotmar/audit`) are MIT licensed; see the
`LICENSE` file in each package. Everything else in this repository, including the getgotmar.com app in
`apps/web`, is proprietary: all rights reserved.
