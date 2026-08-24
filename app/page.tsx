"use client";

import { useState } from "react";
import CitationSearch from "@/components/CitationSearch";
import { useAuthHeaders, useAuthedUser } from "@/lib/AccessCodeContext";
import { ocrFile } from "@/lib/ocr";
import { Citation, CaseType } from "@/lib/types";

const CASE_TYPES: { value: CaseType; label: string }[] = [
  { value: "civil", label: "Civil" },
  { value: "criminal", label: "Criminal" },
  { value: "constitutional", label: "Constitutional / Writ" },
  { value: "income-tax-appeal", label: "Income Tax Appeal" },
  { value: "other-tribunal-appeal", label: "Other Tribunal Appeal" },
];

type LocalDoc = {
  id: string;
  name: string;
  status: "reading" | "done" | "failed" | "skipped";
  progress?: string;
  text?: string;
  truncated?: boolean;
};

export default function Home() {
  const authHeaders = useAuthHeaders();
  const user = useAuthedUser();

  const [documents, setDocuments] = useState<LocalDoc[]>([]);
  const [matterTitle, setMatterTitle] = useState("");
  const [caseType, setCaseType] = useState<CaseType>("civil");
  const [facts, setFacts] = useState("");
  const [legalQueries, setLegalQueries] = useState("");
  const [ourArguments, setOurArguments] = useState("");
  const [reliefsSought, setReliefsSought] = useState("");
  const [citations, setCitations] = useState<Citation[]>([]);
  const [generated, setGenerated] = useState<string | null>(null);

  const [researchStatus, setResearchStatus] = useState<
    "idle" | "queries" | "searching" | "drafting" | "error"
  >("idle");
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchReport, setResearchReport] = useState<Citation[]>([]);
  const [aiDraft, setAiDraft] = useState<{ factsOfCase: string; groundsOfAppeal: string } | null>(
    null
  );

  const [suggestedGrounds, setSuggestedGrounds] = useState<{ ground: string; basis: string }[]>([]);
  const [groundsStatus, setGroundsStatus] = useState<"idle" | "loading" | "error">("idle");
  const [groundsError, setGroundsError] = useState<string | null>(null);

  const ocrText = documents
    .filter((d) => d.status === "done" && d.text)
    .map((d) => `--- ${d.name} ---\n${d.text}`)
    .join("\n\n");

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    const id = crypto.randomUUID();
    setDocuments((prev) => [...prev, { id, name: file.name, status: "reading" }]);
    try {
      const { text, truncated } = await ocrFile(file, (p) =>
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === id ? { ...d, progress: `${p.status} ${Math.round(p.progress * 100)}%` } : d
          )
        )
      );
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === id
            ? { ...d, status: text ? "done" : "skipped", text, truncated, progress: undefined }
            : d
        )
      );
    } catch {
      setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, status: "failed" } : d)));
    }
  };

  const removeDocument = (id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  };

  const addCitation = (cit: Citation) => {
    if (citations.some((x) => x.docId === cit.docId)) return;
    setCitations([...citations, cit]);
  };
  const removeCitation = (docId: string) => {
    setCitations(citations.filter((c) => c.docId !== docId));
  };

  const suggestGrounds = async () => {
    setGroundsError(null);
    setGroundsStatus("loading");
    try {
      const res = await fetch("/api/research/grounds", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ caseType, facts, ocrExcerpt: ocrText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not suggest grounds.");
      setSuggestedGrounds(data.grounds || []);
      setGroundsStatus("idle");
    } catch (err) {
      setGroundsStatus("error");
      setGroundsError(err instanceof Error ? err.message : "Something went wrong.");
    }
  };

  const addSuggestedGround = (g: { ground: string; basis: string }) => {
    setLegalQueries((prev) =>
      prev.trim() ? `${prev.trim()}\n\n${g.ground}` : g.ground
    );
    setSuggestedGrounds((prev) => prev.filter((x) => x.ground !== g.ground));
  };

  const runResearchAndDraft = async () => {
    setResearchError(null);
    setAiDraft(null);
    try {
      setResearchStatus("queries");
      const qRes = await fetch("/api/research/queries", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ caseType, facts, legalQueries, ocrExcerpt: ocrText }),
      });
      const qData = await qRes.json();
      if (!qRes.ok) throw new Error(qData.error || "Could not generate search terms.");
      const queries: string[] = qData.queries || [];

      setResearchStatus("searching");
      const seen = new Map<string, Citation>();
      for (const q of queries) {
        const res = await fetch(`/api/citations?q=${encodeURIComponent(q)}`, {
          headers: authHeaders,
        });
        const data = await res.json();
        if (res.ok) {
          for (const r of data.results || []) {
            if (!seen.has(r.docId)) seen.set(r.docId, r);
          }
        }
      }
      const report = Array.from(seen.values());
      setResearchReport(report);

      setResearchStatus("drafting");
      const dRes = await fetch("/api/research/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          caseType,
          facts,
          legalQueries,
          ocrExcerpt: ocrText,
          citations: report.slice(0, 8),
        }),
      });
      const dData = await dRes.json();
      if (!dRes.ok) throw new Error(dData.error || "Could not draft the brief.");
      setAiDraft({ factsOfCase: dData.factsOfCase, groundsOfAppeal: dData.groundsOfAppeal });
      setResearchStatus("idle");
    } catch (err) {
      setResearchStatus("error");
      setResearchError(err instanceof Error ? err.message : "Something went wrong.");
    }
  };

  const useAiDraft = () => {
    if (!aiDraft) return;
    setFacts(aiDraft.factsOfCase);
    setOurArguments(`[AI-drafted grounds — review before relying on this]\n\n${aiDraft.groundsOfAppeal}`);
    setCitations((prev) => {
      const merged = [...prev];
      for (const c of researchReport) {
        if (!merged.some((x) => x.docId === c.docId)) merged.push(c);
      }
      return merged;
    });
  };

  const generate = () => {
    const lines: string[] = [];
    lines.push(`PRELIMINARY BRIEF — ${matterTitle || "Untitled matter"}`);
    lines.push(`(${CASE_TYPES.find((t) => t.value === caseType)?.label})`);
    lines.push("");
    if (documents.length > 0) {
      lines.push("Documents referred to:");
      documents.forEach((d, i) => lines.push(`   (${i + 1}) ${d.name}`));
      lines.push("");
    }
    lines.push("1. FACTS OF THE CASE");
    lines.push(facts || "[None entered]");
    lines.push("");
    lines.push("2. QUESTIONS / GROUNDS TO BE ADDRESSED");
    lines.push(legalQueries || "[Questions to be filled in]");
    lines.push("");
    lines.push("3. GROUNDS / ANALYSIS");
    lines.push(ourArguments || "[Analysis to be filled in]");
    if (citations.length > 0) {
      lines.push("");
      lines.push("Relevant authorities found:");
      citations.forEach((cit, i) => {
        lines.push(
          `   (${i + 1}) ${cit.title}${cit.court ? `, ${cit.court}` : ""}${
            cit.date ? ` (${cit.date})` : ""
          } — ${cit.url}`
        );
      });
    }
    if (reliefsSought.trim()) {
      lines.push("");
      lines.push("4. LIKELY RELIEF / NEXT STEPS");
      lines.push(reliefsSought);
    }
    lines.push("");
    lines.push(
      "--- DRAFT ONLY: every citation above was fetched live and must be independently verified; the uploaded documents, OCR text, and any AI-drafted sections have not been reviewed by an advocate and this is not a court filing. Nothing from this session is stored anywhere — save this file yourself. ---"
    );
    setGenerated(lines.join("\n"));
  };

  const download = () => {
    if (!generated) return;
    const blob = new Blob([generated], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(matterTitle || "brief").replace(/[^\w\- ]+/g, "").trim() || "brief"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const researching =
    researchStatus === "queries" || researchStatus === "searching" || researchStatus === "drafting";
  const researchStatusLabel: Record<string, string> = {
    queries: "Working out what to search for…",
    searching: "Searching Indian Kanoon…",
    drafting: "Drafting facts & grounds…",
  };

  return (
    <div className="grid lg:grid-cols-2 gap-8">
      <div>
        <div className="flex items-start justify-between gap-2 mb-1">
          <h1 className="text-2xl font-semibold">Vishwa&apos;s Brief</h1>
          <span className="text-xs text-slate-500 mt-1">
            Signed in as {user.name || user.email}
          </span>
        </div>
        <p className="text-sm text-slate-500 mb-6">
          One-shot case-law research and brief preparer. Nothing you enter
          here is saved anywhere — download the finished brief before you
          close the tab.
        </p>

        <div className="flex flex-col gap-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="font-medium text-slate-900 mb-1">Documents</h3>
            <p className="text-xs text-slate-500 mb-3">
              e.g. the assessment order, show-cause notice, plaint, FIR, or
              chargesheet. Read automatically in your browser (English
              only for now) — the file itself is never uploaded anywhere,
              only the text it contains is used for research/drafting.
            </p>
            <label className="inline-block mb-3 cursor-pointer rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100">
              + Upload document
              <input type="file" onChange={onFile} className="hidden" />
            </label>
            {documents.length > 0 && (
              <ul className="flex flex-col gap-1">
                {documents.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center justify-between text-sm rounded-md border border-slate-200 px-2 py-1"
                  >
                    <div className="min-w-0">
                      <span className="truncate block">{d.name}</span>
                      <span className="text-xs text-slate-500">
                        {d.progress
                          ? `Reading… ${d.progress}`
                          : d.status === "done"
                          ? `Read${d.truncated ? " (first pages only)" : ""} — ${d.text?.length || 0} characters`
                          : d.status === "failed"
                          ? "Couldn't read this file automatically"
                          : d.status === "skipped"
                          ? "Not a readable image/PDF"
                          : "Reading…"}
                      </span>
                    </div>
                    <button
                      onClick={() => removeDocument(d.id)}
                      className="text-xs text-red-600 hover:underline shrink-0 ml-2"
                    >
                      remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Field label="Matter title (used for the download filename)">
            <input
              value={matterTitle}
              onChange={(e) => setMatterTitle(e.target.value)}
              className="input"
              placeholder="e.g. Ramesh — AY 2023-24 disallowance appeal"
            />
          </Field>

          <Field label="Type">
            <select
              value={caseType}
              onChange={(e) => setCaseType(e.target.value as CaseType)}
              className="input"
            >
              {CASE_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Additional facts (only what's not already clear from the documents above)">
            <textarea
              value={facts}
              onChange={(e) => setFacts(e.target.value)}
              className="input min-h-[100px]"
            />
          </Field>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="block text-sm font-medium text-slate-700">
                Questions / grounds to be addressed
              </span>
              <button
                type="button"
                onClick={suggestGrounds}
                disabled={groundsStatus === "loading" || (!facts && !ocrText)}
                className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
              >
                {groundsStatus === "loading" ? "Reading facts…" : "Suggest grounds"}
              </button>
            </div>
            <textarea
              value={legalQueries}
              onChange={(e) => setLegalQueries(e.target.value)}
              className="input min-h-[100px]"
              placeholder="e.g. Is the disallowance under Sec 40(a)(ia) sustainable given TDS was deposited before the return due date? Or click 'Suggest grounds' to have the app propose some from the facts/document."
            />
            {groundsStatus === "error" && (
              <p className="text-xs text-red-600 mt-1">{groundsError}</p>
            )}
            {suggestedGrounds.length > 0 && (
              <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 p-2">
                <p className="text-xs font-medium text-slate-700 mb-1">
                  Suggested from the facts/document — click to add, edit after:
                </p>
                <ul className="flex flex-col gap-1.5">
                  {suggestedGrounds.map((g) => (
                    <li key={g.ground} className="text-xs bg-white rounded border border-slate-200 p-2">
                      <p className="text-slate-800">{g.ground}</p>
                      <p className="text-slate-500 mt-0.5">{g.basis}</p>
                      <button
                        type="button"
                        onClick={() => addSuggestedGround(g)}
                        className="mt-1 rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100"
                      >
                        + Add
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="font-medium text-slate-900 mb-1">Automatic case-law research</h3>
            <p className="text-xs text-slate-500 mb-3">
              Searches Indian Kanoon and drafts a first pass at Facts of the
              Case and Grounds of Appeal from what&apos;s above. Nothing is
              final — review and edit before you rely on it.
            </p>
            <button
              onClick={runResearchAndDraft}
              disabled={researching || (!facts && !legalQueries && !ocrText)}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white font-medium hover:bg-slate-700 disabled:opacity-50"
            >
              {researching ? researchStatusLabel[researchStatus] : "Search case law & draft"}
            </button>
            {researchStatus === "error" && (
              <p className="text-sm text-red-600 mt-2">{researchError}</p>
            )}
            {researchReport.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-200">
                <p className="text-xs font-medium text-slate-700 mb-1">
                  Cases found ({researchReport.length}):
                </p>
                <ul className="flex flex-col gap-1 max-h-40 overflow-auto">
                  {researchReport.map((c) => (
                    <li key={c.docId} className="text-xs">
                      <a href={c.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {c.title}
                      </a>
                      {c.court && <span className="text-slate-500"> — {c.court}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {aiDraft && (
              <div className="mt-3 pt-3 border-t border-slate-200">
                <p className="text-xs font-medium text-slate-700 mb-1">AI draft ready</p>
                <div className="text-xs text-slate-600 bg-slate-50 rounded-md p-2 max-h-32 overflow-auto whitespace-pre-wrap">
                  {aiDraft.factsOfCase}
                  {"\n\n"}
                  {aiDraft.groundsOfAppeal}
                </div>
                <button
                  onClick={useAiDraft}
                  className="mt-2 rounded-md border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-100"
                >
                  Use this draft (fills the fields above — still editable)
                </button>
              </div>
            )}
          </div>

          <Field label="Likely relief / next steps (optional)">
            <textarea
              value={reliefsSought}
              onChange={(e) => setReliefsSought(e.target.value)}
              className="input min-h-[70px]"
            />
          </Field>

          {citations.length > 0 && (
            <div>
              <span className="block text-sm font-medium text-slate-700 mb-1">
                Citations added ({citations.length})
              </span>
              <ul className="flex flex-col gap-1">
                {citations.map((c) => (
                  <li
                    key={c.docId}
                    className="flex items-center justify-between text-sm rounded-md border border-slate-200 px-2 py-1"
                  >
                    <span className="truncate">{c.title}</span>
                    <button
                      onClick={() => removeCitation(c.docId)}
                      className="text-xs text-red-600 hover:underline shrink-0 ml-2"
                    >
                      remove
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            onClick={generate}
            className="self-start rounded-md bg-slate-900 px-4 py-2 text-sm text-white font-medium hover:bg-slate-700"
          >
            Generate brief
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-6">
        <CitationSearch onAdd={addCitation} />
        {generated && (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-medium text-slate-900">Brief preview</h3>
              <button
                onClick={download}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs text-white font-medium hover:bg-slate-700"
              >
                Download .txt
              </button>
            </div>
            <pre className="whitespace-pre-wrap text-xs text-slate-800 font-mono bg-slate-50 rounded-md p-3 max-h-[500px] overflow-auto">
              {generated}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-slate-700 mb-1">{label}</span>
      {children}
    </label>
  );
}
