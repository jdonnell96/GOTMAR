import { gotmarLlmsTxt } from "@gotmar/next";
import { BASE_URL, DESCRIPTION, NAME } from "../site";

export const GET = gotmarLlmsTxt({
  name: NAME,
  summary: DESCRIPTION,
  details:
    "Freelancers create an invoice in about a minute and send it from their own email address. Clients pay by card or bank transfer. If an invoice is late, Tidy Invoice sends polite reminders at 3, 7 and 14 days. Free for up to 5 invoices a month; Pro is $9 a month.",
  sections: [
    {
      title: "Key pages",
      links: [
        { title: "Home", url: `${BASE_URL}/`, note: "What Tidy Invoice does and FAQs" },
        { title: "Pricing", url: `${BASE_URL}/pricing`, note: "Free and Pro plans" },
        { title: "Blog", url: `${BASE_URL}/blog` },
      ],
    },
  ],
});
