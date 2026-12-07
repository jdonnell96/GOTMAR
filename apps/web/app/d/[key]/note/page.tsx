import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buildMondayNote } from "@/lib/note";
import { computeStats } from "@/lib/stats";
import { siteForKey } from "@/lib/access";
import { readHits } from "@/lib/store";
import { weekBaseline } from "@/lib/weekly";

export const metadata: Metadata = { title: "Monday note", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function NotePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const access = await siteForKey(key);
  if (!access) notFound();
  const { site } = access;
  const stats = computeStats(await readHits(site.siteKey, Date.now() - 28 * 24 * 60 * 60 * 1000));
  const note = buildMondayNote(site.name, stats, site.lastAudit, weekBaseline(site));

  return (
    <main>
      <div className="page-head">
        <h1>Monday note</h1>
        <p>
          {site.ownerEmail && !site.emailOff ? (
            <>
              This is what Gotmar emails to this site&rsquo;s account every Monday, with this week&rsquo;s numbers. Turn it off in{" "}
              <Link href={`/d/${key}/settings`}>Settings</Link>.
            </>
          ) : site.ownerEmail ? (
            <>
              The Monday email is turned off for this site. Turn it back on in <Link href={`/d/${key}/settings`}>Settings</Link>.
            </>
          ) : (
            <>
              A preview of this week&rsquo;s note. <Link href={`/d/${key}`}>Save this site to a free account</Link> and Gotmar emails it
              to you every Monday.
            </>
          )}
        </p>
      </div>
      <article className="note">
        <div className="muted" style={{ fontSize: "0.85rem" }}>Subject</div>
        <h2 style={{ fontSize: "1.3rem" }}>{note.subject}</h2>
        <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "16px 0" }} />
        <p>Hi,</p>
        {note.paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
        {note.todo && (
          <>
            <p style={{ fontWeight: 700, marginBottom: 4 }}>One thing to do this week</p>
            <div className="todo-box">{note.todo}</div>
            <p className="muted" style={{ fontSize: "0.9rem", marginTop: 8 }}>
              Paste it into your coding agent, or open the dashboard and copy the full fix list.
            </p>
          </>
        )}
        <p style={{ marginTop: 20 }}>Gotmar</p>
      </article>
    </main>
  );
}
