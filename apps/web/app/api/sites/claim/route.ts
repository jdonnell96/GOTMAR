import { cookies } from "next/headers";
import { authMode, currentViewer, sameOrigin, type Viewer } from "@/lib/auth";
import { CLAIM_COOKIE, CLAIM_FINISH_PATH, claimCookieOptions, mintClaim, readClaim } from "@/lib/claim";
import { allowRequest, callerIp, tooManyRequests } from "@/lib/limits";
import { claimSite, DASHBOARD_KEY_RE } from "@/lib/store";

const CLAIMS_PER_MINUTE = 10;

function redirectTo(request: Request, path: string): Response {
  return Response.redirect(new URL(path, request.url), 303);
}

/** Attaches the site to the viewer and says where to go next. Never puts the private key in the URL. */
async function finish(dashboardKey: string, viewer: Viewer): Promise<string> {
  const { result, siteKey } = await claimSite(dashboardKey, viewer.id, viewer.email);
  if ((result === "claimed" || result === "already-yours") && siteKey) return `/d/${siteKey}?added=1`;
  return `/sites?claim=${result}`;
}

/**
 * "Save to my account" on a dashboard opened by its private link.
 * Signed in: attached at once. Signed out: remembered in a signed cookie, then on to sign-up
 * (or sign-in with mode=sign-in), which returns to GET below.
 */
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return new Response("Cross-site request refused", { status: 403 });
  if (!allowRequest("claim", callerIp(request.headers), CLAIMS_PER_MINUTE)) return tooManyRequests();
  const form = await request.formData().catch(() => null);
  const key = String(form?.get("key") ?? "");
  if (!DASHBOARD_KEY_RE.test(key)) return redirectTo(request, "/sites");
  const viewer = await currentViewer();
  if (viewer) return redirectTo(request, await finish(key, viewer));
  if (authMode() === "off") return redirectTo(request, `/d/${key}`);

  (await cookies()).set(CLAIM_COOKIE, mintClaim(key), claimCookieOptions);
  const page = form?.get("mode") === "sign-in" ? "/sign-in" : "/sign-up";
  return redirectTo(request, `${page}?redirect_url=${encodeURIComponent(CLAIM_FINISH_PATH)}`);
}

/** Back from sign-up or sign-in: attach the remembered site and open it. */
export async function GET(request: Request): Promise<Response> {
  if (!allowRequest("claim", callerIp(request.headers), CLAIMS_PER_MINUTE)) return tooManyRequests();
  const jar = await cookies();
  const key = readClaim(jar.get(CLAIM_COOKIE)?.value);
  if (!key) return redirectTo(request, "/sites");
  const viewer = await currentViewer();
  // Not signed in after all (closed the form, say): keep the claim and ask again.
  if (!viewer) return redirectTo(request, `/sign-in?redirect_url=${encodeURIComponent(CLAIM_FINISH_PATH)}`);
  jar.delete(CLAIM_COOKIE);
  return redirectTo(request, await finish(key, viewer));
}
