import Link from "next/link";
import { gotmarJsonLd } from "@gotmar/next";
import { BASE_URL, DESCRIPTION, NAME } from "./site";

const FAQ = [
  { q: "Who is Tidy Invoice for?", a: "Freelancers and small studios who send fewer than 100 invoices a month and hate chasing payments." },
  { q: "How does it chase late payments?", a: "It sends polite reminders on a schedule you choose, 3, 7 and 14 days after the due date, from your own email address." },
  { q: "How much does it cost?", a: "Free for up to 5 invoices a month, then $9 a month for unlimited invoices." },
  { q: "Can clients pay online?", a: "Yes. Every invoice has a card and bank-transfer payment link." },
];

export default function Home() {
  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: gotmarJsonLd([
            { "@type": "Organization", name: NAME, url: BASE_URL },
            { "@type": "WebSite", name: NAME, url: BASE_URL },
            {
              "@type": "SoftwareApplication",
              name: NAME,
              applicationCategory: "BusinessApplication",
              operatingSystem: "Web",
              description: DESCRIPTION,
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            },
            {
              "@type": "FAQPage",
              mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            },
          ]),
        }}
      />
      <h1>Get paid on time without the awkward emails</h1>
      <p>
        {NAME} is invoicing for freelancers. Create a clean invoice in a minute, send it from your own email address, and let
        {" "}{NAME} follow up politely when a client pays late. You see who has paid, who has opened the invoice, and who needs a nudge.
      </p>
      <h2>How it works</h2>
      <ol>
        <li>Add your client and the work you did. Tidy Invoice fills in tax, totals and due dates.</li>
        <li>Send it. Your client gets a link to pay by card or bank transfer.</li>
        <li>If the invoice is late, reminders go out automatically at 3, 7 and 14 days.</li>
      </ol>
      <p>
        Free for up to 5 invoices a month. <Link href="/pricing">See pricing</Link>.
      </p>
      <h2>Questions</h2>
      {FAQ.map((f) => (
        <div key={f.q}>
          <h3>{f.q}</h3>
          <p>{f.a}</p>
        </div>
      ))}
    </main>
  );
}
