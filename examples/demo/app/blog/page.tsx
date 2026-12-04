import type { Metadata } from "next";
import Link from "next/link";
import { getPosts } from "./posts";

export const metadata: Metadata = {
  title: "Blog",
  description: "Guides for freelancers on invoicing, getting paid on time and handling late-paying clients.",
  alternates: { canonical: "/blog" },
};

export default function Blog() {
  const posts = getPosts();
  return (
    <main>
      <h1>Blog</h1>
      {posts.map((p) => (
        <article key={p.slug}>
          <h2>
            <Link href={`/blog/${p.slug}`}>{p.title}</Link>
          </h2>
          <p>{p.description}</p>
        </article>
      ))}
    </main>
  );
}
