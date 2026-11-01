# Web experience

## In simple language

The web app is the visual investigation desk. It lets users choose a company, see what the system is doing, inspect the evidence behind conclusions, and ask follow-up questions without hiding uncertainty.

## Implemented code map

- `/web/app/page.tsx` renders the single-page investigation workflow: search, saved cases, progress, dashboard, outcome, timeline, hypotheses, evidence drawer, report, and assistant.
- `/web/app/globals.css` provides responsive layout, accessible contrast, chart/table styling, print rules, and status states.
- `/web/lib/api.ts` calls REST routes, reads the research WebSocket, reads assistant SSE events, and uses replay data if the API is unavailable.
- `/web/lib/demo-data.ts` supplies safe local fallback data; `/web/lib/types.ts` defines the frontend view models.
- `/web/components/AssistantPanel.tsx` contains the evidence chat and push-to-talk controls.

## Data flow and storage

1. Search calls `/api/companies/search`; selecting a result starts `/api/research`. Bundled replay cards use stable short labels (for example `bird`) and also send their public CIK, so the API safely resolves them to the current database UUID.
2. Progress comes from `/ws/research/{run_id}` and is rendered as real node statuses rather than invented percentages.
3. Dashboard sections read the timeline, financial, outcome, inflection, hypothesis, claim, pattern, report, and evidence routes.
4. Clicking a receipt loads its source excerpt in the evidence drawer.
5. The initial demo is an intentionally labelled synthetic replay view. A failed live start or refresh never swaps a selected company into unrelated replay facts: the UI keeps the last valid view and shows a visible live-data error.

The browser does not persist provider keys, source documents, or microphone recordings. It keeps only in-memory view and conversation state for the current page.

## Safe failures and limits

- Network refresh failures preserve the last verified live view and show an error; they do not silently substitute replay data.
- A lost WebSocket is labelled as a polling connection rather than replay mode. The status poll remains active while a run is in progress.
- An unavailable evidence receipt opens an explicit drawer error instead of failing silently. The print action first switches to the final-report view.
- The assistant always exposes citations as clickable receipts. A response without a receipt is presented as a limitation, not a finding.
- Voice controls explain when replay mode or browser permissions prevent voice use; text chat stays available.
- The visual timeline/chart uses fixture data in replay mode. It must not be presented as live company research.

## Concrete tests

- `web/lib/demo-data.test.ts` verifies saved-case/replay mappings and citation-shaped demo responses.
- `web/lib/api.test.ts` verifies failed live starts/refreshes remain errors rather than replay substitution, and that streamed assistant citations map to visible evidence receipts.
- `api/tests/test_api_replay.py` verifies the exact bundled-card path: short ID `bird` plus CIK `1577967` starts and completes the Bird replay run.
- `npm run test` in `/web` runs the Vitest frontend checks; `npm run build` type-checks and builds the Next.js app.
- Manual acceptance checks: search a saved company, simulate a backend outage after a live result, inspect its outcome and timeline, click a receipt during an evidence outage, print from Overview, ask an evidence question, and verify the replay voice fallback message.
