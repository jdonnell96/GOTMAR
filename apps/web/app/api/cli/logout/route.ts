import { revokeToken } from "@/lib/cli-auth";

/** `gotmar logout`: the token stops working everywhere. */
export async function POST(request: Request): Promise<Response> {
  const revoked = await revokeToken(request);
  return Response.json({ ok: true, revoked });
}
