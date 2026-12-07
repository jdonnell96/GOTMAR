import { CopyButton } from "@/components/copy-button";
import { PageHead } from "@/components/dash-bits";
import { loadDashboard } from "@/lib/dashboard";
import { computeStats } from "@/lib/stats";
import { cleanSiteUrl, siteAddress } from "@/lib/store";
import Link from "next/link";
import { saveProfile, saveSiteUrl, setNoteEmail, setPrivateLink } from "../actions";

export const dynamic = "force-dynamic";

const AGENT_PROMPT = `Read our landing page, README and pricing, then fill in "profile" in gotmar.config.json:
{
  "oneLiner": "what the product does, for whom, in one sentence",
  "category": "the 1-3 word category buyers search for, e.g. invoicing app",
  "audience": "who it's for, e.g. freelance designers",
  "keywords": ["5-8 phrases people use when they have the problem we solve"],
  "competitors": ["2-4 products buyers compare us with"],
  "questions": ["5-8 questions a buyer asks before choosing a product like ours"]
}
Use only what the site and code say; leave a field out rather than guess. Then run: npx gotmar init`;

function maskEmail(email: string): string {
  const [name, domain = ""] = email.split("@");
  return `${name.slice(0, 1)}\u2022\u2022\u2022@${domain.slice(0, 1)}\u2022\u2022\u2022${domain.slice(domain.lastIndexOf("."))}`;
}

