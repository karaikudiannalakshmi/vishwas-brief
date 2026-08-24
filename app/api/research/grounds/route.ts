import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { isAuthorized } from "@/lib/accessCode";

// Given only the facts and/or an uploaded document (no case law involved),
// ask Claude to spot the grounds/questions a lawyer might want to raise -
// e.g. reading an income tax assessment order and noticing the disallowance
// rests on a section that has a known TDS-timing exception. This step never
// touches case law and never cites anything; it only issue-spots from the
// facts actually provided, so there's nothing here for the model to
// hallucinate that could end up in a filing. The lawyer picks, edits, or
// discards every suggestion before it goes anywhere near a draft.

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
  const { caseType, facts, ocrExcerpt } = body || {};
  if (!facts && !ocrExcerpt) {
    return NextResponse.json(
      { error: "Provide facts and/or an uploaded document first." },
      { status: 400 }
    );
  }

  const anthropic = new Anthropic({ apiKey });
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5";

  try {
    const msg = await anthropic.messages.create({
      model,
      max_tokens: 1024,
      tools: [
        {
          name: "suggest_grounds",
          description:
            "Suggest possible grounds of appeal / issues to raise, based only on the facts and document text given.",
          input_schema: {
            type: "object",
            properties: {
              grounds: {
                type: "array",
                minItems: 2,
                maxItems: 8,
                items: {
                  type: "object",
                  properties: {
                    ground: {
                      type: "string",
                      description: "One short, specific ground/question, phrased as an issue to argue.",
                    },
                    basis: {
                      type: "string",
                      description:
                        "One sentence on why this is arguable from the facts/document given - point to the specific fact, figure, or clause it rests on.",
                    },
                  },
                  required: ["ground", "basis"],
                },
              },
            },
            required: ["grounds"],
          },
        },
      ],
      tool_choice: { type: "tool", name: "suggest_grounds" },
      messages: [
        {
          role: "user",
          content: `You are helping an Indian advocate spot possible grounds of appeal / issues before any drafting starts. Case type: ${caseType || "unspecified"}.

Facts as entered by the lawyer:
${facts || "(none entered)"}

Excerpt from uploaded document (OCR, may contain errors - use judgement):
${(ocrExcerpt || "").slice(0, 8000) || "(no document uploaded)"}

Read this like an advocate doing a first pass: what are the specific, concrete grounds or questions worth raising, based only on what's actually stated above? Do not cite or name any case law - that comes later, from a real search. Do not invent facts not given. If the material is too thin to spot anything specific, say so by returning fewer, more general grounds rather than fabricating detail. Each ground should be something the lawyer can immediately recognise as arguable or reject as not applicable.`,
        },
      ],
    });

    const toolUse = msg.content.find((b) => b.type === "tool_use");
    const grounds =
      toolUse && toolUse.type === "tool_use"
        ? (toolUse.input as { grounds?: { ground: string; basis: string }[] }).grounds || []
        : [];

    return NextResponse.json({ grounds });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: `Claude API error: ${message}` }, { status: 502 });
  }
}
