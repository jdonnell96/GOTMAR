#!/usr/bin/env node
import { audit, ci, dashboard, indexnow, research } from "./commands.js";
import { login, logout, whoami } from "./account.js";
import { init } from "./init.js";
import { launch } from "./launch.js";
import { c, parseArgs } from "./util.js";

const HELP = `
${c.bold("gotmar")}: go-to-market for vibe-coded apps

  ${c.cyan("gotmar login")}
      Sign in to your Gotmar account, so init adds sites to it. ${c.dim("(also: logout, whoami)")}

  ${c.cyan("gotmar init")} [--site https://your-domain.com] [--force] [--no-open]
      Write GOTMAR.md (instructions for your coding agent), point AGENTS.md,
      CLAUDE.md and Cursor rules at it, and create your site + dashboard keys.
      The first run opens your dashboard, where each setup step turns green.

  ${c.cyan("gotmar audit")} <url> [--pages N] [--prompt | --json]
      SEO + AI-search audit of a live URL, as crawlers see it (no JavaScript).
      --pages N also crawls N sitemap pages and their internal links.
      --prompt prints the fixes as instructions to paste into your agent.
      CI: --preview --against <production-url> --fail-on critical fails only on new issues.

  ${c.cyan("gotmar ci")} [--site https://your-domain.com]
      Add a GitHub Action that audits every Vercel preview before it ships.

  ${c.cyan("gotmar launch")} [--site https://your-domain.com]
      Write launch/LAUNCH.md: where to launch, tracked links, copy for your agent to fill.

  ${c.cyan("gotmar indexnow")} [--site <url>] [--dry-run]
      Submit every URL in your sitemap to Bing, Yandex and other IndexNow engines.

  ${c.cyan("gotmar research")} "<topic or competitor URL>"      ${c.dim("(Pro, waitlist)")}
      Keyword research brief for your next blog post.

  ${c.cyan("gotmar dashboard")}
      Print your dashboard links.
`;

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const { positional, flags } = parseArgs(rest);
  switch (command) {
    case "login":
      return login(flags);
    case "logout":
      return logout(flags);
    case "whoami":
      return whoami(flags);
    case "init":
      return init(flags);
    case "audit":
      return audit(positional, flags);
    case "indexnow":
      return indexnow(flags);
    case "ci":
      return ci(flags);
    case "launch":
      return launch(flags);
    case "research":
      return research(positional);
    case "dashboard":
      return dashboard();
    case undefined:
    case "help":
    case "--help":
    case "-h":
      console.log(HELP);
      return;
    default:
      console.error(`Unknown command "${command}".`);
      console.log(HELP);
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(c.red(`✖ ${(err as Error).message}`));
  process.exitCode = 1;
});
