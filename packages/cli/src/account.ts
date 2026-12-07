/**
 * `gotmar login | logout | whoami`. Login is a device-code flow: the CLI shows a short code and a
 * link, the person approves it in the browser while signed in, and the CLI receives a token.
 * Tokens are stored per endpoint in ~/.gotmar/credentials.json (owner-only file permissions).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { DEFAULT_ENDPOINT, c, loadConfig } from "./util.js";

interface Credential {
  token: string;
  email: string | null;
  savedAt: string;
}
interface CredentialsFile {
  endpoints: Record<string, Credential>;
}

const configDir = () => process.env.GOTMAR_CONFIG_DIR ?? join(homedir(), ".gotmar");
const credentialsPath = () => join(configDir(), "credentials.json");
const norm = (endpoint: string) => endpoint.replace(/\/$/, "");

function readCredentials(): CredentialsFile {
  try {
    const parsed = JSON.parse(readFileSync(credentialsPath(), "utf8")) as CredentialsFile;
    return parsed && typeof parsed.endpoints === "object" ? parsed : { endpoints: {} };
  } catch {
    return { endpoints: {} };
  }
}

function writeCredentials(file: CredentialsFile): void {
  mkdirSync(configDir(), { recursive: true, mode: 0o700 });
  writeFileSync(credentialsPath(), JSON.stringify(file, null, 2), { mode: 0o600 });
}

export function credentialFor(endpoint: string): Credential | null {
  return readCredentials().endpoints[norm(endpoint)] ?? null;
}

/** --endpoint, then GOTMAR_ENDPOINT, then this project's gotmar.config.json, then getgotmar.com. */
export function endpointFrom(flags: Record<string, string | boolean>): string {
  return norm(
    (typeof flags.endpoint === "string" && flags.endpoint) ||
      process.env.GOTMAR_ENDPOINT ||
      loadConfig(resolve(process.cwd()))?.endpoint ||
      DEFAULT_ENDPOINT,
  );
}

export function openBrowser(url: string, endpoint: string): void {
  // The URL comes from the server and goes through a shell on Windows: only our own origin, and
  // no characters the shell treats specially.
  if (process.env.GOTMAR_NO_BROWSER || !url.startsWith(`${endpoint}/`) || !/^https?:\/\/[\w.:\-\/?=]+$/.test(url)) return;
  const [cmd, args] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", '""', url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true, windowsVerbatimArguments: process.platform === "win32" });
    child.on("error", () => undefined);
    child.unref();
  } catch {
    // No browser available: the printed link is enough.
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function login(flags: Record<string, string | boolean>): Promise<void> {
  const endpoint = endpointFrom(flags);
  const start = await fetch(`${endpoint}/api/cli/device`, { method: "POST", signal: AbortSignal.timeout(10000) }).catch(
    (err: Error) => {
      console.error(c.red(`✖ Could not reach ${endpoint}: ${err.message}`));
      return null;
    },
  );
  if (!start?.ok) {
    if (start) console.error(c.red(`✖ ${endpoint} refused the sign-in request (HTTP ${start.status}).`));
    process.exitCode = 1;
    return;
  }
  const device = (await start.json()) as { deviceCode: string; userCode: string; verificationUrl: string; interval: number; expiresIn: number };

  console.log(`\n${c.bold("Sign in to Gotmar")}\n`);
  console.log(`  1. Open ${c.cyan(device.verificationUrl)}`);
  console.log(`  2. Check the page shows this code, then approve: ${c.bold(device.userCode)}\n`);
  if (flags.browser !== false && flags["no-browser"] !== true) openBrowser(device.verificationUrl, endpoint);
  console.log(c.dim("Waiting for approval (Ctrl+C to cancel)…"));

  const deadline = Date.now() + device.expiresIn * 1000;
  while (Date.now() < deadline) {
    await sleep(Math.max(1, device.interval) * 1000);
    const res = await fetch(`${endpoint}/api/cli/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceCode: device.deviceCode }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!res || res.status === 202) continue;
    // Rate limited (several people signing in from one network): wait a little longer, keep polling.
    if (res.status === 429) {
      await sleep(5000);
      continue;
    }
    if (res.status === 410) break;
    const body = (await res.json().catch(() => ({}))) as { token?: string; email?: string | null };
    if (!res.ok || !body.token) {
      console.error(c.red(`✖ Sign-in failed (HTTP ${res.status}).`));
      process.exitCode = 1;
      return;
    }
    const file = readCredentials();
    file.endpoints[endpoint] = { token: body.token, email: body.email ?? null, savedAt: new Date().toISOString() };
    writeCredentials(file);
    console.log(`${c.green("✔")} Signed in as ${c.bold(body.email ?? "your account")}.`);
    const inProject = existsSync(resolve(process.cwd(), "package.json"));
    console.log(
      c.dim(
        inProject
          ? "  Run `npx gotmar init` here to add this app to your account (safe to re-run on an app you already set up)."
          : "  In an app's folder, run `npx gotmar init` to add it to your account.",
      ),
    );
    return;
  }
  console.error(c.red("✖ The code expired before it was approved. Run `npx gotmar login` again."));
  process.exitCode = 1;
}

export async function logout(flags: Record<string, string | boolean>): Promise<void> {
  const endpoint = endpointFrom(flags);
  const file = readCredentials();
  const cred = file.endpoints[endpoint];
  if (!cred) {
    console.log(`Not signed in to ${endpoint}.`);
    return;
  }
  // Revoke on the server first, so the token stops working even if a copy exists elsewhere.
  await fetch(`${endpoint}/api/cli/logout`, {
    method: "POST",
    headers: { authorization: `Bearer ${cred.token}` },
    signal: AbortSignal.timeout(10000),
  }).catch(() => console.log(c.yellow(`! Could not reach ${endpoint} to revoke the token; removed it from this computer only.`)));
  delete file.endpoints[endpoint];
  writeCredentials(file);
  console.log(`${c.green("✔")} Signed out of ${endpoint}.`);
}

export async function whoami(flags: Record<string, string | boolean>): Promise<void> {
  const endpoint = endpointFrom(flags);
  const cred = credentialFor(endpoint);
  if (!cred) {
    console.log(`Not signed in to ${endpoint}. Run ${c.cyan("npx gotmar login")}.`);
    process.exitCode = 1;
    return;
  }
  const res = await fetch(`${endpoint}/api/cli/me`, { headers: { authorization: `Bearer ${cred.token}` }, signal: AbortSignal.timeout(10000) }).catch(
    () => null,
  );
  if (res?.status === 401) {
    console.log(c.yellow(`Your sign-in to ${endpoint} has expired or was revoked. Run \`npx gotmar login\`.`));
    process.exitCode = 1;
    return;
  }
  if (!res?.ok) {
    console.log(`Signed in as ${cred.email ?? "unknown"} (couldn't reach ${endpoint} to check).`);
    return;
  }
  const me = (await res.json()) as { email: string | null; sites: Array<{ name: string; siteKey: string }> };
  console.log(`Signed in to ${endpoint} as ${c.bold(me.email ?? "your account")}.`);
  console.log(me.sites.length ? `Sites:\n${me.sites.map((s) => `  ${s.name}  ${c.dim(`${endpoint}/d/${s.siteKey}`)}`).join("\n")}` : "No sites yet.");
}
