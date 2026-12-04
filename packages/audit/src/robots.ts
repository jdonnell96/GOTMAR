/**
 * Minimal robots.txt parser following RFC 9309 semantics:
 * - groups are matched by product token (case-insensitive)
 * - if no specific group matches, the "*" group applies
 * - the longest matching rule wins; on a tie, Allow wins
 * - "*" wildcards and "$" end anchors are supported in paths
 */

export interface RobotsRule {
  allow: boolean;
  path: string;
}

export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

export interface ParsedRobots {
  groups: RobotsGroup[];
  sitemaps: string[];
}

export function parseRobots(text: string): ParsedRobots {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }

    lastWasAgent = false;
    if (field === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    if (!current) continue;
    if (field === "allow" || field === "disallow") {
      // An empty Disallow means "allow everything" and adds no rule.
      if (value === "" && field === "disallow") continue;
      current.rules.push({ allow: field === "allow", path: value });
    }
  }

  return { groups, sitemaps };
}

function ruleMatches(rulePath: string, path: string): boolean {
  if (rulePath === "") return false;
  const anchored = rulePath.endsWith("$");
  const body = anchored ? rulePath.slice(0, -1) : rulePath;
  const pattern = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp("^" + pattern + (anchored ? "$" : "")).test(path);
}

/** Returns the groups that apply to a given crawler product token. */
function groupsFor(robots: ParsedRobots, token: string): RobotsGroup[] {
  const t = token.toLowerCase();
  const specific = robots.groups.filter((g) => g.agents.some((a) => a !== "*" && a === t));
  if (specific.length) return specific;
  return robots.groups.filter((g) => g.agents.includes("*"));
}

export function isAllowed(robots: ParsedRobots, token: string, path = "/"): boolean {
  const rules = groupsFor(robots, token).flatMap((g) => g.rules);
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    if (!ruleMatches(rule.path, path)) continue;
    if (
      !best ||
      rule.path.length > best.path.length ||
      (rule.path.length === best.path.length && rule.allow && !best.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}
