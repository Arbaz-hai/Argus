# ARGUS — Business Failure Intelligence

<p align="center">
  <strong>Agentic AI for evidence-based business failure investigation</strong><br />
  Reconstruct the signals behind a company's decline. Trace every conclusion to evidence. Make uncertainty visible.
</p>

<p align="center">
  <img alt="Project status" src="https://img.shields.io/badge/status-hackathon%20prototype-2457A7" />
  <img alt="Backend" src="https://img.shields.io/badge/backend-FastAPI-159B75" />
  <img alt="Orchestration" src="https://img.shields.io/badge/orchestration-LangGraph-6B4EFF" />
  <img alt="Frontend" src="https://img.shields.io/badge/frontend-Next.js-black" />
  <img alt="Language" src="https://img.shields.io/badge/language-Python%20%7C%20TypeScript-3776AB" />
</p>

ARGUS is an evidence-first, agentic AI prototype that investigates the decline of public companies using public filings, structured financial data, and news research. It reconstructs a dated timeline, calculates financial signals, highlights potential inflection points, generates competing root-cause hypotheses, checks those hypotheses against cited evidence, and produces an investigation report.

**ARGUS identifies plausible contributing factors; it does not claim to prove that one decision caused a company's failure.** “Insufficient evidence” is a valid result.

