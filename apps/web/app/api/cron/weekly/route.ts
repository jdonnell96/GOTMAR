import { timingSafeEqual } from "node:crypto";
import { runWeekly } from "@/lib/weekly";

// Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET` (see vercel.json).
export const maxDuration = 300;
export const dynamic = "force-dynamic";

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production"; // local development only
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(request: Request): Promise<Response> {
  if (!authorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const origin = (process.env.GOTMAR_PUBLIC_URL ?? url.origin).replace(/\/$/, "");
  const only = url.searchParams.get("site") ?? undefined;
  const started = Date.now();
  const result = await runWeekly(origin, { deadline: started + (maxDuration - 45) * 1000, only });
  console.log(`[gotmar] weekly: ${JSON.stringify({ ...result, ms: Date.now() - started })}`);
  return Response.json(result);
}
