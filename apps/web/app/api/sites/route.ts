import { CLI_TOKEN_RE, userForRequest } from "@/lib/cli-auth";
import { allowRequest, callerIp, markKnown, tooManyRequests } from "@/lib/limits";
import { cleanProfile, DASHBOARD_KEY_RE, mergeProfile, registerSite, setSiteUrl, SITE_KEY_RE } from "@/lib/store";

/**
 * Called by `npx gotmar init`. The dashboard key proves the CLI created the site. With a CLI token
 * (after `gotmar login`) the site is also added to that account; without one it has only its private link.
 */
export async function POST(request: Request): Promise<Response> {
  if (!allowRequest("sites", callerIp(request.headers), 30)) return tooManyRequests();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const siteKey = typeof body?.siteKey === "string" ? body.siteKey : "";
  const dashboardKey = typeof body?.dashboardKey === "string" ? body.dashboardKey : "";
  const name = typeof body?.name === "string" ? body.name : "";
  if (!SITE_KEY_RE.test(siteKey) || !DASHBOARD_KEY_RE.test(dashboardKey)) {
    return Response.json({ error: "invalid keys" }, { status: 400 });
  }
  const sentToken = CLI_TOKEN_RE.test(request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const user = sentToken ? await userForRequest(request) : null;
  if (sentToken && !user) {
    return Response.json({ error: "Your CLI sign-in has expired or was revoked. Run `npx gotmar login` again." }, { status: 401 });
  }
  const result = await registerSite(siteKey, dashboardKey, name || "My app", user?.id, user?.email);
  if (result === "conflict") {
    return Response.json({ error: "This site key is registered with a different dashboard key." }, { status: 409 });
  }
  if (result === "owned-by-other") {
    return Response.json({ error: "This site belongs to a different Gotmar account." }, { status: 409 });
  }
  markKnown(siteKey);
  // The profile from gotmar.config.json fills in blanks only: edits made on the dashboard win.
  if (body?.profile) await mergeProfile(siteKey, cleanProfile(body.profile));
  // Same for the site address: gotmar.config.json's siteUrl fills it in only if none is set.
  if (body?.siteUrl) await setSiteUrl(siteKey, body.siteUrl, true);
  return Response.json({ ok: true, status: result, account: user?.email ?? null }, { status: result === "created" ? 201 : 200 });
}
