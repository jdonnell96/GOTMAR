import { pollDevice } from "@/lib/cli-auth";
import { allowRequest, callerIp, tooManyRequests } from "@/lib/limits";

/** Step 3 of `gotmar login`: the CLI polls until the person approves, then gets its token once. */
export async function POST(request: Request): Promise<Response> {
  // The CLI polls every 3 seconds; each poll is a locked read of the shared document.
  if (!allowRequest("cli-token", callerIp(request.headers), 60)) return tooManyRequests();
  const body = (await request.json().catch(() => null)) as { deviceCode?: unknown } | null;
  const deviceCode = typeof body?.deviceCode === "string" ? body.deviceCode : "";
  if (!/^gmdc_[a-f0-9]{48}$/.test(deviceCode)) return Response.json({ error: "invalid device code" }, { status: 400 });
  const result = await pollDevice(deviceCode);
  if (result.status !== "ok") return Response.json({ status: result.status }, { status: result.status === "pending" ? 202 : 410 });
  return Response.json({ status: "ok", token: result.token, email: result.email });
}
