# @gotmar/audit

The audit engine behind `gotmar audit` and the Gotmar dashboard. It checks a live page the way search and AI crawlers see it: raw HTML, with no JavaScript run.

It checks titles, descriptions, canonicals, robots rules for search and AI crawlers, sitemap, llms.txt, structured data, social previews, headings, image alt text and internal links.

```ts
import { runAudit, toAgentPrompt } from "@gotmar/audit";

const report = await runAudit("https://example.com", { maxPages: 10 });
console.log(report.score, report.grade);
console.log(toAgentPrompt(report)); // the fixes, written for a coding agent
```

Most people use it through the CLI: `npx gotmar audit https://your-site.com`. Docs: https://getgotmar.com/docs
