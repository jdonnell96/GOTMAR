import type { Metadata } from "next";
import Link from "next/link";
import { LegalDraftNotice } from "@/components/legal";

export const metadata: Metadata = { title: "Terms of service", description: "The rules for using Gotmar.", alternates: { canonical: "/terms" } };

export default function Terms() {
  return (
    <main className="wrap prose">
      <LegalDraftNotice />
      <h1>Terms of service</h1>
      <p className="muted">Last updated: 4 December 2026</p>

      <p>
        These terms are an agreement between you and [COMPANY LEGAL NAME] (&ldquo;Gotmar&rdquo;, &ldquo;we&rdquo;). By using getgotmar.com, the
        <code>gotmar</code> CLI or the <code>@gotmar/next</code> package you agree to them.
      </p>

      <h2>The service</h2>
      <p>
        Gotmar gives your coding agent setup instructions, counts visits to your site in aggregate, audits public pages, and shows the
        results in a dashboard and a weekly email. The free plan is free; we may change or limit it, and we&rsquo;ll give notice before
        removing a feature you use. Paid plans aren&rsquo;t available yet.
      </p>

      <h2>Your responsibilities</h2>
      <ul>
        <li>Only add Gotmar to sites you own or are allowed to manage, and only audit sites you have a right to check.</li>
        <li>
          Tell your visitors you use Gotmar in your own privacy policy. You decide whether your use needs consent under the laws that
          apply to you.
        </li>
        <li>
          Don&rsquo;t send personal data (names, emails, account IDs, IP addresses) in event names or properties, page paths or utm
          parameters.
        </li>
        <li>Keep your dashboard link and CLI sign-in private. Anyone with the private link can see that site&rsquo;s dashboard.</li>
        <li>
          Don&rsquo;t abuse the service: no flooding the collector, no using audits to attack or overload other sites, no reselling it as
          your own.
        </li>
        <li>You&rsquo;re responsible for what you post on other sites. Gotmar suggests places and drafts; it never posts for you.</li>
      </ul>

      <h2>Limits</h2>
      <p>
        To keep the service healthy we rate-limit the collector and may pause collection for a site that sends far more than normal
        traffic. We keep visit counts for 90 days.
      </p>

      <h2>Your data</h2>
      <p>
        Your data stays yours. We use it to run Gotmar for you as described in the <Link href="/privacy">privacy policy</Link>. You can
        ask us to delete a site or your account at any time.
      </p>

      <h2>No warranty</h2>
      <p>
        Gotmar is provided &ldquo;as is&rdquo;. Audits and suggestions are automated and can be wrong; check them before you rely on them. We
        don&rsquo;t promise any ranking, traffic or AI-assistant mention.
      </p>

      <h2>Liability</h2>
      <p>
        To the extent the law allows, we aren&rsquo;t liable for indirect or consequential losses, and our total liability is limited to
        [AMOUNT, e.g. the greater of what you paid us in the last 12 months or USD 100].
      </p>

      <h2>Ending it</h2>
      <p>
        You can stop using Gotmar at any time by removing the package and deleting your sites. We may suspend accounts that break these
        terms.
      </p>

      <h2>Changes and law</h2>
      <p>
        We&rsquo;ll post changes here and email account holders about important ones. These terms are governed by the laws of
        [JURISDICTION]. Questions: [CONTACT EMAIL].
      </p>
    </main>
  );
}
