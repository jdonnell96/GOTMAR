import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Tidy Invoice is free for up to 5 invoices a month. Unlimited invoices and automatic payment reminders are $9 a month.",
  alternates: { canonical: "/pricing" },
};

export default function Pricing() {
  return (
    <main>
      <h1>Simple pricing for freelancers</h1>
      <h2>Free</h2>
      <p>Up to 5 invoices a month, online payments, and one automatic reminder per invoice. No card needed.</p>
      <h2>Pro: $9 a month</h2>
      <p>Unlimited invoices, a full reminder schedule (3, 7 and 14 days late), your own logo, and exports for your accountant.</p>
      <p>Cancel any time. Prices are in US dollars and exclude local taxes.</p>
    </main>
  );
}
