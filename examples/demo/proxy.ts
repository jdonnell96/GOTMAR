import { NextResponse, type NextRequest } from "next/server";
import { gotmar } from "@gotmar/next";

// Stands in for an existing proxy such as Clerk's clerkMiddleware(): it guards /dashboard
// and adds a header. Gotmar wraps it, so both run on every request.
function existingProxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/dashboard")) {
    return NextResponse.redirect(new URL("/pricing", request.url));
  }
  const res = NextResponse.next();
  res.headers.set("x-existing-proxy", "ran");
  return res;
}

// trackLocalhost is only for this local demo; real apps leave it off so dev traffic is ignored.
export default gotmar(
  { siteKey: "gm_1feec041470a08b3d66690cf884bc3", endpoint: "http://localhost:3000", trackLocalhost: true },
  existingProxy,
);

export const config = {
  // Track pages and crawl files; skip Next.js internals and static assets.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico|css|js|map|woff2?)$).*)"],
};
