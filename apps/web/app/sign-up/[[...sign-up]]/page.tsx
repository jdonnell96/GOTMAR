import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignUp } from "@clerk/nextjs";
import { authMode, safeReturnPath } from "@/lib/auth";

export const metadata: Metadata = { title: "Create your account", robots: { index: false, follow: false } };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ redirect_url?: string }> }) {
  const { redirect_url } = await searchParams;
  const back = safeReturnPath(redirect_url);
  // The local sign-in creates the account on first use.
  if (authMode() !== "clerk") redirect(`/sign-in?redirect_url=${encodeURIComponent(back)}`);
  return (
    <main className="wrap auth-page auth-split">
      <section className="auth-pitch">
        <h1>Create your free account</h1>
        <p className="muted">An account is optional, and free. It adds three things to the private link you already have:</p>
        <ul className="tick-list">
          <li>All your sites in one place, on any device</li>
          <li>The Monday note by email: who found you and what to fix next</li>
          <li>The option to turn the private link off, so only you can open your dashboard</li>
        </ul>
        <p className="muted" style={{ fontSize: "0.9rem" }}>
          No card. Haven&rsquo;t installed yet? Run <code>npx gotmar init</code> in your app first, or after: either order works.
        </p>
      </section>
      <SignUp forceRedirectUrl={back} signInForceRedirectUrl={back} signInUrl={`/sign-in?redirect_url=${encodeURIComponent(back)}`} />
    </main>
  );
}
