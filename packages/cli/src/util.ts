import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const DEFAULT_ENDPOINT = "https://getgotmar.com";
export const CONFIG_FILE = "gotmar.config.json";
export const ENV_FILE = ".env.local";

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const wrap = (code: string) => (s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
export const c = {
  bold: wrap("1"),
  dim: wrap("2"),
  red: wrap("31"),
  green: wrap("32"),
  yellow: wrap("33"),
  blue: wrap("34"),
  cyan: wrap("36"),
};

export interface GotmarConfig {
  siteKey: string;
  indexNowKey: string;
  endpoint: string;
  /** Production URL, e.g. https://example.com. Needed for indexnow. */
  siteUrl?: string;
  /** What the product is and who it's for. Your agent fills this in (GOTMAR.md); init sends it to the dashboard. */
  profile?: {
    oneLiner?: string;
    category?: string;
    audience?: string;
    keywords?: string[];
    competitors?: string[];
    questions?: string[];
  };
}

export function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
}

export function loadConfig(dir: string): GotmarConfig | null {
  return readJson<GotmarConfig>(join(dir, CONFIG_FILE));
}

export function saveConfig(dir: string, config: GotmarConfig): void {
  writeFileSync(join(dir, CONFIG_FILE), JSON.stringify(config, null, 2) + "\n");
}

export function readEnvValue(dir: string, key: string): string | null {
  const path = join(dir, ENV_FILE);
  if (!existsSync(path)) return null;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && m[1] === key) return m[2].trim().replace(/^["']|["']$/g, "").trim();
  }
  return null;
}

export function appendEnvValue(dir: string, key: string, value: string, comment: string): void {
  const path = join(dir, ENV_FILE);
  const existing = existsSync(path) ? readFileSync(path, "utf8") : "";
  const sep = existing && !existing.endsWith("\n") ? "\n" : "";
  writeFileSync(path, `${existing}${sep}# ${comment}\n${key}=${value}\n`);
}

export function parseArgs(argv: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const [name, inline] = arg.slice(2).split("=", 2);
      if (inline !== undefined) flags[name] = inline;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--")) flags[name] = argv[++i];
      else flags[name] = true;
    } else positional.push(arg);
  }
  return { positional, flags };
}

export function dashboardUrl(endpoint: string, dashboardKey: string): string {
  return `${endpoint.replace(/\/$/, "")}/d/${dashboardKey}`;
}
