import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { gotmarJsonLd } from "@gotmar/next";
import { NAME } from "../../site";
import { getPosts } from "../posts";

export function generateStaticParams() {
  return getPosts().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = getPosts().find((p) => p.slug === slug);
  if (!post) return {};
  return { title: post.title, description: post.description, alternates: { canonical: `/blog/${slug}` } };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getPosts().find((p) => p.slug === slug);
  if (!post) notFound();
  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: gotmarJsonLd({ "@type": "Article", headline: post.title, datePublished: post.date, author: { "@type": "Organization", name: NAME } }),
        }}
      />
      <h1>{post.title}</h1>
      <p style={{ color: "#666" }}>{post.date}</p>
      {post.paragraphs.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </main>
  );
}
