import type { Metadata } from "next";
import Link from "next/link";
import { GotmarScript } from "@gotmar/next/script";
import { BASE_URL, DESCRIPTION, NAME } from "./site";

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: { default: `${NAME}: invoicing that chases late payments`, template: `%s | ${NAME}` },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: NAME, title: `${NAME}: invoicing that chases late payments`, description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
  verification: { google: "" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", maxWidth: 760, margin: "0 auto", padding: "24px" }}>
        <nav style={{ display: "flex", gap: 16, marginBottom: 32 }}>
          <Link href="/">
            <strong>{NAME}</strong>
          </Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/blog">Blog</Link>
        </nav>
        {children}
        <GotmarScript />
      </body>
    </html>
  );
}