> **Project status:** Hackathon/research prototype. The default experience is an offline replay demo. Live provider integrations are optional and require credentials. Some scale-up components shown in the broader architecture are planned rather than complete; see [Current implementation and limitations](#current-implementation-and-limitations).

---

## Contents

- [Why ARGUS](#why-argus)
- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Demo data](#demo-data)
- [Technology](#technology)
- [Run locally](#run-locally)
- [Enable live providers](#enable-live-providers)
- [Run tests](#run-tests)
- [Repository structure](#repository-structure)
- [Evidence, privacy, and responsible use](#evidence-privacy-and-responsible-use)
- [Current implementation and limitations](#current-implementation-and-limitations)
- [Project documentation](#project-documentation)

## Why ARGUS

Business failure analysis is often fragmented across filings, financial statements, announcements, and news reports. Analysts must manually reconstruct what happened, identify when performance changed, and separate documented facts from interpretations.

ARGUS brings those steps into one evidence-linked workflow. Its goal is not to produce a confident-sounding story. Its goal is to make an investigation easier to inspect:

- **What happened?** A chronological record of relevant events.
- **What changed?** Financial trends and statistically unusual movements.
- **When did it change?** Candidate inflection points aligned with dated events.
- **What might explain it?** Multiple competing hypotheses, not a single unsupported narrative.
- **What supports or challenges each explanation?** Evidence references, contrary signals, missing information, and verification results.
- **How does it compare?** Similarities and differences against a curated set of failure archetypes and historical case notes.

## What it does

| Capability | What ARGUS provides |
| --- | --- |
| Public-data collection | SEC EDGAR filings, SEC Company Facts/XBRL data, and public-web/news discovery through configured providers. |
| Evidence registry | Source metadata, dated material, content chunks, and per-run evidence identifiers such as `E-001`. |
| Timeline intelligence | Event extraction, event categorisation, date normalisation, and a source-linked company timeline. |
| Financial intelligence | Revenue, cash, net loss, and operating cash-flow metrics, with disclosed and derived values distinguished. |
| Inflection analysis | Statistical detection of unusual financial changes and ranked candidate turning points. |
| Outcome assessment | Conservative, evidence-linked status assessment such as bankruptcy, delisting, wind-down, going-concern warning, or unknown. |
| Root-cause hypotheses | Multiple explanations with supporting, contradicting, and missing evidence, plus confidence. |
| Critic and verification | Quote, date, number, and evidence-support checks; unsupported claims are excluded from downstream reports. |
| Failure-pattern comparison | Local knowledge-base comparison against eight curated archetypes and twelve historical case notes, including differences and “no good match” outcomes. |
| Investigation report | A printable, evidence-linked summary of the investigation and its limits. |
| Research assistant | Run-scoped Sarvam-powered chat and optional speech interaction using approved run evidence. |

## How it works

A user confirms the company/entity before starting a research run. The workflow then combines source collection, event extraction, and deterministic financial analysis before asking language models to reason about possible explanations.

1. **Confirm the company.** Resolve the intended public company and its SEC identity.
2. **Collect sources.** Retrieve filing data and discover relevant public reporting. In replay mode, load saved demo fixtures instead of making external requests.
3. **Build the evidence set.** Store source information and evidence chunks with identifiers, source links, dates, and quote material.
4. **Analyse events and financials.** Event extraction runs alongside structured financial calculations where inputs allow. Financial metrics are computed from SEC/XBRL data and labelled as disclosed or derived.
5. **Find outcomes and inflection points.** Deterministic rules assess the company's disclosed outcome; statistical methods flag unusual movements. Timing is treated as a signal, not proof of causation.
6. **Generate competing hypotheses.** The reasoning stage proposes multiple plausible mechanisms and records what supports, contradicts, or remains unknown for each one.
7. **Critique and verify.** A bounded review loop challenges hypotheses and checks their claims against recorded evidence. The loop is capped at two revision rounds.
8. **Compare and report.** The workflow compares the investigation with the local failure-pattern knowledge base and builds a report from claims that pass verification.
9. **Ask follow-up questions.** The optional Sarvam assistant answers from approved material for that run; it is not a general-purpose source of new facts.

## Architecture

The diagram below describes the current replay-first implementation at a high level. The detailed design and implementation caveats are in [`architecture.md`](architecture.md).

```mermaid
flowchart TB
    User[Company selected in dashboard] --> Web[Next.js dashboard]
    Web --> API[FastAPI service]
    API --> Graph[LangGraph research workflow]

    Graph --> Resolve[Resolve and confirm company]
    Resolve --> Collect[Collect sources and create evidence records]
    Collect --> SEC[SEC EDGAR / Company Facts / XBRL]
    Collect --> Exa[Exa public-web discovery]
    SEC --> Events[Cerebras event extraction + validation]
    Exa --> Events
    SEC --> Finance[Deterministic financial calculations]
    Events --> Join[Join evidence and analysis]
    Finance --> Join
    Join --> Outcome[Outcome assessment and inflection detection]
    Outcome --> Hypotheses[OpenAI hypothesis generation]
    Hypotheses --> Critic[Critic and claim verification]
    Critic -->|Blockers remain, maximum 2 rounds| Hypotheses
    Critic -->|Verified claims| Patterns[Local failure-pattern comparison]
    Patterns --> Report[Evidence-linked investigation report]
    Report --> Store[(PostgreSQL persistence)]
    API --> Store
    API -. replay mode .-> Fixtures[(Synthetic offline fixtures)]

    Web --> Assistant[Run-scoped Sarvam chat / voice]
    Assistant --> API
```

### Evidence-first design

- Every source chunk receives an evidence identifier scoped to a research run.
- A claim must cite valid evidence; quote text, dates, and numerical references are checked.
- A reasoning check evaluates whether the cited material actually supports the claim.
- Unsupported or unverifiable claims are removed rather than carried into the report.
- Supporting evidence, contradictory evidence, and missing evidence are kept distinct.
- The system does not equate correlation or event timing with causation.

### Parallel analysis and bounded review

Event extraction and financial calculations can run independently before their results are joined. The hypothesis review loop is deliberately bounded to two revision rounds to limit cost and prevent unending agent cycles. LLM outputs are validated against structured schemas before being used by later stages.

## Demo data

The default replay experience includes four synthetic, evidence-shaped demo cases:

| Company fixture | Demo role |
| --- | --- |
| WeWork | Failure investigation example |
| Bed Bath & Beyond | Failure investigation example |
| Bird Global | Failure investigation example |
| Carvana | Survivor/control example |

**Important:** these fixtures are designed to demonstrate product behaviour and evidence handling. They are not verified company research, investment analysis, or a substitute for checking original filings and sources. The survivor control helps demonstrate that financial stress signals should not automatically be labelled as business failure.

## Technology

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js, React, TypeScript |
| Backend | Python, FastAPI, Pydantic, Uvicorn |
| Agent orchestration | LangGraph with typed shared workflow state |
| Persistence | PostgreSQL and SQLAlchemy |
| Cache / supporting service | Redis is included in Docker Compose; current progress delivery uses persisted run status and database polling. |
| Financial analysis | SEC Company Facts/XBRL, pandas, NumPy |
| Source discovery | SEC EDGAR and Exa |
| Event extraction | Cerebras provider adapter and deterministic checks |
| Reasoning and verification | OpenAI provider adapter |
| Assistant and voice | Sarvam chat, speech-to-text, and text-to-speech adapters |
| Packaging | Docker Compose |

## Run locally

### Prerequisites

- Docker Desktop with Docker Compose v2
- Git
- An internet connection for the initial image build

No API keys are required for the default replay demo.

### 1. Clone the repository

```bash
git clone https://github.com/Arbaz-hai/Argus.git
cd Argus
```

### 2. Create your environment file

macOS / Linux:

```bash
cp .env.example .env
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

The supplied configuration uses `DEMO_MODE=replay`, so the app can start without live-provider credentials.

### 3. Build and start the application

```bash
docker compose up --build
```

### 4. Open ARGUS

| Service | URL |
| --- | --- |
| ARGUS dashboard | [http://localhost:3000](http://localhost:3000) |
| FastAPI service | [http://localhost:8000](http://localhost:8000) |
| API health check | [http://localhost:8000/healthz](http://localhost:8000/healthz) |
| Interactive API docs | [http://localhost:8000/docs](http://localhost:8000/docs) |

To stop the application, press `Ctrl+C` and run:

```bash
docker compose down
```

To also delete the local PostgreSQL volume and its saved demo data, run `docker compose down -v`. **This permanently removes the database volume.**

## Enable live providers

Live mode is optional. It requires valid provider credentials, network access, and models available to the configured accounts.

1. Open `.env`.
2. Change `DEMO_MODE=replay` to `DEMO_MODE=live`.
3. Add the relevant credentials and review the model names.
4. Restart the services with `docker compose up --build`.

Supported environment variables in `.env.example`:

| Variable | Purpose |
| --- | --- |
| `DEMO_MODE` | `replay` for offline fixtures or `live` for provider-backed requests. |
| `SEC_USER_AGENT` | Descriptive SEC request identity; replace the example contact with a real project contact. |
| `EXA_API_KEY` | Exa public-web discovery. |
| `CEREBRAS_API_KEY` | Cerebras event-extraction requests. |
| `CEREBRAS_MODEL` | Cerebras model identifier available to your account. |
| `OPENAI_API_KEY` | OpenAI reasoning and verification requests. |
| `SARVAM_API_KEY` | Sarvam assistant and voice requests. |
| `SARVAM_CHAT_MODEL` | Sarvam chat model. |
| `SARVAM_STT_MODEL` | Sarvam speech-to-text model. |
| `SARVAM_TTS_MODEL` | Sarvam text-to-speech model. |
| `SARVAM_TTS_SPEAKER` | Optional text-to-speech speaker setting. |

The example Cerebras model value is a default, not a guarantee that the model is enabled for every account. Set it to a model currently exposed by your provider account. Keep all secret keys in `.env`; do not put them in frontend variables, commits, screenshots, or issue reports.

Sarvam is currently used for the run-scoped assistant and optional speech input/output. The broader architecture sketch includes a source-language normalisation concept; automatic translation of all ingested source documents should not be assumed to be active in the current research pipeline.

## Run tests

### Backend

Python 3.11 or newer is required by the backend package.

```bash
cd api
python -m pip install -e ".[dev]"
python -m pytest -q
```

### Frontend

```bash
cd web
npm install
npm run typecheck
npm run test
npm run build
```

On Windows, use `npm.cmd` in PowerShell if your execution policy or shell configuration requires it.

## Repository structure

```text
Argus/
├── api/                   # FastAPI service, providers, analysis, graph, tests
├── web/                   # Next.js dashboard and assistant interface
├── fixtures/              # Offline synthetic replay cases
├── knowledge/             # Failure archetypes and comparison-case notes
├── planning/              # Phase records, design decisions, implementation status
├── .env.example           # Safe demo defaults and provider configuration
├── docker-compose.yml     # PostgreSQL, Redis, API, and web services
├── architecture.md        # Detailed architecture and implementation boundaries
├── PROJECT_PLAN.md        # Product scope, workflow, and delivery plan
└── README.md              # Project overview and setup guide
```

## Evidence, privacy, and responsible use

ARGUS is designed to support investigation, not to replace professional judgement.

- **Public-data scope:** the current research workflow focuses on public-company filings and public reporting. Private-company investigation and private employee data are outside the current scope.
- **No social-platform scraping:** LinkedIn and Glassdoor scraping are not part of this project.
- **No causal certainty:** the system reports plausible contributors and confidence, not definitive proof that a particular event caused a company's failure.
- **No unsupported claims:** a claim that cannot pass the evidence checks should not appear as a verified finding.
- **Synthetic demo fixtures:** replay examples are illustrative and must not be cited as real-world findings.
- **Assistant boundary:** Sarvam chat is read-only and limited to approved evidence for the selected run. It is not intended to add uncited facts or modify the investigation.
- **Voice handling:** microphone audio is handled transiently and is not stored by the application; text conversation records may be persisted as part of the run.
- **Not investment advice:** outputs are research aids, not investment, legal, lending, or accounting advice. Verify important findings against original records and qualified experts.

## Current implementation and limitations

ARGUS is intentionally replay-first. The repository's implementation-status record distinguishes working demo behaviour from scale-up work.

### Available in the current prototype

- FastAPI backend and Next.js dashboard.
- PostgreSQL-backed run, source, evidence, event, metric, outcome, claim, and conversation records.
- Offline replay of four synthetic evidence-shaped cases.
- LangGraph research workflow with a bounded revision loop.
- Deterministic financial calculations, inflection detection, and conservative outcome assessment.
- Timeline, charts, hypotheses, verification results, evidence drawer, and printable report views.
- Sarvam run-scoped chat and voice adapters.

### Not yet a completed production capability

- **Semantic vector retrieval:** the current pattern matcher uses the local knowledge base. A production pgvector similarity-search implementation remains scale-up work.
- **Redis event streaming:** Redis is included in Compose, but the current WebSocket progress path reads persisted run state using database polling. Redis pub/sub is not the active progress transport.
- **Database migrations:** fresh demo databases are initialised with SQLAlchemy `create_all`; a formal Alembic migration workflow remains follow-up work.
- **Source-document translation:** the current Sarvam integration is the assistant/voice layer. Do not assume that every source document is automatically translated before analysis.
- **Production operations:** authentication, billing, multi-tenant security, high availability, production deployment hardening, and human-review workflows are outside the hackathon prototype scope.
- **Evaluation:** manual source/event checks, broader browser voice testing, and owner acceptance gates remain necessary before making accuracy or production-readiness claims.

For the exact current phase and test status, see [`planning/implementation-status.md`](planning/implementation-status.md).

## Project documentation

- [`architecture.md`](architecture.md) — system architecture, workflow nodes, evidence model, APIs, providers, and implementation boundaries.
- [`PROJECT_PLAN.md`](PROJECT_PLAN.md) — project goals, scope, feature priorities, demo plan, and risks.
- [`planning/implementation-status.md`](planning/implementation-status.md) — current implementation map, verified behaviour, and remaining gates.

## Acknowledgement

Built as a hackathon prototype by [Arbaz-hai](https://github.com/Arbaz-hai).

---

<p align="center">
  <strong>Evidence, not storytelling. Likely contributors, not proven causes.</strong>
</p>
