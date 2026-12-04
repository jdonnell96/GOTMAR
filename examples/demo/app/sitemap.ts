import { gotmarSitemap } from "@gotmar/next";
import { getPosts } from "./blog/posts";
import { BASE_URL } from "./site";

export default function sitemap() {
  return gotmarSitemap({
    baseUrl: BASE_URL,
    routes: ["/", "/pricing", "/blog", ...getPosts().map((p) => ({ path: `/blog/${p.slug}`, lastModified: p.date }))],
  });
}
