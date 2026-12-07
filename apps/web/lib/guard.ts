/**
 * SSRF guard for the hosted audit: the server fetches user-supplied URLs, so refuse
 * private/internal addresses (cloud metadata, localhost, LAN) and re-check every redirect.
 * Local development allows private hosts so you can audit the demo app on localhost.
 *
 * DNS rebinding: the address is checked inside the connection's own DNS lookup (an undici Agent
 * with a custom `lookup`), so the IP that was checked is the IP we connect to. There is no gap
 * between "resolve and check" and "connect" for an attacker's DNS to change the answer in.
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

const allowPrivate = () => process.env.GOTMAR_ALLOW_PRIVATE === "1" || process.env.NODE_ENV !== "production";

export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (v6.startsWith("::ffff:")) {
    const tail = v6.slice(7);
    if (isIP(tail) === 4) return isPrivateIp(tail);
    // ::ffff:7f00:1 style: rebuild the IPv4 address from the last 32 bits.
    const m = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (m) {
      const hi = parseInt(m[1], 16);
      const lo = parseInt(m[2], 16);
      return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return true;
  }
  return (
    v6 === "::1" ||
    v6 === "::" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe8") ||
    v6.startsWith("fe9") ||
    v6.startsWith("fea") ||
    v6.startsWith("feb") ||
    v6.startsWith("64:ff9b:") || // NAT64 can reach IPv4 private ranges
    v6.startsWith("2002:") // 6to4 embeds an IPv4 address
  );
}

export class BlockedUrlError extends Error {}

const NOT_PUBLIC = "That address is not on the public internet.";

/** Scheme, port and literal-IP checks. Hostnames are checked at connect time (pinnedAgent). */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new BlockedUrlError("Only http and https URLs can be audited.");
  if (allowPrivate()) return url;
  if (url.username || url.password) throw new BlockedUrlError("URLs with credentials can't be audited.");
  if (url.port && url.port !== "80" && url.port !== "443") throw new BlockedUrlError("Only standard ports can be audited.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivateIp(host)) throw new BlockedUrlError(NOT_PUBLIC);
  if (/^localhost$|\.localhost$|\.internal$|\.local$/i.test(host)) throw new BlockedUrlError(NOT_PUBLIC);
  return url;
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** DNS lookup used for the actual connection: refuses if any resolved address is private. */
export function checkedLookup(hostname: string, options: { all?: boolean; family?: number } | number, callback: LookupCb): void {
  const opts = typeof options === "number" ? { family: options } : (options ?? {});
  dnsLookup(hostname, { all: true, family: opts.family ?? 0 }, (err, addresses) => {
    if (err) return callback(err, "");
    if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) {
      return callback(Object.assign(new BlockedUrlError(NOT_PUBLIC), { code: "EBLOCKED" }), "");
    }
    if (opts.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

let agent: Agent | null = null;
const pinnedAgent = () => (agent ??= new Agent({ connect: { lookup: checkedLookup as never, timeout: 10_000 } }));

function unwrap(err: unknown): never {
  let e: unknown = err;
  for (let i = 0; i < 4 && e; i++) {
    if (e instanceof BlockedUrlError || (e as { code?: string }).code === "EBLOCKED") throw new BlockedUrlError(NOT_PUBLIC);
    e = (e as { cause?: unknown }).cause;
  }
  throw err;
}

/** fetch() that validates the target and each redirect hop. Pass as AuditOptions.fetch. */
export const guardedFetch: typeof fetch = async (input, init) => {
  let current = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  for (let hop = 0; hop < 6; hop++) {
    await assertPublicUrl(current);
    let res: Response;
    if (allowPrivate()) {
      res = await fetch(current, { ...init, redirect: "manual" });
    } else {
      try {
        res = (await undiciFetch(current, { ...(init as object), redirect: "manual", dispatcher: pinnedAgent() })) as unknown as Response;
      } catch (err) {
        unwrap(err);
      }
    }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      // Release the redirect's connection now instead of when it's garbage-collected.
      await res.body?.cancel().catch(() => undefined);
      current = new URL(location, current).href;
      continue;
    }
    // Expose the final URL like a followed fetch would.
    Object.defineProperty(res, "url", { value: current });
    return res;
  }
  throw new BlockedUrlError("Too many redirects.");
};
