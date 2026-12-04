import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export interface Post {
  slug: string;
  title: string;
  description: string;
  date: string;
  paragraphs: string[];
}

const DIR = path.join(process.cwd(), "content", "blog");

// Minimal frontmatter + paragraph parsing keeps the demo dependency-free.
// Real apps: use the repo's Markdown/MDX setup or `marked`, as GOTMAR.md says.
export function getPosts(): Post[] {
  let files: string[] = [];
  try {
    files = readdirSync(DIR).filter((f) => f.endsWith(".md"));
  } catch {
    return [];
  }
  return files
    .map((file) => {
      const raw = readFileSync(path.join(DIR, file), "utf8");
      const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
      const meta: Record<string, string> = {};
      for (const line of (match?.[1] ?? "").split(/\r?\n/)) {
        const i = line.indexOf(":");
        if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      }
      const body = match?.[2] ?? raw;
      return {
        slug: file.replace(/\.md$/, ""),
        title: meta.title ?? file,
        description: meta.description ?? "",
        date: meta.date ?? "",
        paragraphs: body.split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
