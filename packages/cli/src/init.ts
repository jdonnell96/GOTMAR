import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import {
  DEFAULT_ENDPOINT,
  appendEnvValue,
  c,
  dashboardUrl,
  loadConfig,
  readEnvValue,
  readJson,
  saveConfig,
  type GotmarConfig,
} from "./util.js";
import { credentialFor, openBrowser } from "./account.js";

interface PackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

interface Detected {
  isNext: boolean;
  nextMajor: number | null;
  appDir: string;
  proxyFile: string;
  hasClerk: boolean;
  hasSupabase: boolean;
  hasStripe: boolean;
  stack: string;
}

const MARKER = "<!-- gotmar -->";

function detect(dir: string, pkg: PackageJson | null): Detected {
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const isNext = !!deps.next;
  let nextMajor: number | null = null;
  const installed = readJson<{ version: string }>(join(dir, "node_modules", "next", "package.json"));
  const versionText = installed?.version ?? deps.next ?? "";
  const m = versionText.match(/(\d+)\./);
  if (m) nextMajor = Number(m[1]);

  const usesSrc = existsSync(join(dir, "src", "app")) || existsSync(join(dir, "src", "pages"));
  const appDir = usesSrc ? "src/app" : "app";
  const base = usesSrc ? "src/" : "";

  // Next.js 16 renamed middleware.ts to proxy.ts. Reuse whatever file already exists.
  let proxyFile = nextMajor !== null && nextMajor < 16 ? `${base}middleware.ts` : `${base}proxy.ts`;
  for (const candidate of ["proxy.ts", "middleware.ts", "src/proxy.ts", "src/middleware.ts", "proxy.js", "middleware.js"]) {
    if (existsSync(join(dir, candidate))) {
      proxyFile = candidate;
      break;
    }
  }

  const hasClerk = !!deps["@clerk/nextjs"];
  const hasSupabase = !!(deps["@supabase/supabase-js"] || deps["@supabase/ssr"]);
  const hasStripe = !!deps.stripe;
  const parts = [isNext ? `Next.js ${nextMajor ?? "(version unknown)"} App Router` : "Not Next.js (see note below)"];
  if (hasClerk) parts.push("Clerk auth");
  if (hasSupabase) parts.push("Supabase");
  if (hasStripe) parts.push("Stripe");
  return { isNext, nextMajor, appDir, proxyFile, hasClerk, hasSupabase, hasStripe, stack: parts.join(", ") };
}

function signupStep(d: Detected, siteKey: string): string {
  if (d.hasClerk) {
    return `- [ ] **Count sign-ups (Clerk detected).** In the Clerk webhook route for \`user.created\` (if there is none, create \`${d.appDir}/api/webhooks/clerk/route.ts\` using \`verifyWebhook\` from \`@clerk/nextjs/webhooks\`), call:
  \`await gotmarEvent("signup", { siteKey: "${siteKey}" });\` (import \`gotmarEvent\` from \`@gotmar/next\`).
  Then add this to the Human steps: in the Clerk dashboard → Webhooks, add the endpoint \`https://YOUR-PRODUCTION-DOMAIN/api/webhooks/clerk\` subscribed to \`user.created\` and set \`CLERK_WEBHOOK_SIGNING_SECRET\` in Vercel.
`;
  }
  const where = d.hasSupabase ? "right after a Supabase sign-up succeeds on the server (auth callback route or server action)" : "on the server, right after a new account is created";
  return `- [ ] **Count sign-ups.** Call \`await gotmarEvent("signup", { siteKey: "${siteKey}" })\` (import from \`@gotmar/next\`) ${where}. Skip this if the app has no accounts.
`;
}

