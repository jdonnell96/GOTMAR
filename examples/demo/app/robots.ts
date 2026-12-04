import { gotmarRobots } from "@gotmar/next";
import { BASE_URL } from "./site";

export default function robots() {
  return gotmarRobots({ baseUrl: BASE_URL, disallow: ["/api/", "/dashboard/"] });
}
