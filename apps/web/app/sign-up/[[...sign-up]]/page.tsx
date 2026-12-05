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
    <main className="wrap auth-page">
      <SignUp forceRedirectUrl={back} signInForceRedirectUrl={back} signInUrl={`/sign-in?redirect_url=${encodeURIComponent(back)}`} />
    </main>
  );
}
