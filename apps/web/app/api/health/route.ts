import { backend } from "@/lib/db";

// Uptime monitors call this. It checks storage and reports which required settings are missing,
// without revealing any values.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const missing = [
    !process.env.DATABASE_URL && "DATABASE_URL",
    !process.env.GOTMAR_SECRET && "GOTMAR_SECRET",
    !process.env.CRON_SECRET && "CRON_SECRET",
    !process.env.RESEND_API_KEY && "RESEND_API_KEY",
    !(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) && "CLERK keys",
  ].filter(Boolean);
  try {
    const db = backend();
    await db.ping();
    return Response.json({ ok: true, storage: db.kind, missing }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    // Host and port only (never the user or password), in the server log rather than the public response.
    let target = "unparseable DATABASE_URL";
    try {
      const u = new URL(process.env.DATABASE_URL ?? "");
      target = `${u.hostname}:${u.port || "5432"}`;
    } catch {}
    console.error(`[health] storage check failed (${target}): ${describe(err)}`);
    return Response.json({ ok: false, error: describe(err), missing }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

/** A useful, value-free reason. Connection failures are often an AggregateError with an empty message. */
function describe(err: unknown): string {
  const e = err as { message?: string; code?: string; errors?: Array<{ code?: string; message?: string }> };
  const inner = (e.errors ?? []).map((x) => x.code ?? x.message).filter(Boolean);
  const reason = e.message || e.code || inner.join(", ") || "unknown error";
  if (inner.includes("ENETUNREACH") || inner.includes("EHOSTUNREACH") || e.code === "ENETUNREACH") {
    return `${reason}: the database host isn't reachable over IPv4. On Supabase, use the Transaction pooler URI (port 6543), not the direct connection.`;
  }
  return reason;
}
