/**
 * Outgoing email (the Monday note). Sends through Resend's HTTP API when RESEND_API_KEY is set.
 * Without a key: in development the message is written to <data dir>/outbox so you can read it;
 * in production nothing is sent and the weekly job reports "email not configured".
 */
import { promises as fs } from "node:fs";
import path from "node:path";

export interface NoteEmail {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderNoteEmail(input: {
  siteName: string;
  /** `todo` is the one fix for the week, written for a coding agent: shown after the paragraphs, as in the dashboard preview. */
  note: { subject: string; paragraphs: string[]; todo?: string | null };
  dashboardUrl: string;
  unsubscribeUrl: string;
}): NoteEmail {
  const { siteName, note, dashboardUrl, unsubscribeUrl } = input;
  const paragraphs = note.paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.55">${esc(p)}</p>`).join("");
  const todo = note.todo
    ? `<p style="margin:18px 0 6px;font-weight:700">One thing to do this week</p>
<div style="background:#f3f1ea;border-radius:8px;padding:12px 14px;line-height:1.5;font-size:14px">${esc(note.todo)}</div>
<p style="margin:8px 0 0;font-size:13px;color:#6b6858">Paste it into your coding agent, or open the dashboard and copy the full fix list.</p>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#fbfaf7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#16150f">
<div style="max-width:560px;margin:0 auto;padding:28px 22px">
<div style="font-weight:800;font-size:18px;margin-bottom:18px">Gotmar · ${esc(siteName)}</div>
<p style="margin:0 0 14px">Hi,</p>
${paragraphs}${todo}
<p style="margin:22px 0"><a href="${esc(dashboardUrl)}" style="background:#ff5b14;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600;display:inline-block">Open your dashboard</a></p>
<p style="margin:28px 0 0;font-size:12px;color:#6b6858">You get this because ${esc(siteName)} is in your Gotmar account. <a href="${esc(unsubscribeUrl)}" style="color:#6b6858">Stop these emails</a>.</p>
</div></body></html>`;
  const todoText = note.todo ? ["One thing to do this week:", note.todo, "(Paste it into your coding agent.)", ""] : [];
  const text = ["Hi,", "", ...note.paragraphs.flatMap((p) => [p, ""]), ...todoText, `Open your dashboard: ${dashboardUrl}`, "", `Stop these emails: ${unsubscribeUrl}`].join("\n");
  return {
    subject: note.subject,
    html,
    text,
    // RFC 8058 one-click unsubscribe, which Gmail and Yahoo expect from bulk senders.
    headers: { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

export type SendResult = "sent" | "outbox" | "not-configured" | "failed";

export async function sendEmail(to: string, msg: NoteEmail): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "Gotmar <monday@getgotmar.com>";
  if (!key) {
    if (process.env.NODE_ENV === "production") return "not-configured";
    const dir = path.join(process.env.GOTMAR_DATA_DIR ?? path.join(process.cwd(), ".data"), "outbox");
    await fs.mkdir(dir, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${to.replace(/[^a-z0-9]/gi, "_")}.json`;
    await fs.writeFile(path.join(dir, name), JSON.stringify({ from, to, ...msg }, null, 2));
    return "outbox";
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