function revenueStep(d: Detected, siteKey: string): string {
  if (d.hasStripe) {
    return `- [ ] **Count revenue (Stripe detected).** In the Stripe webhook route (if there is none, create \`${d.appDir}/api/webhooks/stripe/route.ts\` that verifies the signature with \`stripe.webhooks.constructEvent\` and \`STRIPE_WEBHOOK_SECRET\`), on \`checkout.session.completed\` call:
  \`await gotmarEvent("purchase", { siteKey: "${siteKey}", props: { amount: (session.amount_total ?? 0) / 100, currency: session.currency ?? "usd" } });\`
  (Stripe amounts are in cents; don't divide zero-decimal currencies such as JPY.) For subscription renewals, send \`"renewal"\` the same way on \`invoice.paid\` when \`billing_reason === "subscription_cycle"\`. Never send emails, names or customer IDs.
  Then add this to the Human steps: in Stripe → Developers → Webhooks, add the endpoint \`https://YOUR-PRODUCTION-DOMAIN/api/webhooks/stripe\` for \`checkout.session.completed\` and \`invoice.paid\`, and set \`STRIPE_WEBHOOK_SECRET\` in Vercel.
`;
  }
  return `- [ ] **Count revenue.** If the app takes payments, call \`await gotmarEvent("purchase", { siteKey: "${siteKey}", props: { amount, currency } })\` on the server where a payment succeeds (amount in normal units, e.g. 19 for $19). Skip this if it doesn't.
`;
}

/** Bump with every GOTMAR.md template change that existing repos should pick up. */
const TEMPLATE_VERSION = 2;

/** Replace the domain placeholder once gotmar.config.json knows the site's address. */
function withDomain(md: string, siteUrl: string | undefined): string {
  let origin: string;
  try {
    const u = new URL(siteUrl ?? "");
    if (u.protocol !== "https:" && u.protocol !== "http:") return md;
    origin = u.origin;
  } catch {
    return md;
  }
  return md.replaceAll("https://YOUR-PRODUCTION-DOMAIN", origin);
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key: string) => values[key] ?? `{{${key}}}`);
}

function appendPointer(path: string, block: string, createIfMissing: boolean): "created" | "updated" | "present" | "skipped" {
  if (!existsSync(path)) {
    if (!createIfMissing) return "skipped";
    writeFileSync(path, block.trimStart());
    return "created";
  }
  const current = readFileSync(path, "utf8");
  if (current.includes(MARKER)) return "present";
  writeFileSync(path, current + (current.endsWith("\n") ? "" : "\n") + block);
  return "updated";
}