export default async function Settings({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { key } = await params;
  const { saved, error } = await searchParams;
  const { site, hits, viewer } = await loadDashboard(key);
  const isOwner = !!viewer && viewer.id === site.ownerId;
  // Someone holding only the private link doesn't get to read the owner's email address.
  const noteEmail = site.ownerEmail ? (isOwner ? site.ownerEmail : maskEmail(site.ownerEmail)) : null;
  const address = siteAddress(site);
  // A hint only: hit hosts can be sent by anyone with the public site key, so the owner confirms it.
  const seenHost = address ? null : computeStats(hits).seenHost;
  const suggested = seenHost ? cleanSiteUrl(`https://${seenHost}`) : null;
  const p = site.profile ?? {};

  return (
    <main>
      <PageHead title="Settings">
        Your product profile powers the Community, Content and AI visibility pages. It stays private to this dashboard.
      </PageHead>

      {saved === "link" ? (
        <div className="notice-ok" role="status" style={{ marginBottom: 16 }}>
          <strong>Saved.</strong> {site.linkOff ? "The private link is off. Open this dashboard from Your sites." : "The private link works again."}
        </div>
      ) : saved === "url" ? (
        <div className="notice-ok" role="status" style={{ marginBottom: 16 }}>
          <strong>Saved.</strong> The click map, tracked links and weekly audit now use {address ?? "this address"}.
        </div>
      ) : saved ? (
        <div className="notice-ok" role="status" style={{ marginBottom: 16 }}>
          <strong>Saved.</strong> Community, Content and AI visibility now use this profile.
        </div>
      ) : null}
      {error === "url" ? (
        <div className="callout" role="alert" style={{ marginBottom: 16 }}>
          That doesn&rsquo;t look like a web address. Use the form <code>https://yourapp.com</code>.
        </div>
      ) : null}

      <form action={saveSiteUrl} className="card waitlist-form" style={{ marginBottom: 16 }}>
        <input type="hidden" name="key" value={key} />
        <h3 style={{ margin: 0 }}>Site address</h3>
        <label>
          Your live site{" "}
          <span className="muted field-hint">
            Used for the click map, tracked launch links and the weekly audit. Once saved here, <code>gotmar init</code> won&rsquo;t change it.
          </span>
          <input
            type="text"
            name="siteUrl"
            defaultValue={address ?? ""}
            maxLength={300}
            placeholder="https://yourapp.com"
            inputMode="url"
            autoComplete="url"
            required
          />
        </label>
        {seenHost ? (
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            Visits so far came from <code>{seenHost}</code>. Check that&rsquo;s yours before using it.
          </p>
        ) : null}
        <div className="setup-actions">
          <button className="btn btn-primary" type="submit">
            Save address
          </button>
          {suggested ? (
            // Its own form, so the empty required field above doesn't block it. One click, after the owner has read the host.
            <button className="btn" type="submit" form="use-seen-host">
              Use {seenHost}
            </button>
          ) : null}
        </div>
      </form>
      {suggested ? (
        <form id="use-seen-host" action={saveSiteUrl} hidden>
          <input type="hidden" name="key" value={key} />
          <input type="hidden" name="siteUrl" value={suggested} />
        </form>
      ) : null}

      <div className="grid settings-grid">
        <form action={saveProfile} className="card waitlist-form profile-form">
          <input type="hidden" name="key" value={key} />
          <h3 style={{ margin: 0 }}>Product profile</h3>
          <label>
            Product name <span className="muted field-hint">What people call it. Used in the Monday note, drafted posts and AI questions.</span>
            <input type="text" name="name" defaultValue={site.name} maxLength={80} required />
          </label>
          <label>
            One-line description
            <input type="text" name="oneLiner" defaultValue={p.oneLiner ?? ""} maxLength={200} placeholder="Invoices for freelancers that chase late payers for you" />
          </label>
          <div className="grid grid-2" style={{ gap: 16 }}>
            <label>
              Category
              <input type="text" name="category" defaultValue={p.category ?? ""} maxLength={60} placeholder="invoicing app" />
            </label>
            <label>
              Who it&rsquo;s for
              <input type="text" name="audience" defaultValue={p.audience ?? ""} maxLength={80} placeholder="freelance designers" />
            </label>
          </div>
          <label>
            Keywords <span className="muted field-hint">Phrases people use when they have the problem. One per line, up to 10.</span>
            <textarea name="keywords" rows={4} defaultValue={(p.keywords ?? []).join("\n")} placeholder={"chase late invoices\npayment reminder email"} />
          </label>
          <label>
            Competitors <span className="muted field-hint">Products buyers compare you with. One per line.</span>
            <textarea name="competitors" rows={3} defaultValue={(p.competitors ?? []).join("\n")} placeholder={"The 2-4 products people compare you with"} />
          </label>
          <label>
            Buyer questions <span className="muted field-hint">What people ask before choosing a product like yours. One per line.</span>
            <textarea
              name="questions"
              rows={5}
              defaultValue={(p.questions ?? []).join("\n")}
              placeholder={"How do I get clients to pay invoices on time?\nWhat's the cheapest invoicing app for freelancers?"}
            />
          </label>
          <button className="btn btn-primary" type="submit">
            Save profile
          </button>
        </form>

        <div className="card">
          <h3>Let your agent fill it in</h3>
          <p>Paste this into your coding agent. It writes the profile into gotmar.config.json and sends it here.</p>
          <pre className="prompt-box">{AGENT_PROMPT}</pre>
          <CopyButton text={AGENT_PROMPT} label="Copy prompt" />
          <p className="muted" style={{ fontSize: "0.85rem", marginTop: 12 }}>
            Running <code>gotmar init</code> again updates the fields it set. Anything you change on this page stays as you wrote it.
          </p>
        </div>

        <div className="card">
          <h3>Private link</h3>
          {!site.ownerId ? (
            <p>
              Anyone with this dashboard&rsquo;s private link can open it. <Link href={`/d/${key}`}>Save the site to an account</Link>{" "}
              and you can turn the link off.
            </p>
          ) : isOwner ? (
            <form action={setPrivateLink} className="spread">
              <input type="hidden" name="key" value={key} />
              <input type="hidden" name="on" value={site.linkOff ? "1" : "0"} />
              <p style={{ margin: 0 }}>
                {site.linkOff
                  ? "Off. Only you, signed in, can open this dashboard."
                  : "On. Anyone with the link from gotmar init can open this dashboard. Turn it off if the link may have been shared."}
              </p>
              <button className="btn btn-small" type="submit">
                {site.linkOff ? "Turn on" : "Turn off"}
              </button>
            </form>
          ) : (
            <p>This site is in a Gotmar account. Its owner can turn this private link off from here after signing in.</p>
          )}
        </div>

        <div className="card">
          <h3>Monday note email</h3>
          {site.ownerEmail ? (
            <form action={setNoteEmail} className="spread">
              <input type="hidden" name="key" value={key} />
              <input type="hidden" name="on" value={site.emailOff ? "1" : "0"} />
              <p style={{ margin: 0 }}>
                {site.emailOff ? "Off." : <>Goes to {noteEmail}, your account&rsquo;s email, every Monday.</>}
              </p>
              <button className="btn btn-small" type="submit">
                {site.emailOff ? "Turn on" : "Turn off"}
              </button>
            </form>
          ) : (
            <p>
              Add this site to your account to get the <Link href={`/d/${key}/note`}>Monday note</Link> by email.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
