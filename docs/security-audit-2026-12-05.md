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
| L4 | Low | `apps/web/GOTMAR.md` still shows the old `gotmar-rho.vercel.app` endpoint | Fixed: regenerated, no old endpoint left |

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
2. ~~Regenerate `apps/web/GOTMAR.md` (L4).~~ Done.
3. Optional: reduce `/api/health` to `{ ok }` for the public and keep the details behind `CRON_SECRET` (L3).
4. Later: a nonce-based script policy, once Clerk's needs are mapped.

---

## Second pass (same day): account linking, CLI sign-in, first-run setup

Scope: the private-link-to-account flow, which was reported broken; `gotmar login`; and the new
first-run setup checklist, which makes Gotmar's server fetch sites and call IndexNow by itself.

### Fixed

#### H2: the same-site check refused the owner's own form posts

Dashboard, Monday-note and CLI-approval pages send `Referrer-Policy: no-referrer` so the private key
never reaches another site's logs. Under that policy browsers send `Origin: null` on same-site form
posts. `sameOrigin()` compared `Origin` with the request host, so it answered 403 to:

- **Add to my account** on a private dashboard link (the reported bug);
- **Approve** on `/cli/authorize`, which means `gotmar login` could not finish in production.

curl-based tests had passed because curl sends whatever `Origin` it is given.

Fix (`lib/origin.ts`): trust `Sec-Fetch-Site`, which the browser sets and page scripts cannot change;
only `same-origin` passes. `Origin` is the fallback for clients that send no `Sec-Fetch-Site`, and a
request with neither is refused. The check is no weaker: `cross-site`, `same-site` (a sibling
subdomain) and `none` are all refused.

#### M3: the private key travelled in sign-in URLs, and new accounts lost the site

The old flow sent a signed-out person to `/sign-in?redirect_url=/d/<private key>`. The key then sat in
browser history and in Clerk's redirect handling. Someone who clicked Clerk's "Sign up" link lost the
return address (Clerk carries it in the URL fragment, which the server never sees) and landed on an
empty **Your sites** page. Even on the happy path a second click was needed after signing in.

Fix (`lib/claim.ts`, `app/api/sites/claim/route.ts`):

- **Create free account** and **Sign in** on the private link post the key, same-origin, to
  `/api/sites/claim`. Signed out, the server stores it in a cookie and redirects to sign-up or sign-in
  with `redirect_url=/api/sites/claim` (no key in any URL).
- The cookie is `key.expiry.HMAC-SHA256`, signed with `GOTMAR_SECRET`, HttpOnly, SameSite=Lax, Secure
  in production, and valid for 30 minutes. `readClaim` rejects a wrong shape, a past or far-future
  expiry and a bad signature, using a constant-time compare.
- After sign-in, `GET /api/sites/claim` reads the cookie, deletes it, attaches the site and opens its
  dashboard. `/sites` also finishes a waiting claim, so every path Clerk can take ends in the same place.
- Finishing with a GET is safe because the cookie can only be set by a same-origin POST that carried
  the private key. Another site cannot plant a claim, and a forged cookie fails the signature.
- The claim endpoint allows 10 requests a minute per IP.

#### M4: an owner could not shut a leaked private link

The private link kept working forever after a site was added to an account. Settings now has a
**Private link** switch, owner only. Off means `/d/gmd_…` answers the same 404 as a missing site for
everyone but the signed-in owner. Tracking and `gotmar init` re-runs are unaffected.

#### L5: the owner's email was shown to anyone holding the private link

Settings showed the Monday-note address in full. Viewers who are not the signed-in owner now see it
masked (`j•••@e•••.com`).

#### L6: CLI tokens never expired

`gmu_…` tokens were valid until revoked. They now expire 180 days after issue, and expired ones are
pruned when a new token is issued. `/api/cli/approve` allows 10 a minute per account and
`/api/cli/token` 60 a minute per IP. Pending device codes are capped at 500.

#### L7: automatic audits could be aimed at one host

The setup checklist runs the first audit by itself when a site's first visit arrives. Site registration
is open and visit data can be forged, so many throwaway sites pointed at one address could have made
Gotmar crawl that address repeatedly (up to 26 fetches per site). `autoSetup` now allows 2 automatic
runs a minute per target host, and each site still gets only one automatic run ever.

### New server-side behaviour, checked

- **First audit and Bing submission (`lib/auto-setup.ts`, `lib/indexnow.ts`):**
  - every fetch goes through the SSRF-guarded fetcher;
  - the address is the owner-set one (H1), never a host taken from visit data;
  - IndexNow gets only sitemap URLs on the site's own host (2,000 at most), with the key the site
    itself serves. Gotmar holds no IndexNow secret, and a site that doesn't serve the key file gets nothing sent.
- **Manual buttons:** **Send my pages to Bing** and **Check my site** need the dashboard key or the
  owner's session, and each allows 2 runs a minute per site.
- **Live refresh:** the checklist re-reads the dashboard every 5 seconds only while a step is waiting,
  only while the tab is visible, and for 20 minutes at most.
- **Audit errors:** a bad or private address now returns to Site health with a message instead of an
  unhandled server error.

### Checked and found sound (second pass)

- No link on any dashboard page is built from visit data.
- `/cli/authorize` tells the person to check that the code matches their terminal before approving.
- `/api/cron/weekly` compares its secret in constant time.
- `/api/unsubscribe` validates its inputs before placing them in HTML.
- Supabase: row-level security is on for all four tables, with no policies, so only the server's
  connection can read them.
- No secrets in git history or in the client bundle.

### Accepted risks added

- **First claim wins.** Whoever first opens a private link while signed in owns the site. If the wrong
  person does, there is no self-service way back: it needs a manual change in the database. Mitigation:
  the link is printed only in the owner's terminal and stored in `.env.local`.
- **Open registration.** Anyone can register unowned sites (30 a minute per IP). They hold no data until
  hits arrive and are capped per site per day.
- **In-memory rate limits** are per serverless instance (already noted under M2).

### Test results (second pass)

- Server suite: 33 checks passed. 7 are new:
  - claim cookie (round trip; expired, edited, forged and malformed values refused);
  - `sameOrigin` (including the real browser case, `Sec-Fetch-Site: same-origin` with `Origin: null`);
  - CLI sign-in on both storage backends (one token per approval, expiry at 180 days);
  - Bing submission with a fake site (success, missing key file, HTML in place of a key, missing sitemap, IndexNow 403);
  - the setup checklist's step states and timestamps.
- Smoke suite: 15 checks passed. `next build` and both type checks pass.
- Local browser run (the app's email-only development sign-in, made-up `@example.test` addresses):
  - private link → **Create free account** → sign in → the site's dashboard with "Added to your account", in one go;
  - signed in already → **Add to my account** → the same, one click;
  - a second account got "already in another Gotmar account" and a 404 on the account URL;
  - with the private link off, signed-out visitors and other accounts got 404;
  - `gotmar login` → approve in the browser → `whoami`, `init` and `logout` worked;
  - after one test visit the checklist went from 1 to 3 of 6 done without a reload, each with its time.
- **Not tested:** the live Clerk sign-up and `gotmar login` against production (they need a real
  account and its verification code), and a successful IndexNow submission from a public site (covered
  by the fake-site test only).

### Follow-ups added

5. After deploy, sign up once on production through a private link and run `npx gotmar login`.
6. Publish CLI 0.1.2: it sends the site address at registration and opens the dashboard on first run.
7. Consider a "this isn't my site" release for a wrongly claimed site.