async function register(
  endpoint: string,
  body: Record<string, unknown>,
  token: string | null,
): Promise<{ ok: boolean; account: string | null; status: number; message: string }> {
  try {
    const res = await fetch(`${endpoint.replace(/\/$/, "")}/api/sites`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const json = (await res.json().catch(() => ({}))) as { account?: string | null; error?: string };
    if (res.ok) return { ok: true, account: json.account ?? null, status: res.status, message: "registered" };
    return { ok: false, account: null, status: res.status, message: json.error ?? `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, account: null, status: 0, message: (err as Error).message };
  }
}

/**
 * Is .env.local kept out of git? Ask git (it knows every .gitignore up to the repo root); outside a
 * repo, look for a matching rule in this folder's and its parents' .gitignore files.
 */
function envLocalIgnored(dir: string): boolean {
  const git = spawnSync("git", ["check-ignore", "-q", ".env.local"], { cwd: dir, stdio: "ignore" });
  if (git.status === 0) return true;
  if (git.status === 1) return false;
  for (let d = dir; ; d = dirname(d)) {
    const file = join(d, ".gitignore");
    if (existsSync(file) && /^\s*\/?\.env(\*|\.\*|\*\.local|\.local)\s*$/m.test(readFileSync(file, "utf8"))) return true;
    if (dirname(d) === d) return false;
  }
}

export async function init(flags: Record<string, string | boolean>): Promise<void> {
  const dir = resolve(typeof flags.dir === "string" ? flags.dir : process.cwd());
  const pkg = readJson<PackageJson>(join(dir, "package.json"));
  const d = detect(dir, pkg);

  console.log(c.bold("\nGotmar") + c.dim(" · go-to-market setup\n"));
  if (!pkg) console.log(c.yellow("! No package.json here. Run this in your app's root folder (or pass --dir)."));
  console.log(`  Stack:      ${d.stack}`);

  const existing = loadConfig(dir);
  const endpoint =
    (typeof flags.endpoint === "string" && flags.endpoint) ||
    process.env.GOTMAR_ENDPOINT ||
    existing?.endpoint ||
    DEFAULT_ENDPOINT;
  const config: GotmarConfig = {
    siteKey: existing?.siteKey ?? `gm_${randomBytes(15).toString("hex")}`,
    indexNowKey: existing?.indexNowKey ?? randomBytes(16).toString("hex"),
    endpoint,
    ...(existing?.siteUrl ? { siteUrl: existing.siteUrl } : {}),
    ...(typeof flags.site === "string" ? { siteUrl: flags.site.replace(/\/$/, "") } : {}),
    ...(existing?.profile ? { profile: existing.profile } : {}),
  };
  saveConfig(dir, config);
  console.log(`  Site key:   ${config.siteKey} ${c.dim(existing ? "(existing)" : "(new)")}`);

  let dashboardKey = readEnvValue(dir, "GOTMAR_DASHBOARD_KEY");
  if (!dashboardKey) {
    dashboardKey = `gmd_${randomBytes(24).toString("hex")}`;
    appendEnvValue(dir, "GOTMAR_DASHBOARD_KEY", dashboardKey, "Gotmar private dashboard key (do not commit)");
  }

  const cred = credentialFor(endpoint);
  const reg = await register(endpoint, { siteKey: config.siteKey, dashboardKey, name: pkg?.name ?? "", ...(config.siteUrl ? { siteUrl: config.siteUrl } : {}), ...(config.profile ? { profile: config.profile } : {}) }, cred?.token ?? null);
  let accountLine: string;
  if (reg.ok && reg.account) accountLine = c.green(`added to ${reg.account}'s sites on ${endpoint}`);
  else if (reg.ok) accountLine = `${c.green("registered with " + endpoint)} ${c.dim("(no account yet: open your dashboard below and click Create free account)")}`;
  else if (reg.status === 401) accountLine = c.yellow(`not added: ${reg.message}`);
  else if (reg.status === 409) accountLine = c.yellow(`not added: ${reg.message}`);
  else accountLine = c.yellow(`not registered yet (${reg.message}). Run init again later: visits are only counted for registered sites.`);
  console.log(`  Account:    ${accountLine}`);
  console.log(
    `  Site URL:   ${config.siteUrl ? config.siteUrl : c.yellow("not set yet (GOTMAR.md step 3 adds it; or run init again with --site https://your-domain.com)")}`,
  );

  // GOTMAR.md: the agent instructions.
  const templatePath = new URL("../templates/GOTMAR.md", import.meta.url);
  const template = readFileSync(templatePath, "utf8");
  const gotmarMd = join(dir, "GOTMAR.md");
  const wroteMd = !existsSync(gotmarMd) || flags.force === true;
  if (wroteMd) {
    let body = fill(template, {
      DATE: new Date().toISOString().slice(0, 10),
      SITE_KEY: config.siteKey,
      INDEXNOW_KEY: config.indexNowKey,
      STACK: d.stack,
      APP_DIR: d.appDir,
      PROXY_FILE: d.proxyFile,
      ENDPOINT_OPTION: endpoint === DEFAULT_ENDPOINT ? "" : `, endpoint: "${endpoint}"`,
      CLERK_STEP: signupStep(d, config.siteKey),
      STRIPE_STEP: revenueStep(d, config.siteKey),
    });
    if (existsSync(join(dir, d.proxyFile))) {
      body = body.replace(
        `- [ ] Create \`${d.proxyFile}\`:`,
        `- [ ] \`${d.proxyFile}\` already exists, so **wrap it** (next bullet) instead of replacing it. For reference, a file with only Gotmar would be:`,
      );
    }
    if (!d.isNext) {
      body = body.replace(
        "Work through **Setup** in order.",
        "**Note:** this project does not look like Next.js. The code samples are for the Next.js App Router; apply the same outcomes with this framework's equivalents (static sitemap.xml/robots.txt/llms.txt files, server-rendered or prerendered public pages, per-page meta tags). Server-side tracking needs middleware/edge functions; if there are none, skip step 2 and tell the owner.\n\nWork through **Setup** in order.",
      );
    }
    writeFileSync(gotmarMd, withDomain(body, config.siteUrl));
  }
  let mdNote = "";
  if (!wroteMd) {
    // Keep the agent's ticks, but swap in the domain once it's known.
    const current = readFileSync(gotmarMd, "utf8");
    const patched = withDomain(current, config.siteUrl);
    if (patched !== current) {
      writeFileSync(gotmarMd, patched);
      mdNote = ` (filled in ${config.siteUrl})`;
    }
    if (!current.includes(`gotmar-template ${TEMPLATE_VERSION}`)) mdNote += c.yellow(" (from an older Gotmar: run init --force for the new steps; it resets the ticks)");
  }
  console.log(`  GOTMAR.md:  ${wroteMd ? c.green("written") : c.dim("kept existing (use --force to regenerate)") + mdNote}`);

  // Point every agent at GOTMAR.md.
  const pointer = `\n${MARKER}\n## Go-to-market (Gotmar)\n\nFollow GOTMAR.md for SEO, AI-search, analytics and blog setup, and apply its "Ongoing rules" to every change.\n`;
  const agents = appendPointer(join(dir, "AGENTS.md"), pointer, true);
  const claude = appendPointer(join(dir, "CLAUDE.md"), `\n${MARKER}\n@GOTMAR.md\n`, true);
  let cursor: string = "skipped";
  if (existsSync(join(dir, ".cursor"))) {
    mkdirSync(join(dir, ".cursor", "rules"), { recursive: true });
    cursor = appendPointer(
      join(dir, ".cursor", "rules", "gotmar.mdc"),
      `---\ndescription: Go-to-market rules (SEO, AI search, analytics)\nalwaysApply: true\n---\n${MARKER}\nFollow GOTMAR.md in the repo root. Apply its "Ongoing rules" to every change.\n`,
      true,
    );
  }
  const copilot = appendPointer(join(dir, ".github", "copilot-instructions.md"), pointer, false);
  console.log(`  Agents:     AGENTS.md ${agents}, CLAUDE.md ${claude}, Cursor ${cursor}, Copilot ${copilot}`);

  if (!envLocalIgnored(dir)) {
    console.log(c.yellow("! .gitignore does not ignore .env.local. Add `.env*.local` so the dashboard key stays private."));
  }

  const privateUrl = dashboardUrl(endpoint, dashboardKey);
  console.log(`\n${c.bold("Next:")}\n`);
  console.log(`  1. Tell your coding agent:`);
  console.log(c.cyan(`     "Set up Gotmar by following GOTMAR.md, then show me the human steps."\n`));
  console.log(`  2. Keep your dashboard open. Each step turns green there as it happens:`);
  if (reg.ok && reg.account) console.log(`     ${endpoint.replace(/\/$/, "")}/d/${config.siteKey} ${c.dim("(signed in)")}`);
  console.log(`     ${privateUrl} ${c.dim("(private link)")}`);
  console.log(c.dim("     Anyone with the private link can see your stats. `npx gotmar dashboard` prints it again.\n"));
  // First run in a real terminal: open the dashboard, like `gotmar login` opens its page.
  // Not when an agent or CI runs init (no terminal), and never on a re-run.
  if (!existing && reg.ok && process.stdout.isTTY && !process.env.CI && !("no-open" in flags)) {
    openBrowser(privateUrl, endpoint.replace(/\/$/, ""));
  }
}
