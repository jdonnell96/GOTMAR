import { userForRequest } from "@/lib/cli-auth";
import { listSitesByOwner } from "@/lib/store";

/** `gotmar whoami`. */
export async function GET(request: Request): Promise<Response> {
  const user = await userForRequest(request);
  if (!user) return Response.json({ error: "not signed in" }, { status: 401 });
  const sites = await listSitesByOwner(user.id);
  return Response.json({ email: user.email, sites: sites.map((s) => ({ name: s.name, siteKey: s.siteKey })) });
}
