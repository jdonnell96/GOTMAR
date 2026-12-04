import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Clerk reads the session for pages and account routes. Without Clerk keys (local development),
// this passes straight through and lib/auth.ts uses the local sign-in instead.
const clerkOn = !!(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export default clerkOn ? clerkMiddleware() : () => NextResponse.next();

export const config = {
  // Not the collector, click-map or CLI-token APIs: they never use a browser session, and the
  // collector is the hot path.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/collect|api/clickmap|api/cli/device|api/cli/token|api/cli/me|api/cli/logout|api/cron|api/health|api/unsubscribe|.*\\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico|css|js|map|woff2?|txt|xml)$).*)",
  ],
};
