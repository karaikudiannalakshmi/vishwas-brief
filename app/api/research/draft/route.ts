import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { isAuthorized } from "@/lib/accessCode";

// Drafts "Facts of the Case" and "Grounds of Appeal" from what the lawyer
// entered plus a FIXED list of citations already retrieved from the real
// Indian Kanoon API (passed in as `citations`). The prompt explicitly
// forbids citing anything outside that list - the model is only allowed
// to reason from documents actually retrieved, never recall a case from
// its own training data.
//
// Every draft produced here is still explicitly marked as needing an
// advocate's review before it's usable.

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
  const { caseType, facts, legalQueries, ocrExcerpt, citations } = body || {};
  const citationList = Array.isArray(citations) ? citations : [];

  const anthropic = new Anthropic({ apiKey });
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5";

  const citationsBlock = citationList.length
    ? citationList
        .map(
          (c: { title: string; court?: string; date?: string; url: string; snippet?: string }, i: number) =>
            `[${i + 1}] ${c.title}${c.court ? `, ${c.court}` : ""}${c.date ? ` (${c.date})` : ""} — ${c.url}\n    "${(c.snippet || "").slice(0, 300)}"`
        )
        .join("\n\n")
    : "(none retrieved - do not cite any case law; argue from the facts and statute alone)";

  try {
    const msg = await anthropic.messages.create({
      model,
      max_tokens: 2048,
      tools: [
        {
          name: "draft_brief_sections",
          description: "Draft the Facts of the Case and Grounds of Appeal sections.",
          input_schema: {
            type: "object",
            properties: {
              factsOfCase: {
                type: "string",
                description:
                  "A clear, chronological 'Facts of the Case' section based only on the material provided.",
              },
              groundsOfAppeal: {
                type: "string",
                description:
                  "Numbered 'Grounds of Appeal' arguing the questions raised, citing ONLY the numbered authorities given (as [1], [2], etc.) where genuinely relevant. Never invent a case name, citation, or holding not in the provided list.",
              },
            },
            required: ["factsOfCase", "groundsOfAppeal"],
          },
        },
      ],
      tool_choice: { type: "tool", name: "draft_brief_sections" },
      messages: [
        {
          role: "user",
          content: `You are assisting an Indian advocate in preparing a preliminary brief. Case type: ${caseType || "unspecified"}.

Facts as entered by the lawyer:
${facts || "(none entered)"}

Questions / grounds to be addressed:
${legalQueries || "(none entered)"}

OCR excerpt from the uploaded document (may contain OCR errors - use judgement):
${(ocrExcerpt || "").slice(0, 8000) || "(no document uploaded)"}

Authorities retrieved from Indian Kanoon (the ONLY case law you may reference — cite by bracket number, never introduce any other case):
${citationsBlock}

Draft the Facts of the Case and Grounds of Appeal. Be precise and conservative — if the facts are unclear or a ground is weak, say so rather than overstating it. This is a preliminary draft for the advocate to review, not a final filing.`,
        },
      ],
    });

    const toolUse = msg.content.find((b) => b.type === "tool_use");
    const result =
      toolUse && toolUse.type === "tool_use"
        ? (toolUse.input as { factsOfCase?: string; groundsOfAppeal?: string })
        : {};

    return NextResponse.json({
      factsOfCase: result.factsOfCase || "",
      groundsOfAppeal: result.groundsOfAppeal || "",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: `Claude API error: ${message}` }, { status: 502 });
  }
}
