import type { Metadata } from "next";
import Link from "next/link";
import { Bricolage_Grotesque } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { GotmarScript } from "@gotmar/next/script";
import { AuthControls } from "@/components/auth-controls";
import { clerkConfigured } from "@/lib/auth";
import "./globals.css";

// Headings only; body text stays on the system font so pages paint without waiting for a download.
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.GOTMAR_PUBLIC_URL ?? "https://getgotmar.com"),
  title: { default: "Gotmar: go-to-market for vibe-coded apps", template: "%s | Gotmar" },
  description:
    "One command sets up indexing, analytics, SEO and AI-search for your app. Your coding agent does the work; Gotmar tells you who's finding you.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Gotmar",
    title: "Gotmar: go-to-market for vibe-coded apps",
    description: "You shipped it. Now get it found. Indexing, analytics, SEO and AI search in one command.",
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const content = (
    <>
        <div className="wrap">
          <nav className="nav">
            <Link href="/" className="logo">
              <span className="logo-mark" aria-hidden>
                g
              </span>
              gotmar
            </Link>
            <div className="nav-links">
              <Link href="/audit" className="nav-wide" data-gotmar="nav-audit">Free audit</Link>
              <Link href="/#how" className="nav-wide">How it works</Link>
              <Link href="/#pricing" className="nav-wide">Pricing</Link>
              <Link href="/docs" className="nav-wide">Docs</Link>
              <Link href="/sites">Your sites</Link>
              <AuthControls />
            </div>
          </nav>
        </div>
        {children}
        <footer className="wrap footer">
          <div className="spread">
            <span>© {new Date().getFullYear()} Gotmar</span>
            <nav className="footer-links" aria-label="Footer">
              <Link href="/audit">Free audit</Link>
              <Link href="/#pricing">Pricing</Link>
              <Link href="/docs">Docs</Link>
              <Link href="/privacy">Privacy</Link>
              <Link href="/terms">Terms</Link>
            </nav>
            <span>Your visitors get no cookie and no ID from Gotmar. No IP addresses stored.</span>
          </div>
        </footer>
    </>
  );
  return (
    <html lang="en" className={display.variable}>
      <body>
        {/* Only with keys: without them Clerk would create a temporary "keyless" app on its servers. */}
        {clerkConfigured() ? (
          <ClerkProvider signInUrl="/sign-in" signUpUrl="/sign-up">
            {content}
          </ClerkProvider>
        ) : (
          content
        )}
        {/* Gotmar counts its own clicks and scroll depth (aggregate only; ignored pages are dropped). */}
        <GotmarScript />
      </body>
    </html>
  );
}
