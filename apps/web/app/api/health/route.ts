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
    return Response.json({ ok: false, error: (err as Error).message, missing }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
