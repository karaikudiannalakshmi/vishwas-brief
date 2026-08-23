import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { isAuthorized } from "@/lib/accessCode";

// Given the facts/questions entered (plus any OCR'd document text), ask
// Claude to propose a handful of good Indian Kanoon search queries. This
// step ONLY produces search terms - it never produces a citation itself,
// so there's nothing here for the model to hallucinate that could end up
// in a filing. The actual case law comes back from /api/citations (a real
// API call), never from this step.

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "ANTHROPIC_API_KEY is not configured on the server." },
      { status: 501 }
    );
  }

  const body = await req.json().catch(() => null);
  const { caseType, facts, legalQueries, ocrExcerpt } = body || {};
  if (!facts && !legalQueries && !ocrExcerpt) {
    return NextResponse.json(
      { error: "Provide at least facts, legalQueries, or an OCR excerpt." },
      { status: 400 }
    );
  }

  const anthropic = new Anthropic({ apiKey });
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5";

  try {
    const msg = await anthropic.messages.create({
      model,
      max_tokens: 512,
      tools: [
        {
          name: "propose_search_queries",
          description: "Propose Indian case-law search queries for Indian Kanoon.",
          input_schema: {
            type: "object",
            properties: {
              queries: {
                type: "array",
                items: { type: "string" },
                minItems: 2,
                maxItems: 5,
                description:
                  "2-5 short, targeted search queries (case-law search style, not full sentences) likely to surface relevant Indian judgments.",
              },
            },
            required: ["queries"],
          },
        },
      ],
      tool_choice: { type: "tool", name: "propose_search_queries" },
      messages: [
        {
          role: "user",
          content: `Case type: ${caseType || "unspecified"}

Facts:
${facts || "(none entered)"}

Questions / grounds to address:
${legalQueries || "(none entered)"}

Excerpt from uploaded document (OCR, may be imperfect):
${(ocrExcerpt || "").slice(0, 6000) || "(no document uploaded)"}

Propose short Indian Kanoon search queries (statute sections, legal issue phrases, case-law terms) that would surface the most relevant Indian judgments for this matter. Do not name specific cases from memory - only propose search terms.`,
        },
      ],
    });

    const toolUse = msg.content.find((b) => b.type === "tool_use");
    const queries =
      toolUse && toolUse.type === "tool_use"
        ? (toolUse.input as { queries?: string[] }).queries || []
        : [];

    return NextResponse.json({ queries });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: `Claude API error: ${message}` }, { status: 502 });
  }
}
