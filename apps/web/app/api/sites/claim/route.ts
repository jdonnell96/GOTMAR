import { currentViewer, sameOrigin, signInPath } from "@/lib/auth";
import { claimSite, DASHBOARD_KEY_RE } from "@/lib/store";

/** "Add to my account" on a dashboard opened by its private link. */
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return new Response("Cross-site request refused", { status: 403 });
  const form = await request.formData().catch(() => null);
  const key = String(form?.get("key") ?? "");
  const to = (path: string) => Response.redirect(new URL(path, request.url), 303);
  if (!DASHBOARD_KEY_RE.test(key)) return to("/sites");
  const viewer = await currentViewer();
  if (!viewer) return to(signInPath(`/d/${key}`));
  const { result, siteKey } = await claimSite(key, viewer.id, viewer.email);
  if (result === "claimed" || result === "already-yours") return to(`/d/${siteKey}?added=1`);
  return to(`/d/${key}?claim=${result}`);
}
