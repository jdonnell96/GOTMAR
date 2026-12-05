import { gotmarSitemap } from "@gotmar/next";

export default function sitemap() {
  return gotmarSitemap({ baseUrl: process.env.GOTMAR_PUBLIC_URL ?? "https://getgotmar.com", routes: ["/", "/audit", "/pro", "/docs", "/privacy", "/terms"] });
}
