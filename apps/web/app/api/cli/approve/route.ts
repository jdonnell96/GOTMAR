import { approveDevice, normalizeUserCode } from "@/lib/cli-auth";
import { currentViewer, sameOrigin, signInPath } from "@/lib/auth";

/** Step 2 of `gotmar login`: the signed-in person approves the code shown in their terminal. */
export async function POST(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const code = normalizeUserCode(String(form?.get("code") ?? ""));
  const to = (path: string) => Response.redirect(new URL(path, request.url), 303);
  if (!code) return to("/cli/authorize?error=code");
  if (!sameOrigin(request)) return new Response("Cross-site request refused", { status: 403 });
  const viewer = await currentViewer();
  if (!viewer) return to(signInPath(`/cli/authorize?code=${code}`));
  const ok = await approveDevice(code, viewer);
  return to(`/cli/authorize?code=${code}&${ok ? "approved=1" : "error=expired"}`);
}
