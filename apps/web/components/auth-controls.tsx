import Link from "next/link";
import { Suspense } from "react";
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import { authMode } from "@/lib/auth";

/** Sign in / sign up for visitors, the account menu once signed in. */
export function AuthControls() {
  const mode = authMode();
  if (mode === "off") return null;
  if (mode === "dev") {
    // Local development without Clerk keys: the email-only sign-in in lib/auth.ts.
    return (
      <Link href="/sign-in" className="nav-cta">
        Sign in
      </Link>
    );
  }
  return (
    // <Show> reads the request, so it renders inside Suspense.
    <Suspense>
      <Show when="signed-out">
        <SignInButton forceRedirectUrl="/sites" signUpForceRedirectUrl="/sites">
          <button type="button" className="nav-btn">
            Sign in
          </button>
        </SignInButton>
        <SignUpButton forceRedirectUrl="/sites" signInForceRedirectUrl="/sites">
          <button type="button" className="nav-btn nav-cta">
            Start free
          </button>
        </SignUpButton>
      </Show>
      <Show when="signed-in">
        {/* The account menu shows the person's name and email: never sent to Gotmar. */}
        <span data-gotmar-ignore>
          <UserButton />
        </span>
      </Show>
    </Suspense>
  );
}
