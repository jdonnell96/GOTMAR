import { SITE_KEY_RE, updateSite } from "@/lib/store";
import { verifyUnsubscribeToken } from "@/lib/token";

/**
 * Monday-note unsubscribe.
 * - POST is RFC 8058 one-click (mail apps send it from the List-Unsubscribe header) and the form below.
 * - GET only shows a confirm button, so link scanners that open every URL don't unsubscribe people.
 */
const page = (body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Gotmar emails</title></head>
<body style="font-family:system-ui,sans-serif;max-width:480px;margin:64px auto;padding:0 20px;line-height:1.5;color:#16150f">${body}</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer" } },
  );

function params(url: URL, form?: FormData) {
  const s = String(form?.get("s") ?? url.searchParams.get("s") ?? "");
  const t = String(form?.get("t") ?? url.searchParams.get("t") ?? "");
  return { s, t, ok: SITE_KEY_RE.test(s) && /^[\w-]{10,64}$/.test(t) && verifyUnsubscribeToken(s, t) };
}

export async function GET(request: Request): Promise<Response> {
  const { s, t, ok } = params(new URL(request.url));
  if (!ok) return page("<h1>Link not valid</h1><p>This unsubscribe link is broken or out of date. You can turn the email off from your dashboard instead.</p>", 400);
  return page(`<h1>Stop the Monday note?</h1><p>You won't get the weekly email for this site any more. Your dashboard keeps working.</p>
<form method="post"><input type="hidden" name="s" value="${s}"><input type="hidden" name="t" value="${t}">
<button type="submit" style="font:inherit;padding:10px 16px;border-radius:8px;border:0;background:#ff5b14;color:#fff;font-weight:600;cursor:pointer">Stop these emails</button></form>`);
}

export async function POST(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => undefined);
  const { s, ok } = params(new URL(request.url), form);
  if (!ok) return page("<h1>Link not valid</h1>", 400);
  await updateSite(s, (site) => {
    site.emailOff = true;
  });
  return page("<h1>Done</h1><p>You won't get the Monday note for this site any more.</p>");
}
