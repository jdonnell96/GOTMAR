import { CopyButton } from "@/components/copy-button";
import { PageHead } from "@/components/dash-bits";
import { loadDashboard } from "@/lib/dashboard";
import Link from "next/link";
import { saveProfile, setNoteEmail } from "../actions";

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

export default async function Settings({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { key } = await params;
  const { saved } = await searchParams;
  const { site } = await loadDashboard(key);
  const p = site.profile ?? {};

  return (
    <main>
      <PageHead title="Settings">
        Your product profile powers the Community, Content and AI visibility pages. It stays private to this dashboard.
      </PageHead>

      {saved ? (
        <div className="notice-ok" role="status" style={{ marginBottom: 16 }}>
          <strong>Saved.</strong> Community, Content and AI visibility now use this profile.
        </div>
      ) : null}

      <div className="grid settings-grid">
        <form action={saveProfile} className="card waitlist-form profile-form">
          <input type="hidden" name="key" value={key} />
          <h3 style={{ margin: 0 }}>Product profile</h3>
          <label>
            Product name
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
            <textarea name="competitors" rows={3} defaultValue={(p.competitors ?? []).join("\n")} placeholder={"FreshBooks\nWave"} />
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
            Edits made on this page win: <code>gotmar init</code> only fills in fields that are empty here.
          </p>
        </div>

        <div className="card">
          <h3>Monday note email</h3>
          {site.ownerEmail ? (
            <form action={setNoteEmail} className="spread">
              <input type="hidden" name="key" value={key} />
              <input type="hidden" name="on" value={site.emailOff ? "1" : "0"} />
              <p style={{ margin: 0 }}>
                {site.emailOff ? "Off." : <>Goes to {site.ownerEmail} every week.</>}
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
