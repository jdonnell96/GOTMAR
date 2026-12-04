import { cookies } from "next/headers";
import { authMode, DEV_COOKIE, sameOrigin } from "@/lib/auth";

export async function POST(request: Request): Promise<Response> {
  if (authMode() !== "dev") return new Response("Not found", { status: 404 });
  if (!sameOrigin(request)) return new Response("Cross-site request refused", { status: 403 });
  (await cookies()).delete(DEV_COOKIE);
  return Response.redirect(new URL("/", request.url), 303);
}
