import { DEVICE_TTL_MS, POLL_INTERVAL_S, startDevice } from "@/lib/cli-auth";
import { allowRequest, callerIp, tooManyRequests } from "@/lib/limits";

/** Step 1 of `gotmar login`: a device code for the CLI and a short code for the person. */
export async function POST(request: Request): Promise<Response> {
  if (!allowRequest("cli-device", callerIp(request.headers), 10)) return tooManyRequests();
  const started = await startDevice();
  if (!started) return tooManyRequests();
  const { deviceCode, userCode } = started;
  const origin = new URL(request.url).origin;
  return Response.json({
    deviceCode,
    userCode,
    verificationUrl: `${origin}/cli/authorize?code=${userCode}`,
    interval: POLL_INTERVAL_S,
    expiresIn: DEVICE_TTL_MS / 1000,
  });
}
