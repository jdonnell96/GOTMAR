import type { Metadata } from "next";
import Link from "next/link";
import { LegalDraftNotice } from "@/components/legal";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Gotmar collects about its customers and about the visitors to their sites, and what it never collects.",
  alternates: { canonical: "/privacy" },
};

export default function Privacy() {
  return (
    <main className="wrap prose">
      <LegalDraftNotice />
      <h1>Privacy policy</h1>
      <p className="muted">Last updated: 4 December 2026</p>

      <p>
        Gotmar (&ldquo;we&rdquo;) is run by [COMPANY LEGAL NAME], [ADDRESS]. Contact: [PRIVACY EMAIL]. This policy covers two groups of
        people: <strong>customers</strong> who use Gotmar for their sites, and <strong>visitors</strong> to those sites.
      </p>

      <h2>Visitors to sites that use Gotmar</h2>
      <p>
        Gotmar counts visits in aggregate. It sets no cookie, uses no browser storage, creates no visitor or session ID, and does not
        store IP addresses or user agents. For each page view we keep:
      </p>
      <ul>
        <li>the page path, the referring site&rsquo;s host name and any utm_source, utm_medium and utm_campaign in the link;</li>
        <li>the country (two letters, from the hosting provider&rsquo;s header) and the device type (mobile, tablet or desktop);</li>
        <li>the previous page on the same site, when the visit came from it.</li>
      </ul>
      <p>
        On sites that add the Gotmar script we also count clicks (the button or link text, with email addresses and long numbers removed),
        scroll depth and moves between pages. Search engine and AI crawlers are counted by name. Sites can send named events such as
        &ldquo;signup&rdquo; or a purchase amount; our terms forbid sending personal data in them.
      </p>
      <p>
        None of this is linked to a person, so we can&rsquo;t look up, export or delete one visitor&rsquo;s data: we hold none that identifies
        them. The site owner decides to use Gotmar and is responsible for telling their visitors; for this data we act on their behalf
        as a processor.
      </p>

      <h2>Customers</h2>
      <ul>
        <li>
          <strong>Account:</strong> your email address and sign-in, handled by our sign-in provider. Signing in from the CLI stores a
          token on your computer; we keep only a hash of it.
        </li>
        <li>
          <strong>Sites:</strong> the site name, the product profile you enter (description, keywords, competitors, questions), the
          latest two audits of the public URLs you ask us to check, and your settings.
        </li>
        <li>
          <strong>Monday note:</strong> we email the account that owns a site once a week. Every email has a one-click unsubscribe, and
          you can turn it off in Settings.
        </li>
        <li>
          <strong>Pro waitlist:</strong> your email, and optionally your site and what you&rsquo;d use first. Used only to tell you when
          Pro opens.
        </li>
      </ul>

      <h2>How long we keep it</h2>
      <ul>
        <li>Visit and event counts: 90 days.</li>
        <li>Audits: the latest two per site.</li>
        <li>CLI sign-in codes: 10 minutes. CLI tokens: until you sign out or revoke them.</li>
        <li>Account and site data: until you ask us to delete them.</li>
        <li>Waitlist: until Pro launches or you ask us to remove you.</li>
      </ul>

      <h2>Who processes it for us</h2>
      <p>
        Hosting: [HOSTING PROVIDER]. Database: [DATABASE PROVIDER]. Sign-in: [SIGN-IN PROVIDER]. Email: [EMAIL PROVIDER]. Their servers
        may be outside your country; we rely on [TRANSFER MECHANISM, e.g. Standard Contractual Clauses] where needed. Our hosting
        provider keeps short-lived request logs that include IP addresses, for security; we don&rsquo;t copy them into Gotmar.
      </p>
      <p>We don&rsquo;t sell data, show ads, or share it with anyone else unless the law requires it.</p>

      <h2>Your rights</h2>
      <p>
        You can ask for a copy of your data, a correction, or deletion, and you can object to how we use it, by writing to [PRIVACY
        EMAIL]. If you&rsquo;re in the EU or UK you can also complain to your data protection authority.
      </p>

      <h2>Changes</h2>
      <p>
        We&rsquo;ll post changes here and email account holders about important ones. See also the <Link href="/terms">terms of service</Link>.
      </p>
    </main>
  );
}
