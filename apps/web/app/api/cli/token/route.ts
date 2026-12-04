import { pollDevice } from "@/lib/cli-auth";

/** Step 3 of `gotmar login`: the CLI polls until the person approves, then gets its token once. */
export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { deviceCode?: unknown } | null;
  const deviceCode = typeof body?.deviceCode === "string" ? body.deviceCode : "";
  if (!/^gmdc_[a-f0-9]{48}$/.test(deviceCode)) return Response.json({ error: "invalid device code" }, { status: 400 });
  const result = await pollDevice(deviceCode);
  if (result.status !== "ok") return Response.json({ status: result.status }, { status: result.status === "pending" ? 202 : 410 });
  return Response.json({ status: "ok", token: result.token, email: result.email });
}
