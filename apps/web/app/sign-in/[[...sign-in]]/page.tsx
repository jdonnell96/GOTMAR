import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";
import { authMode, safeReturnPath } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ redirect_url?: string; error?: string }> }) {
  const { redirect_url, error } = await searchParams;
  const back = safeReturnPath(redirect_url);
  const mode = authMode();
  // Clerk puts the return address in the URL fragment when it links between its two forms, which the
  // server never sees. Carry it in the query string so sign-up returns to the same place as sign-in.
  const carry = `?redirect_url=${encodeURIComponent(back)}`;

  return (
    <main className="wrap auth-page">
      {mode === "clerk" ? (
        <SignIn forceRedirectUrl={back} signUpForceRedirectUrl={back} signUpUrl={`/sign-up${carry}`} />
      ) : mode === "dev" ? (
        <section className="card auth-card">
          <span className="eyebrow">Local development</span>
          <h1>Sign in</h1>
          <p className="muted">
            Clerk isn&rsquo;t configured, so this local sign-in takes just an email, with no password. It exists only in
            development builds; production uses Clerk.
          </p>
          {error === "email" ? (
            <div className="error-box" role="alert" style={{ marginBottom: 12 }}>
              Enter an email address.
            </div>
          ) : null}
          <form className="waitlist-form" action="/api/dev-auth/sign-in" method="post">
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <input type="hidden" name="redirect_url" value={back} />
            <button className="btn btn-primary" type="submit">
              Sign in
            </button>
          </form>
        </section>
      ) : (
        <section className="card auth-card">
          <h1>Sign-in isn&rsquo;t set up</h1>
          <p className="muted">
            Set <code>CLERK_SECRET_KEY</code> and <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code>. Private dashboard links still
            work.
          </p>
        </section>
      )}
    </main>
  );
}
