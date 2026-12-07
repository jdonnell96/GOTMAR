import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { newIssues, parseRobots, runAudit, toAgentPrompt, type AuditIssue, type AuditReport } from "@gotmar/audit";
import { credentialFor } from "./account.js";
import { DEFAULT_ENDPOINT, c, dashboardUrl, loadConfig, readEnvValue } from "./util.js";

// ---------------------------------------------------------------- audit

function printReport(r: AuditReport): void {
  const gradeColor = r.score >= 75 ? c.green : r.score >= 50 ? c.yellow : c.red;
  console.log(`\n${c.bold("Gotmar audit")} ${c.dim(r.finalUrl)}`);
  console.log(`Score ${gradeColor(c.bold(`${r.score}/100`))} (grade ${gradeColor(r.grade)}) · HTTP ${r.status} · ${r.responseMs} ms\n`);
  const icon = { critical: c.red("✖ critical"), warning: c.yellow("▲ warning "), info: c.blue("● info    ") };
  for (const issue of r.issues) {
    console.log(`${icon[issue.severity]}  ${c.bold(issue.title)} ${c.dim(`[${issue.category}]`)}`);
    console.log(`            ${issue.detail}`);
    if (issue.humanStep) console.log(`            ${c.cyan("→ " + issue.humanStep.label + ": " + issue.humanStep.url)}`);
  }
  if (r.passed.length) {
    console.log("");
    for (const p of r.passed) console.log(`${c.green("✔ pass    ")}  ${p.title}`);
  }
  console.log(c.dim(`\nRun with --prompt to get these fixes as instructions for your coding agent.\n`));
}

const SEVERITY_RANK = { info: 0, warning: 1, critical: 2 } as const;

function markdownSummary(head: AuditReport, regressions: AuditIssue[] | null, failing: AuditIssue[], against?: string): string {
  const lines = [`## Gotmar SEO check: ${failing.length ? "❌ failed" : "✅ passed"}`, ""];
  lines.push(`**${head.finalUrl}** scored **${head.score}/100** (grade ${head.grade}), ${head.facts?.pagesCrawled ?? 0} pages crawled.`, "");
  const shown = regressions ?? head.issues.filter((i) => i.severity !== "info");
  if (regressions) lines.push(regressions.length ? `### New compared with ${against}` : `No new issues compared with ${against}.`, "");
  for (const i of shown) lines.push(`- **[${i.severity}] ${i.title}**: ${i.detail}`);
  if (failing.length) lines.push("", "Paste these into your coding agent, or run `npx gotmar audit <url> --prompt` for agent-ready fixes.");
  return lines.join("\n") + "\n";
}

export async function audit(positional: string[], flags: Record<string, string | boolean>): Promise<void> {
  const config = loadConfig(process.cwd());
  const url = positional[0] ?? config?.siteUrl;
  if (!url) {
    console.error(
      "Usage: gotmar audit <url> [--pages N] [--prompt | --json]\n" +
        "       gotmar audit <preview-url> --preview --against <production-url> --fail-on critical|warning",
    );
    process.exitCode = 1;
    return;
  }
  const headers: Record<string, string> = {};
  if (typeof flags.header === "string") {
    const [k, ...v] = flags.header.split(":");
    if (k && v.length) headers[k.trim()] = v.join(":").trim();
  }
  // Vercel previews are protected by default; this secret lets automation through.
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (bypass) headers["x-vercel-protection-bypass"] = bypass;

  const maxPages = flags.pages !== undefined ? Number(flags.pages) || 0 : flags["fail-on"] ? 20 : 0;
  const preview = flags.preview === true;
  const against = typeof flags.against === "string" ? flags.against : undefined;

  const [report, base] = await Promise.all([
    runAudit(url, { maxPages, preview, headers }),
    against ? runAudit(against, { maxPages }) : Promise.resolve(null),
  ]);

  if (flags.json) console.log(JSON.stringify(report, null, 2));
  else if (flags.prompt) console.log(toAgentPrompt(report));
  else printReport(report);

  const failOn = typeof flags["fail-on"] === "string" ? (flags["fail-on"] as keyof typeof SEVERITY_RANK) : null;
  if (failOn && !(failOn in SEVERITY_RANK)) {
    console.error("--fail-on must be critical, warning or info");
    process.exitCode = 1;
    return;
  }
  const regressions = base ? newIssues(base, report) : null;
  // If the page under test could not be audited at all, never pass: "no new issues" would be a lie.
  const considered = report.facts ? (regressions ?? report.issues) : report.issues;
  const failing = failOn ? considered.filter((i) => SEVERITY_RANK[i.severity] >= SEVERITY_RANK[failOn] && i.id !== "search-console" && i.id !== "bing-webmaster") : [];

  if (base && !flags.json && !flags.prompt) {
    console.log(c.bold(regressions!.length ? `New compared with ${against}:` : `No new issues compared with ${against}.`));
    for (const i of regressions!) console.log(`  ${i.severity === "critical" ? c.red(i.severity) : c.yellow(i.severity)}  ${i.title}: ${i.detail}`);
    console.log("");
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdownSummary(report, regressions, failing, against));
  }
  if (failOn) {
    if (failing.length) {
      console.error(c.red(`✖ ${failing.length} issue${failing.length === 1 ? "" : "s"} at or above "${failOn}"${base ? " that production doesn't have" : ""}.`));
      process.exitCode = 1;
    } else console.log(c.green(`✔ No ${base ? "new " : ""}issues at or above "${failOn}".`));
  }
}

