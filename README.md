# Vishwa's Brief

A lightweight, one-shot case-law research and brief preparer — deliberately
separated from the case-tracking app (`vishwas-law`). No Firebase, no
database: each person signs in with an email + their own passcode (set by
you, not self-registered), and nothing typed or uploaded here is stored
anywhere. You download the finished brief as a file and keep it yourself.

## What it does

1. **Upload a document** — assessment order, notice, plaint, FIR,
   chargesheet. It's read automatically in your browser (English OCR,
   Tesseract.js) — the file itself is never sent anywhere; only the text
   it contains is used, and only for the research/drafting step below.
2. **Fill in what's missing** — additional facts and the questions/grounds
   you want addressed (the document should cover most of it).
3. **"Search case law & draft"** — Claude proposes search terms, those run
   against the real Indian Kanoon API, every case found is shown, and
   Claude drafts Facts of the Case + Grounds of Appeal citing only what
   was actually retrieved (never a case recalled from memory).
4. **Review, edit, download** — nothing is saved automatically; download
   the brief as a text file before you close the tab.

## Why this is separate from the case tracker

The case-tracking app (`vishwas-law`) needs Firebase (accounts, a
database, document storage) because it's meant to be revisited over time.
This tool doesn't need any of that — it's stateless by design, which cuts
out essentially all the setup friction (security rules, indexes, storage
buckets) in exchange for not remembering anything between sessions. If
you later want the two connected (e.g. save a brief straight into a
tracked case), that's a deliberate future integration, not something this
version does.

## 1. Prerequisites

- Node.js 18+ and npm
- A free Indian Kanoon API account (for live citation search)
- An Anthropic (Claude) API key (for the drafting step)
- A GitHub account and a Vercel account (both free tiers are enough)

## 2. Get an Indian Kanoon API key

1. Sign up at https://api.indiankanoon.org (separate from the main
   indiankanoon.org site).
2. You get ₹500 of free credit immediately; you can also apply for the
   ₹10,000/month free non-commercial tier — the site will ask what the
   usage is for.
3. Copy your API token (Set API-Key → Generate Token).

## 3. Get an Anthropic API key

Sign up at https://console.anthropic.com, create a key. Pay-per-use,
similar model to Indian Kanoon's. If Claude ever returns a "model not
found" error, check https://docs.claude.com for the current model name
and update `ANTHROPIC_MODEL` (defaults to `claude-sonnet-4-5`, which can
change over time).

## 4. Set up sign-in for each lawyer

There are no real accounts (no database to hold them), but each person
does get their own email + passcode rather than everyone sharing one. This
lives in a single environment variable, `AUTHORIZED_USERS`, one entry per
person, comma-separated:

```
ramesh@example.com:blue-tiger-42:Ramesh,priya@example.com:violet-otter-19:Priya
```

Each entry is `email:passcode` or `email:passcode:Display Name` (the name
just shows in the app's "Signed in as ..." line — optional). Pick
passcodes that aren't trivially guessable. To add or remove someone
later, edit this one variable and redeploy — it doesn't touch anyone
else's line.

## 5. Configure the app

```bash
cd vishwas-brief
cp .env.local.example .env.local
```

Fill in `.env.local`:
- `AUTHORIZED_USERS` — the list from step 4.
- `INDIANKANOON_API_KEY` from step 2.
- `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`) from step 3.

Then install and run locally:

```bash
npm install
npm run dev
```

Visit http://localhost:3000, sign in with one of the email/passcode pairs
from `AUTHORIZED_USERS`, and try uploading a document.

## 6. Deploy so your friends can use it (GitHub + Vercel)

1. Create a new empty repo on GitHub, then from this folder:
   ```bash
   git remote add origin https://github.com/<you>/vishwas-brief.git
   git branch -M main
   git push -u origin main
   ```
2. Go to https://vercel.com → **Add New → Project** → import that repo.
   Vercel auto-detects Next.js.
3. Before deploying, add the four environment variables from your
   `.env.local` (`AUTHORIZED_USERS`, `INDIANKANOON_API_KEY`,
   `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`) under **Project Settings →
   Environment Variables**.
4. Deploy. You'll get a `https://vishwas-brief-xxxx.vercel.app` URL —
   send each lawyer friend the URL plus *their own* email/passcode line
   (not everyone else's), so a leaked message only exposes one person's
   access, not the whole circle's.

No Firebase project, no security rules, no indexes to deploy — that's the
whole point of this version.

## OCR and languages

English only for now (Tesseract.js). PDFs are OCR'd page-by-page, capped
at the first 10 pages so one huge scanned bundle can't hang a browser tab
for many minutes. Hindi/Tamil via Sarvam AI is a real next step, left out
of this pass since it needs its own account and a different code path
(Tesseract doesn't handle those languages well).

## Notes on the anti-hallucination design

- `/api/citations` only ever returns what the Indian Kanoon API actually
  found — never a citation written from a language model's memory.
- The automatic research step follows the same rule one layer up: Claude
  is only ever asked to *propose search terms* (never asked to name a
  case), and when it drafts Grounds of Appeal, the prompt gives it a
  fixed, numbered list of the specific judgments Indian Kanoon actually
  returned and instructs it to cite only those, by number.
- Every brief is explicitly marked "not filing-ready" — this isn't just a
  UX nicety: India's draft 2026 AI-in-courts framework is clear that
  responsibility for a filing stays with the advocate, not the tool.
- OCR text is fed to Claude as-is, errors included — the prompt says the
  excerpt may contain OCR mistakes, but a lawyer should still check the
  drafted facts against the original document, not just the OCR text.

## What's intentionally left out

- Any persistence — this is one-shot by design (see "Why this is separate
  from the case tracker" above). If you find yourself wanting to keep a
  library of past briefs, that's a sign it's time to reconnect this to
  the case tracker rather than bolt on ad hoc storage here.
- Hindi/Tamil OCR (Sarvam AI).
- Formatted Word (.docx) export — currently plain text. An easy follow-up
  if the plain-text download isn't polished enough to actually use.
- A real audit trail — each person has their own email/passcode now, but
  the app doesn't currently log or show who generated which brief within
  a session (there's nothing to log it *to*, since nothing is stored).
  Worth adding if that matters later.
