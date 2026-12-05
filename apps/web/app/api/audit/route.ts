import { runAudit, toAgentPrompt } from "@gotmar/audit";
import { BlockedUrlError, guardedFetch } from "@/lib/guard";
import { allowRequest, AUDITS_PER_MINUTE, callerIp, tooManyRequests } from "@/lib/limits";

/** Free audit API, so agents can run it with curl: GET /api/audit?url=https://example.com */
export async function GET(request: Request): Promise<Response> {
  const target = new URL(request.url).searchParams.get("url");
  if (!target) return Response.json({ error: "Pass ?url=" }, { status: 400 });
  if (!allowRequest("audit", callerIp(request.headers), AUDITS_PER_MINUTE)) return tooManyRequests();
  try {
    const report = await runAudit(target, { fetch: guardedFetch });
    return Response.json({ ...report, agentPrompt: toAgentPrompt(report) });
  } catch (err) {
    const status = err instanceof BlockedUrlError ? 400 : 500;
    return Response.json({ error: (err as Error).message }, { status });
  }
}
