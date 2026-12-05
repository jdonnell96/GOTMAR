/**
 * Pro waitlist sign-up. Accepts the plain HTML form on /pro (works without JavaScript)
 * and JSON from anything else. Stores the email, optional site and what they want first.
 */
import { allowRequest, callerIp } from "@/lib/limits";
import { joinWaitlist, WAITLIST_FROM, WAITLIST_WANTS, type WaitlistEntry } from "@/lib/store";

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

function pick<T extends readonly string[]>(list: T, value: unknown): T[number] | undefined {
  return typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T[number]) : undefined;
}

function cleanSite(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const raw = value.trim().slice(0, 200);
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.hostname.includes(".") ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

export async function POST(request: Request): Promise<Response> {
  const isForm = !(request.headers.get("content-type") ?? "").includes("application/json");
  let fields: Record<string, unknown> = {};
  try {
    fields = isForm ? Object.fromEntries((await request.formData()).entries()) : await request.json();
  } catch {
    fields = {};
  }
  const back = (query: string) => Response.redirect(new URL(`/pro?${query}`, request.url), 303);
  if (!allowRequest("waitlist", callerIp(request.headers), 5)) {
    return isForm ? back("error=busy") : Response.json({ error: "rate_limited" }, { status: 429, headers: { "retry-after": "60" } });
  }

  // Hidden field people never see; form-filling bots do. Pretend it worked.
  if (typeof fields.company === "string" && fields.company) return isForm ? back("joined=1") : Response.json({ ok: true });

  const email = typeof fields.email === "string" ? fields.email.trim() : "";
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return isForm ? back("error=email") : Response.json({ error: "invalid_email" }, { status: 400 });
  }
  const entry: Omit<WaitlistEntry, "joinedAt"> = {
    email,
    site: cleanSite(fields.site),
    want: pick(WAITLIST_WANTS, fields.want),
    from: pick(WAITLIST_FROM, fields.from) ?? (isForm ? "pro" : "api"),
  };
  const result = await joinWaitlist(entry);
  if (result === "full") return isForm ? back("error=busy") : Response.json({ error: "waitlist_full" }, { status: 503 });
  return isForm ? back(`joined=1${result === "updated" ? "&again=1" : ""}`) : Response.json({ ok: true, result });
}
