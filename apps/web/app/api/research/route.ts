/**
 * Keyword research (Pro). This is the paid boundary: it costs us money per call
 * (keyword data from a provider such as DataForSEO, plus model tokens for the outline).
 *
 * Launch is free-only, so Pro is a waitlist:
 * - no valid Pro key  -> 402 with the waitlist link (what everyone and their agents see at launch)
 * - valid Pro key     -> a SAMPLE brief, clearly labelled, for internal testing only
 *   (GOTMAR_PRO_KEYS). When Pro opens, replace it with a keyword-data provider call plus an outline step.
 */
const PRO_KEYS = new Set((process.env.GOTMAR_PRO_KEYS ?? "").split(",").map((k) => k.trim()).filter(Boolean));

export async function POST(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const body = (await request.json().catch(() => ({}))) as { query?: string };
  const query = (body.query ?? "").trim().slice(0, 200);
  const origin = new URL(request.url).origin;

  if (!auth || !PRO_KEYS.has(auth)) {
    return Response.json(
      {
        error: "pro_waitlist",
        message:
          "Keyword research, competitor analysis and blog briefs are coming with Gotmar Pro. It isn't open yet; join the waitlist for first access. Everything else (tracking, audits, indexing, agent setup) is free.",
        waitlistUrl: `${origin}/pro?from=cli`,
      },
      { status: 402 },
    );
  }
  if (!query) return Response.json({ error: "missing query" }, { status: 400 });

  const brief = {
    sample: true,
    note: "SAMPLE DATA. Numbers are placeholders until the keyword provider is wired in.",
    query,
    primaryKeyword: { keyword: query.toLowerCase(), monthlySearches: null, difficulty: null },
    relatedQuestions: [
      `What is the best ${query}?`,
      `How much does ${query} cost?`,
      `${query} vs alternatives`,
      `Is ${query} worth it?`,
    ],
    competitorsRanking: [],
    outline: ["Answer the main question in the first two sentences", "Who this is for", "How it works", "Comparison", "FAQ"],
  };
  const markdown = [
    `# Brief: ${query}  (SAMPLE)`,
    "",
    "> Placeholder data: keyword volumes and competitors appear once the research provider is connected.",
    "",
    "## Questions to answer (use as H2s)",
    ...brief.relatedQuestions.map((q) => `- ${q}`),
    "",
    "## Outline",
    ...brief.outline.map((o, i) => `${i + 1}. ${o}`),
  ].join("\n");
  return Response.json({ ...brief, markdown });
}