// ---------------------------------------------------------------- ci

export function ci(flags: Record<string, string | boolean>): void {
  const dir = process.cwd();
  const config = loadConfig(dir);
  const prod = (typeof flags.site === "string" && flags.site) || config?.siteUrl || "https://YOUR-PRODUCTION-DOMAIN";
  const key = config?.indexNowKey;
  let template = readFileSync(new URL("../templates/gotmar-check.yml", import.meta.url), "utf8").replaceAll("{{PRODUCTION_URL}}", prod);
  // The production IndexNow job needs this repo's key (from gotmar init); without one, leave it out.
  template = key
    ? template.replaceAll("{{INDEXNOW_KEY}}", key).replace(/^# (>>>|<<<) indexnow\n/gm, "")
    : template.replace(/^# >>> indexnow\n[\s\S]*?^# <<< indexnow\n/m, "");
  const out = join(dir, ".github", "workflows", "gotmar-check.yml");
  if (existsSync(out) && flags.force !== true) {
    console.log(c.dim(`${out} already exists (use --force to overwrite).`));
    return;
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, template);
  console.log(`${c.green("✔")} Wrote .github/workflows/gotmar-check.yml`);
  console.log(`  Every successful Vercel preview deployment is audited (up to 20 pages) and compared with ${prod}.`);
  console.log(`  The check fails only on ${c.bold("new")} critical issues, e.g. a page set to noindex or a broken sitemap page.`);
  console.log(
    key
      ? `  After each production deployment it sends your sitemap's pages to IndexNow (Bing and others).\n`
      : c.dim(`  Run \`npx gotmar init\` first and re-run with --force to also send pages to IndexNow after each production deploy.\n`),
  );
  console.log(c.bold("Human step (once):"));
  console.log("  Vercel previews are password-protected by default. In Vercel → Project → Settings → Deployment Protection,");
  console.log("  create a 'Protection Bypass for Automation' secret, then add it to GitHub → Settings → Secrets → Actions");
  console.log("  as VERCEL_AUTOMATION_BYPASS_SECRET.");
  if (prod.includes("YOUR-PRODUCTION-DOMAIN")) console.log(c.yellow("\n! Set your production URL in the workflow (or rerun with --site https://your-domain.com)."));
}

// ---------------------------------------------------------------- indexnow

async function sitemapUrls(site: string): Promise<string[]> {
  const origin = new URL(site).origin;
  let sitemaps = [`${origin}/sitemap.xml`];
  try {
    const robots = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(10000) });
    if (robots.ok) {
      const parsed = parseRobots(await robots.text());
      if (parsed.sitemaps.length) sitemaps = parsed.sitemaps;
    }
  } catch {}

  const urls = new Set<string>();
  const visit = async (sitemapUrl: string, depth: number) => {
    const res = await fetch(sitemapUrl, { signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (!res?.ok) return;
    const xml = await res.text();
    // XML escapes & as &amp; inside <loc>: submit the real URL.
    const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
    if (/<sitemapindex[\s>]/i.test(xml) && depth < 1) {
      for (const child of locs.slice(0, 20)) await visit(child, depth + 1);
    } else {
      for (const loc of locs) if (urls.size < 10000) urls.add(loc);
    }
  };
  for (const s of sitemaps.slice(0, 5)) await visit(s, 0);
  return [...urls];
}

export async function indexnow(flags: Record<string, string | boolean>): Promise<void> {
  const config = loadConfig(process.cwd());
  const key = (typeof flags.key === "string" && flags.key) || config?.indexNowKey;
  const site = ((typeof flags.site === "string" && flags.site) || config?.siteUrl || "").replace(/\/$/, "");
  if (!key || !site) {
    console.error("Usage: gotmar indexnow --site https://your-domain.com [--key <indexnow key>] [--dry-run]");
    console.error(c.dim("Tip: add \"siteUrl\" to gotmar.config.json so you can just run `gotmar indexnow`."));
    process.exitCode = 1;
    return;
  }
  const host = new URL(site).host;
  const keyLocation = `${new URL(site).origin}/gotmar-indexnow.txt`;

  console.log(`\n${c.bold("IndexNow")} ${c.dim(site)}`);
  const keyRes = await fetch(keyLocation, { signal: AbortSignal.timeout(10000) }).catch(() => null);
  const keyText = keyRes?.ok ? (await keyRes.text()).trim() : null;
  if (keyText !== key) {
    console.error(
      c.red(`✖ ${keyLocation} does not return the IndexNow key.`) +
        `\n  Add the route from GOTMAR.md step 5 (gotmarIndexNowKey) and deploy, then try again.`,
    );
    process.exitCode = 1;
    return;
  }
  console.log(`${c.green("✔")} Key file verified`);

  const all = await sitemapUrls(site);
  const urlList = all.filter((u) => {
    try {
      return new URL(u).host === host;
    } catch {
      return false;
    }
  });
  if (!urlList.length) {
    console.error(c.red("✖ No URLs found in the sitemap for this host."));
    process.exitCode = 1;
    return;
  }
  console.log(`${c.green("✔")} ${urlList.length} URL${urlList.length === 1 ? "" : "s"} from the sitemap`);

  const payload = { host, key, keyLocation, urlList };
  if (flags["dry-run"]) {
    console.log(c.dim("\n--dry-run: would POST to https://api.indexnow.org/indexnow:"));
    console.log(JSON.stringify({ ...payload, urlList: urlList.slice(0, 10) }, null, 2));
    if (urlList.length > 10) console.log(c.dim(`  …and ${urlList.length - 10} more`));
    return;
  }
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  const meaning: Record<number, string> = {
    200: "Submitted.",
    202: "Accepted. The key will be validated shortly.",
    400: "Bad request (invalid format).",
    403: "Key not valid (key file missing or does not match).",
    422: "Some URLs do not belong to this host.",
    429: "Too many requests. Try again later.",
  };
  const ok = res.status === 200 || res.status === 202;
  console.log(`${ok ? c.green("✔") : c.red("✖")} IndexNow: HTTP ${res.status}. ${meaning[res.status] ?? ""}`);
  if (ok) console.log(c.dim("  Shared with Bing, Yandex, Seznam, Naver and other IndexNow engines. Google does not use IndexNow; it reads your sitemap via Search Console."));
  if (!ok) process.exitCode = 1;
}

// ---------------------------------------------------------------- research (Pro)

export async function research(positional: string[]): Promise<void> {
  const query = positional.join(" ").trim();
  if (!query) {
    console.error('Usage: gotmar research "<topic, keyword or competitor URL>"');
    process.exitCode = 1;
    return;
  }
  const config = loadConfig(process.cwd());
  const endpoint = config?.endpoint ?? process.env.GOTMAR_ENDPOINT ?? DEFAULT_ENDPOINT;
  const apiKey = process.env.GOTMAR_API_KEY ?? readEnvValue(process.cwd(), "GOTMAR_API_KEY");
  const res = await fetch(`${endpoint}/api/research`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
    body: JSON.stringify({ siteKey: config?.siteKey, query }),
    signal: AbortSignal.timeout(60000),
  }).catch((err: Error) => {
    console.error(c.red(`✖ Could not reach ${endpoint}: ${err.message}`));
    return null;
  });
  if (!res) return void (process.exitCode = 1);
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 402) {
    console.log(`\n${c.bold("Keyword research is coming with Gotmar Pro (waitlist open).")}`);
    console.log(`${body.message ?? ""}\n${c.cyan(String(body.waitlistUrl ?? body.upgradeUrl ?? `${endpoint}/pro?from=cli`))}\n`);
    console.log(
      c.dim(
        "Agents: give the owner this link and don't sign them up yourself. Until Pro opens, don't write keyword-targeted\n" +
          'posts; follow the "Writing blog posts" section of GOTMAR.md for posts that answer real customer questions.',
      ),
    );
    return;
  }
  if (!res.ok) {
    console.error(c.red(`✖ ${res.status}: ${body.message ?? "research failed"}`));
    process.exitCode = 1;
    return;
  }
  const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  const outDir = join(process.cwd(), ".gotmar", "briefs");
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, `${slug}.json`);
  writeFileSync(outPath, JSON.stringify(body, null, 2));
  if (body.markdown) console.log(String(body.markdown));
  console.log(c.dim(`\nBrief saved to ${outPath}`));
}

// ---------------------------------------------------------------- dashboard

export function dashboard(): void {
  const dir = resolve(process.cwd());
  const config = loadConfig(dir);
  const key = readEnvValue(dir, "GOTMAR_DASHBOARD_KEY");
  if (!key) {
    console.error("No dashboard key found in .env.local. Run `npx gotmar init` first.");
    process.exitCode = 1;
    return;
  }
  const endpoint = (config?.endpoint ?? DEFAULT_ENDPOINT).replace(/\/$/, "");
  if (config?.siteKey && credentialFor(endpoint)) console.log(`${endpoint}/d/${config.siteKey}  ${c.dim("(when signed in)")}`);
  console.log(`${dashboardUrl(endpoint, key)}  ${c.dim("(private link)")}`);
}
