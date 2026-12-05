import { gotmarRobots } from "@gotmar/next";

export default function robots() {
  return gotmarRobots({ baseUrl: process.env.GOTMAR_PUBLIC_URL ?? "https://getgotmar.com", disallow: ["/api/", "/d/"] });
}
