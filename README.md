<p align="center"><img src="web/public/argus-wordmark.webp" alt="ARGUS — Agent-based Root-cause & Governance Understanding System" width="640"></p>

# ARGUS

**Agent-based Root-cause & Governance Understanding System** — an evidence-first app that reconstructs why a public company failed. It shows a source-linked timeline, reported financials, documented outcome, competing explanations with evidence for and against, early warning signs, a full printable report, and a conversational Sarvam research assistant that cites the evidence behind every fact.

## Run the demo

### Option A — Docker

1. Copy `.env.example` to `.env` and (optionally) add `SARVAM_API_KEY`.
2. Start Docker Desktop and run `docker compose up --build`.
3. Open `http://localhost:3000`.

### Option B — local (Windows shown; use `python`/`npm` on macOS/Linux)

```bash
cd api && py -m venv .venv && .venv/Scripts/python -m pip install -e ".[dev]"
```

```bash
api/.venv/Scripts/python -m uvicorn app.main:app --app-dir api --port 8000
```

```bash
cd web && npm ci && npm run dev
```

Open `http://localhost:3000`. The API reads `.env` from the repository root (or `api/.env`).

## The demo dataset

Five curated cases ship with the app: **WeWork**, **Bed Bath & Beyond**, **Bird Global**, **SVB Financial Group**, and **Carvana** as a survivor control. Each case contains a company profile, 18+ evidence receipts summarising public filings, regulator and court records, a dated chronology, multi-year financials, competing hypotheses with evidence for and against, verified and rejected claims, warning signs, lessons and limitations. Figures are rounded; verify them against the original filings before relying on them. This is not investment advice.

`fixtures/demo_cases.json` is the source of truth. After editing it, run `npm run sync-fixtures` in `web/` to refresh the copy bundled for the offline view.

## The research assistant (Qwen3 / Sarvam)

Open **Ask ARGUS** and ask anything — "why did it fail?", "what happened to cash?", "who was CEO?", "what does E-004 say?", or a question in Hindi/Hinglish. Follow-up questions keep the conversation's context.

- **Qwen3 (preferred):** set `QWEN_API_KEY` (and `QWEN_BASE_URL`/`QWEN_MODEL` for your host — Cerebras by default; Groq, OpenRouter, DashScope or a local Ollama also work). Qwen3 answers like a human analyst: it explains the reasons behind each fact and cites the evidence.
- With `SARVAM_API_KEY` set, Sarvam is the next engine; answers come from Sarvam (`sarvam-105b` by default) over the run's verified record. Chat is always live, including in replay mode. Evidence tags that do not belong to the run are stripped before the answer is shown.
- `ASSISTANT_PROVIDER=auto` tries Qwen3, then Sarvam, then the offline analyst; if an engine fails or times out the next one answers and the UI says so.
- Without any key, an offline analyst answers from the same record and the UI says so.
- Voice questions and spoken replies use Sarvam speech-to-text and text-to-speech; audio is never stored.

Tuning: `SARVAM_CHAT_MODEL`, `SARVAM_REASONING_EFFORT` (`none|low|high|max`, default `none` for speed), `SARVAM_CHAT_MAX_TOKENS` (default 4096; reasoning tokens count against it, and an answer cut off while thinking is retried with reasoning disabled).

## Live providers

Set `DEMO_MODE=live` and provide the needed keys to enable SEC, Exa, Cerebras, OpenAI, and Sarvam calls. In live mode you can search SEC-reporting U.S. public companies by legal name, ticker, or CIK (for example, `TSLA`). The app still refuses to put unsupported claims in a report.

## Project map

- `api/` — FastAPI API, providers, deterministic analysis, LangGraph workflow, conversation service, and tests.
- `web/` — Next.js dashboard, full report, evidence library, and Sarvam chat/voice UI.
- `fixtures/` — curated demo dataset.
- `knowledge/` — failure archetypes and comparison-case notes.
- `planning/` — phase records, architecture decisions, component explanations, and test evidence.

Run backend tests with `cd api && .venv/Scripts/python -m pytest -q`; run frontend checks with `cd web && npm run typecheck && npm run test && npm run build`.
