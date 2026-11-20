<p align="center">
  <img src="web/public/argus-wordmark.webp" alt="ARGUS — Agent-based Root-cause &amp; Governance Understanding System" width="640">
</p>

<h1 align="center">ARGUS</h1>

<p align="center"><strong>Evidence-first research into business distress and failure.</strong></p>

ARGUS (**Agent-based Root-cause & Governance Understanding System**) helps users investigate what happened to a company, when warning signs appeared, and which explanations are supported by the available record. It combines source-linked evidence, financial analysis, a chronological timeline, competing hypotheses, and a conversational research assistant in one dashboard.

The project includes a replay mode with five prepared cases and a live research pipeline for SEC-reporting U.S. public companies. ARGUS is a research prototype: review original sources before relying on its findings, and do not use its output as investment advice.

## Contents

- [Features](#features)
- [How ARGUS works](#how-argus-works)
- [Technology](#technology)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Demo cases and evidence](#demo-cases-and-evidence)
- [Research assistant and voice](#research-assistant-and-voice)
- [API overview](#api-overview)
- [Project structure](#project-structure)
- [Development and testing](#development-and-testing)
- [Limitations and project status](#limitations-and-project-status)
- [Troubleshooting](#troubleshooting)

## Features

- **Company research:** search the prepared cases or, in live mode, SEC-reporting companies by name, ticker, or CIK.
- **Evidence library:** inspect source-linked evidence receipts alongside research findings.
- **Timeline and financials:** explore dated events, reported financial data, derived metrics, and significant changes.
- **Outcome assessment:** distinguish documented outcomes such as bankruptcy or delisting from financial distress without a confirmed failure.
- **Competing hypotheses:** examine proposed explanations, supporting and opposing evidence, and gaps in the record.
- **Research report:** review a consolidated, printable report with findings and limitations.
- **Ask ARGUS:** ask follow-up questions about a research run using Qwen, Sarvam, or the offline analyst; optional Sarvam speech services support voice interaction.
- **Replay mode:** explore five bundled cases without provider keys for the research pipeline.

## How ARGUS works

```mermaid
flowchart LR
    A[Select company] --> B{Research mode}
    B -->|Replay| C[Load prepared case]
    B -->|Live| D[Collect SEC data and public reporting]
    D --> E[Extract events and calculate metrics]
    E --> F[Assess outcome and detect changes]
    F --> G[Propose hypotheses and check claims]
    G --> H[Match local patterns and build report]
    C --> I[Dashboard and evidence library]
    H --> I
    I --> J[Ask ARGUS]
```

Live research uses a LangGraph workflow to coordinate collection, analysis, hypothesis generation, claim checks, pattern matching, and report creation. Some stages can run in parallel, and the graph allows up to two revision rounds. A run may complete with limitations when data or a provider is unavailable. Replay runs load prepared records directly instead of executing the live pipeline.

The deterministic claim guard checks that cited evidence exists in the run and that numeric values in a claim appear in its cited evidence. **This is not semantic fact-checking:** a valid citation alone does not prove that a source supports a statement or that a proposed cause is correct.

## Technology

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | Next.js, React, TypeScript | Research dashboard, evidence, report, and assistant interface |
| Backend | Python, FastAPI, SQLAlchemy | API, persistence, providers, and research services |
| Orchestration | LangGraph | Research stages, status, and bounded revisions |
| Analysis | Python, pandas, NumPy | Deterministic financial and outcome analysis |
| Storage | SQLite locally; PostgreSQL in Docker | Companies, research runs, evidence, and conversations |
| Optional services | SEC, Exa, Cerebras, OpenAI, Qwen-compatible APIs, Sarvam | Live research, language models, and speech |
| Infrastructure | Docker Compose, Redis | Containerized services; progress also has a database-polling fallback |

## Getting started

### Prerequisites

Choose either Docker Desktop with Compose, or a local installation of Python 3.11+ and Node.js with npm. Git is needed if cloning the repository. Ports **3000** and **8000** should be available for the default frontend and API, respectively.

```bash
git clone https://github.com/Arbaz-hai/Argus.git
cd Argus
```

### Option 1: Docker Compose

1. Create a local environment file from the supplied example:

   ```bash
   # macOS / Linux
   cp .env.example .env
   ```

   ```powershell
   # Windows PowerShell
   Copy-Item .env.example .env
   ```

2. Start Docker Desktop, then build and start the services:

   ```bash
   docker compose up --build
   ```

3. Open [http://localhost:3000](http://localhost:3000). The API is available at [http://localhost:8000](http://localhost:8000), with interactive documentation at [http://localhost:8000/docs](http://localhost:8000/docs).

The example configuration uses replay mode. No API key is required to explore its prepared cases or use the offline analyst. Stop the services with `Ctrl+C`, then run `docker compose down` when finished. PostgreSQL data is kept in a Docker volume unless that volume is explicitly removed.

### Option 2: Run locally

Create the root `.env` file as shown above. The commands below start the API and web app in separate terminals.

**Windows PowerShell — terminal 1:**

```powershell
cd api
py -3 -m venv .venv
.\.venv\Scripts\python -m pip install -e ".[dev]"
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

**macOS / Linux — terminal 1:**

```bash
cd api
python3 -m venv .venv
.venv/bin/python -m pip install -e '.[dev]'
.venv/bin/python -m uvicorn app.main:app --port 8000
```

**Terminal 2, from the repository root:**

```bash
cd web
npm ci
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000). Local development uses SQLite by default; Docker Compose configures PostgreSQL. From the `api` directory, the backend reads `api/.env` and the root `.env`; environment variables can also be supplied by the shell.

### Try the demo

1. Search for a prepared company such as **WeWork**.
2. Start its research run and wait for the report to load.
3. Explore the timeline, financials, hypotheses, and linked evidence.
4. Open **Ask ARGUS** and ask a question such as “What happened to cash?” or “What does E-004 say?”

## Configuration

The root [`.env.example`](.env.example) lists the common settings. Copy it to `.env` and keep credentials out of version control. The API also supports additional settings in [`api/.env.example`](api/.env.example) and [`api/app/config.py`](api/app/config.py).

| Setting | Purpose |
| --- | --- |
| `DEMO_MODE` | `replay` loads bundled cases; `live` enables the live research path. The supplied root example and Docker Compose default to replay. |
| `SEC_USER_AGENT` | Identifies the client to the SEC; configure a meaningful contact for live use. |
| `EXA_API_KEY` | Enables supplementary public-reporting discovery. |
| `CEREBRAS_API_KEY`, `CEREBRAS_MODEL` | Configure the event-extraction provider and its model. |
| `OPENAI_API_KEY` | Enables the configured model-backed hypothesis generation. |
| `ASSISTANT_PROVIDER` | Selects `auto`, `qwen`, `sarvam`, or `offline` for the assistant. |
| `QWEN_API_KEY`, `QWEN_BASE_URL`, `QWEN_MODEL` | Configure the Qwen-compatible assistant endpoint. |
| `SARVAM_API_KEY` | Enables Sarvam chat and speech features when configured. |
| `SARVAM_CHAT_MODEL`, `SARVAM_REASONING_EFFORT`, `SARVAM_CHAT_MAX_TOKENS` | Tune Sarvam chat behavior. |
| `DATABASE_URL`, `CORS_ORIGINS` | Override the database and allowed browser origins. |
| `NEXT_PUBLIC_API_BASE_URL` | Set the browser-facing API address for the web app. |

For live research, set `DEMO_MODE=live` and configure the providers you intend to use. SEC data can be collected independently; unavailable optional services may leave the run with reduced coverage. API availability, models, credentials, and external service costs depend on the provider and account.

> **Default distinction:** if no environment setting is supplied, the backend code defaults to `live`. Copying the root example sets it to `replay`.

## Demo cases and evidence

| Company | Role in the demo |
| --- | --- |
| WeWork | Failure case |
| Bed Bath & Beyond | Failure case |
| Bird Global | Failure case |
| SVB Financial Group | Failure case |
| Carvana | Survivor control: distress without a failure outcome |

[`fixtures/demo_cases.json`](fixtures/demo_cases.json) is the source of truth for replay cases. The records include evidence summaries, source links, timelines, financial figures, hypotheses, and reports. The evidence text is a concise summary, not a verbatim quotation; figures can be rounded or approximate. Check the underlying documents before relying on the data.

The frontend maintains a bundled copy for its offline view. After changing the source fixture, synchronize it with:

```bash
cd web
npm run sync-fixtures
```

See [`fixtures/README.md`](fixtures/README.md) and [`knowledge/README.md`](knowledge/README.md) for more on the dataset and local comparison knowledge.

## Research assistant and voice

**Ask ARGUS** answers questions using the selected run's evidence context and supports follow-up questions. With `ASSISTANT_PROVIDER=auto`, the backend tries Qwen, then Sarvam, and finally its offline analyst when earlier engines are unavailable or fail. The interface identifies the engine used. Replay research does not require provider keys, although a configured assistant provider can still make live calls.

Sarvam speech-to-text and text-to-speech require `SARVAM_API_KEY` and a working browser microphone for voice input. Conversation text is persisted; the project documentation states that microphone and synthesized audio bytes are not stored. Assistant responses should still be checked against the cited sources.

## API overview

The full, current request and response schemas are available at `/docs` when the API is running. Common endpoints include:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health and mode |
| `GET` | `/api/companies/search?q=...` | Search companies |
| `POST` | `/api/research` | Start a research run |
| `GET` | `/api/research/{run_id}` | Run state and stage progress |
| `GET` | `/api/research/{run_id}/timeline` | Timeline events |
| `GET` | `/api/research/{run_id}/financials` | Financial metrics |
| `GET` | `/api/research/{run_id}/outcome` | Outcome assessment |
| `GET` | `/api/research/{run_id}/hypotheses` | Research hypotheses |
| `GET` | `/api/research/{run_id}/evidence` | Run evidence |
| `GET` | `/api/research/{run_id}/report` | Consolidated report |
| `POST` | `/api/research/{run_id}/assistant/messages` | Stream an assistant response |
| `POST` | `/api/research/{run_id}/assistant/transcriptions` | Transcribe voice input |
| `POST` | `/api/research/{run_id}/assistant/speech` | Synthesize an assistant message |

Research progress is also available through `/ws/research/{run_id}`. Assistant message responses use server-sent events.

## Project structure

```text
ARGUS/
├── api/                 FastAPI application, providers, graph, analysis, and tests
├── web/                 Next.js application, components, assets, and tests
├── fixtures/            Prepared replay cases
├── knowledge/           Failure archetypes and comparison-case notes
├── planning/            Phase records, decisions, and recorded test evidence
├── architecture.md      Architecture and design details
├── docker-compose.yml   Local container stack
└── .env.example         Example configuration
```

## Development and testing

Run backend tests from `api/` using the virtual environment created during setup:

```powershell
# Windows PowerShell
.\.venv\Scripts\python -m pytest -q
```

```bash
# macOS / Linux
.venv/bin/python -m pytest -q
```

Run frontend checks from `web/`:

```bash
npm run typecheck
npm test
npm run build
```

The [`planning/`](planning/) directory contains the project's implementation notes and recorded phase checks. Recorded results describe the environment in which they were run; rerun checks for your own changes and environment.

## Limitations and project status

- ARGUS is a prototype and its conclusions are not proof of causation or financial advice.
- Replay evidence consists of prepared summaries and should not be presented as newly fetched source text.
- Citation and numeric checks do not establish semantic support; review claims and source documents manually.
- Live coverage depends on available SEC data, configured services, and provider responses. Some runs can complete with limits.
- Database tables are initialized with SQLAlchemy `create_all`; formal migrations are a future deployment consideration.
- Local pattern matching uses the bundled knowledge base rather than a production vector-retrieval system.
- The recorded final acceptance gate remains pending, including browser voice coverage and manual source/event review. See [`planning/implementation-status.md`](planning/implementation-status.md) and [`planning/test-results/phase-10.md`](planning/test-results/phase-10.md).

## Troubleshooting

- **A port is already in use:** stop the conflicting service or choose alternative ports. If the API port changes, set `NEXT_PUBLIC_API_BASE_URL` for the web app; if the frontend origin changes, include it in `CORS_ORIGINS` for the API.
- **The web app cannot reach the API:** check that the backend is running, visit `/api/health`, and verify the browser-facing API URL and CORS configuration.
- **A live run has missing results:** check provider credentials and availability, the SEC user agent, and the run's limitations. Use replay mode to explore the bundled cases without live research providers.
- **Voice is unavailable:** verify the Sarvam key, browser microphone permissions, and the assistant status for the run.
- **Fixture changes do not appear in the offline view:** run `npm run sync-fixtures` from `web/` and restart the frontend if needed.

