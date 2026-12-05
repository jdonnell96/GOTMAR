# @gotmar/next

Gotmar for Next.js (14, 15 and 16, App Router). It counts visits, referrers and AI crawlers on the server, counts clicks with a small script, and adds sitemap, robots, llms.txt and IndexNow helpers.

There's no cookie, no browser storage and no visitor ID, and IP addresses and user agents are never stored.

You usually don't install this by hand: run `npx gotmar init` in your app and have your coding agent follow the `GOTMAR.md` it writes. Docs: https://getgotmar.com/docs

## Tracking: the one line

`proxy.ts` (Next 16) or `middleware.ts` (Next 14–15):

```ts
import { gotmar } from "@gotmar/next";

export default gotmar({ siteKey: "gm_..." });

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico|css|js|map|woff2?)$).*)"],
};
```

If you already have a proxy or middleware, wrap it with `gotmar({ siteKey }, clerkMiddleware())`. Each visit is sent after the response goes out (`waitUntil`), so pages aren't held up. Visits from localhost are ignored unless you pass `trackLocalhost: true`.

Options: `siteKey`, `endpoint` (defaults to https://getgotmar.com), `trackLocalhost`, `ignore` (path prefixes or regexes) and `debug`.

## Clicks and scroll depth (optional)

```tsx
import { GotmarScript } from "@gotmar/next/script";

// in app/layout.tsx, inside <body>
<GotmarScript />
```

- The script sends to `/_gotmar` on your own site, and the proxy relays it, so keep `/_gotmar` in your matcher.
- It never reads form fields. Mark any element that shows personal details with `data-gotmar-ignore`.
- Give calls to action stable names with `data-gotmar="signup-cta"`.

## Events from server code

```ts
import { gotmarEvent } from "@gotmar/next";

await gotmarEvent("signup", { siteKey: "gm_..." });
await gotmarEvent("purchase", { siteKey: "gm_...", props: { amount: 29 } });
```

Never put personal data in event names or properties.

## SEO helpers

| Function | Use it in |
| --- | --- |
| `gotmarSitemap({ baseUrl, routes })` | `app/sitemap.ts` |
| `gotmarRobots({ baseUrl, blockAITraining? })` | `app/robots.ts` (allows AI search crawlers) |
| `gotmarLlmsTxt(opts)` | `app/llms.txt/route.ts` |
| `gotmarIndexNowKey(key)` | `app/[key].txt/route.ts` for IndexNow |
| `gotmarJsonLd(data)` | a `<script type="application/ld+json">` in your layout |

`classifyBot`, `classifySource` and `deviceFromUa` are exported too.
