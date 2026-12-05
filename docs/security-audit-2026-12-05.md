# Gotmar security audit, 5 December 2026

Scope: `apps/web` (getgotmar.com), `@gotmar/next`, `gotmar` CLI, `@gotmar/audit`, the production
Vercel, Supabase and Clerk setup. Method: code review of every route, server action and token, live
probes against production, and an end-to-end run with the published npm packages.

## Summary

| ID | Severity | Finding | Status |
|---|---|---|---|
| H1 | High | The dashboard took the site's address from visit data, which anyone with the public site key can forge | Fixed |
| M1 | Medium | No clickjacking, MIME-sniffing or referrer headers; `X-Powered-By` exposed | Fixed |
| M2 | Medium | Public endpoints that write shared documents or fetch other sites had no rate limit | Fixed |
| M3 | Medium (accepted) | Anyone with a site key can send fake analytics for that site | Documented, by design |
| L1 | Low (accepted) | Unsubscribe links never expire | Standard for one-click unsubscribe |
| L2 | Low (accepted) | The dashboard key travels in the URL | Mitigated |
| L3 | Low | `/api/health` names missing settings | Open, optional |
| L4 | Low | `apps/web/GOTMAR.md` still shows the old `gotmar-rho.vercel.app` endpoint | Open: regenerate |

## Fixed

### H1: forged visit data controlled the dashboard's links

`computeStats()` picked the most common `host` among recent hits and used it as the site's URL. Hits
are accepted from anyone who knows the site key, and the key is public (it ships in every page's proxy
config). By sending a few hundred fake hits with `host: "attacker.example"`, an attacker could make the
owner's dashboard:

- point the click map at `https://attacker.example/...?gotmar_view=<token>`, which handed the attacker
  a valid one-hour view token and framed the attacker's page inside the dashboard;
- put the attacker's domain into the tracked launch and community links the owner copies and posts;
- make the weekly job audit the attacker's site instead of the owner's.

**Fix.** Sites now store a `siteUrl` that only the owner can set:

- `gotmar init` sends it from `gotmar.config.json`, but only fills a blank;
- the new Settings field lets the owner set or change it;
- the owner's own dashboard audit fills a blank.

`siteAddress()` returns only that value, falling back to the URL of the owner's last audit. It is
used for the click map, launch, community and content links, the health page, the weekly audit, the
sidebar and the sites list. The host seen in visits is now only a hint in Settings ("Visits so far
came from …. Check that's yours before using it."). `cleanSiteUrl()` accepts only plain http(s) web
addresses: it rejects `javascript:`, `data:`, addresses with a username or password, and bare names
with no dot.

Production impact: 2 sites exist, one of them already audited, so no real owner loses links. CLI
0.1.1 does not send `siteUrl` yet; the next CLI release does (see Follow-ups).

### M1: security headers

Added to `next.config.ts` for every response:

- `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'`
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` turning off camera, microphone, geolocation, payment and USB
- `Cross-Origin-Opener-Policy: same-origin-allow-popups`

`poweredByHeader: false` removes `X-Powered-By`. A full script policy is not set yet: Clerk and
Next's inline scripts would need nonces. HSTS was already set by Vercel.

### M2: rate limits on public endpoints

`allowRequest(route, caller, perMinute)` in `lib/limits.ts` is a one-minute window per caller, held
in memory and never written to storage or logs.

| Endpoint | Limit |
|---|---|
| `/api/audit` and the `/audit` page | 6 audits a minute per IP, shared between the two |
| Dashboard "Run audit" | 2 a minute per site (each run crawls up to 26 pages) |
| `/api/cli/device` | 10 a minute per IP |
| `/api/waitlist` | 5 a minute per IP |
| `/api/sites` | 30 a minute per IP |

Hard caps keep the single-document stores bounded:

- 500 pending CLI sign-ins at a time;
- 20,000 waitlist entries.

## Accepted risks

- **M3, forged analytics.** The site key has to be public for tracking to work (the same trade-off as
  every analytics product). Forged hits can inflate counts, but after H1 they can't redirect anything.
  The per-site rate limit and the global daily cap bound the volume.
- **L1, unsubscribe links never expire.** One-click unsubscribe (RFC 8058) links have to keep working
  in old emails. They are HMAC-signed per site and can only turn the email off.
- **L2, dashboard key in the URL.** Dashboard pages send `no-referrer` and `noindex`, and now refuse
  to be framed. Signing in moves the site into an account.

## Checked and found sound

- **SSRF guard** (`lib/guard.ts`):
  - DNS is pinned on the connection itself, so there is no rebinding gap;
  - private, loopback, link-local, NAT64 and mapped addresses are refused;
  - only ports 80 and 443 are allowed, and credentials in URLs are refused;
  - each redirect hop is re-checked.
  - Live probes against production were all blocked.
- **Collector:**
  - fields are rebuilt and length-capped, and the site key must be known;
  - body size is limited: 200 KB returns 413, an unknown key 404, malformed input 400, and a wrong method 405 (all checked live).
- **`@gotmar/next` relay:**
  - GET forwards only to the fixed endpoint, with parameters encoded;
  - POST requires a same-host `Origin`;
  - ignored paths are never sent (covered by a test, and confirmed live: `/private` produced no hit).
- **Tokens:**
  - click-map view tokens are HMAC-signed with a 1-hour lifetime;
  - unsubscribe tokens are HMAC-signed;
  - comparisons are timing-safe.
- **Auth:**
  - `safeReturnPath` blocks open redirects;
  - same-origin checks guard state-changing routes;
  - every dashboard server action re-checks access with `siteForKey`.
- **CLI login:**
  - device codes have 192 bits of randomness and last 10 minutes;
  - the token is handed out once and stored hashed;
  - the approval page requires a signed-in user.
- **Supabase:** RLS is on for all four tables with no policies, so the public REST API can't read or
  write them. The app connects as the database owner.
- **Secrets:**
  - no keys appear in tracked files or git history;
  - only the empty `.env.example` was ever committed;
  - the CLI checks that `.env.local` is git-ignored before writing the dashboard key.
- **Dependencies:** `npm audit` reports 0 vulnerabilities.
- **Clerk:** production instance, email sign-in only (Google turned off).

## Test results

- Server suite:
  - 26 checks passed;
  - 4 are new: owner-only site address, `cleanSiteUrl`, the per-caller limiter and the limiter's IP handling.
- Smoke suite: 15 checks passed.
- `next build`: passes.
- CLI type check: passes.
- Local end-to-end run:
  - a forged `attacker.example` hit appeared nowhere in the dashboard;
  - Settings rejected `javascript:alert(1)`;
  - Settings saved `myapp.example/pricing` as `https://myapp.example`;
  - launch links and the click map then used it;
  - the waitlist returned 429 on the 6th request, and the device endpoint on the 11th;
  - all headers above were present.
- Production end-to-end run with the published `gotmar@0.1.1` and `@gotmar/next@0.1.0`:
  - views, the UTM campaign, the Hacker News referrer, GPTBot reads of `/`, `robots.txt`,
    `llms.txt` and `sitemap.xml`, the named click, page-to-page navigation and scroll depth all arrived;
  - dashboard totals matched.

## Follow-ups

1. Publish CLI 0.1.2 so `gotmar init` sends `siteUrl` from `gotmar.config.json`. Until then, owners
   set the address in Settings, or it fills in from their first audit.
2. Regenerate `apps/web/GOTMAR.md` (L4).
3. Optional: reduce `/api/health` to `{ ok }` for the public and keep the details behind `CRON_SECRET` (L3).
4. Later: a nonce-based script policy, once Clerk's needs are mapped.
