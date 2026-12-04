import { cookies } from "next/headers";
import { authMode, DEV_COOKIE, devCookieOptions, mintDevSession, safeReturnPath, sameOrigin } from "@/lib/auth";

/** Local development only: sign in with just an email. Production builds return 404. */
export async function POST(request: Request): Promise<Response> {
  if (authMode() !== "dev") return new Response("Not found", { status: 404 });
  if (!sameOrigin(request)) return new Response("Cross-site request refused", { status: 403 });
  const form = await request.formData().catch(() => null);
  const email = String(form?.get("email") ?? "").trim();
  const back = safeReturnPath(String(form?.get("redirect_url") ?? ""));
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email)) {
    return Response.redirect(new URL(`/sign-in?error=email&redirect_url=${encodeURIComponent(back)}`, request.url), 303);
  }
  (await cookies()).set(DEV_COOKIE, mintDevSession(email), devCookieOptions);
  return Response.redirect(new URL(back, request.url), 303);
}
