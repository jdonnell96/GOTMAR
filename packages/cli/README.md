# gotmar

Go-to-market setup for vibe-coded Next.js apps: one command, then your coding agent does the rest.

```sh
npx gotmar init
```

Then tell your agent (Cursor, Claude Code, Copilot, Lovable…): *"Set up Gotmar by following GOTMAR.md."* It adds tracking, metadata, sitemap, robots.txt, llms.txt and structured data. When it's done, it lists the few steps only you can do, such as verifying in Google Search Console.

Docs: https://getgotmar.com/docs

## Commands

| Command | What it does |
| --- | --- |
| `gotmar init [--site <url>] [--force]` | Writes GOTMAR.md, points AGENTS.md, CLAUDE.md and Cursor rules at it, and creates your site key and private dashboard link. |
| `gotmar login` / `logout` / `whoami` | Signs the CLI in to your Gotmar account so `init` adds sites to it. |
| `gotmar audit <url> [--pages N] [--prompt \| --json]` | SEO and AI-search audit of a live URL, as crawlers see it (no JavaScript). `--prompt` prints the fixes for your agent. |
| `gotmar ci [--site <url>]` | Adds a GitHub Action that audits each Vercel preview and fails only on new critical problems. |
| `gotmar launch [--site <url>]` | Writes launch/LAUNCH.md: where to launch, with a tracked link for each place. |
| `gotmar indexnow [--site <url>] [--dry-run]` | Submits your sitemap's URLs to IndexNow (Bing, Yandex and others). |
| `gotmar dashboard` | Prints your dashboard links. |

Requires Node 18.17 or newer. Gotmar never posts or submits anything on your behalf.
