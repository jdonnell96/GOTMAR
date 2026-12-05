import { clerkMiddleware } from "@clerk/nextjs/server";
import { gotmar } from "@gotmar/next";
import { NextResponse } from "next/server";

// Clerk reads the session for pages and account routes. Without Clerk keys (local development),
// this passes straight through and lib/auth.ts uses the local sign-in instead.
const clerkOn = !!(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

// Gotmar tracks Gotmar. Private links (/d/<dashboard key>), CLI sign-in codes and account pages are
// never counted, not even as the page someone came from.
export default gotmar(
  {
    siteKey: "gm_c3f917d870ec1fc695fc5cbca8fba6",
    endpoint: process.env.GOTMAR_PUBLIC_URL ?? "https://getgotmar.com",
    ignore: ["/d/", "/cli/", "/sites", "/sign-in", "/sign-up", "/api/"],
  },
  clerkOn ? clerkMiddleware() : () => NextResponse.next(),
);

export const config = {
  // Not the collector, click-map or CLI-token APIs: they never use a browser session, and the
  // collector is the hot path. Crawl files (robots.txt, sitemap.xml, llms.txt) do match, so
  // crawler reads are counted.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/collect|api/clickmap|api/cli/device|api/cli/token|api/cli/me|api/cli/logout|api/cron|api/health|api/unsubscribe|.*\\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico|css|js|map|woff2?)$).*)",
  ],
};
