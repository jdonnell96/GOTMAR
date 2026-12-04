import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentViewer, signInPath } from "@/lib/auth";
import { deviceStatus, normalizeUserCode } from "@/lib/cli-auth";

export const metadata: Metadata = { title: "Sign in the Gotmar CLI", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function AuthorizeCli({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; approved?: string; error?: string }>;
}) {
  const { code: rawCode, approved, error } = await searchParams;
  const code = normalizeUserCode(rawCode ?? "");
  const viewer = await currentViewer();
  if (!viewer) redirect(signInPath(code ? `/cli/authorize?code=${code}` : "/cli/authorize"));

  let body: React.ReactNode;
  if (approved && code) {
    body = (
      <div className="notice-ok" role="status">
        <strong>The CLI is signed in as {viewer.email ?? "you"}.</strong>
        <p>You can close this tab and go back to your terminal.</p>
      </div>
    );
  } else if (!code || error === "code") {
    body = (
      <>
        <p className="muted">Enter the code your terminal shows.</p>
        <form className="waitlist-form" action="/cli/authorize" method="get">
          <label>
            Code
            <input name="code" type="text" placeholder="ABCD-EFGH" autoComplete="off" required />
          </label>
          <button className="btn btn-primary" type="submit">
            Continue
          </button>
        </form>
      </>
    );
  } else if (error === "expired" || (await deviceStatus(code)) !== "waiting") {
    body = (
      <div className="error-box" role="alert">
        This code has expired or was already used. Run <code>npx gotmar login</code> again for a new one.
      </div>
    );
  } else {
    body = (
      <>
        <p className="muted">Check this matches the code in your terminal. If you didn&rsquo;t just run it, close this page.</p>
        <div className="code-big">{code}</div>
        <p className="muted" style={{ fontSize: "0.9rem" }}>
          The CLI will be able to add sites to the account <strong>{viewer.email ?? "you are signed in with"}</strong> and
          list them. <code>npx gotmar logout</code> signs it out.
        </p>
        <form className="waitlist-form" action="/api/cli/approve" method="post">
          <input type="hidden" name="code" value={code} />
          <button className="btn btn-primary" type="submit">
            Approve
          </button>
        </form>
      </>
    );
  }

  return (
    <main className="wrap auth-page">
      <section className="card auth-card">
        <h1>Sign in the Gotmar CLI</h1>
        {body}
        <p className="muted" style={{ fontSize: "0.85rem", marginTop: 18, marginBottom: 0 }}>
          <Link href="/sites">Your sites</Link>
        </p>
      </section>
    </main>
  );
}
