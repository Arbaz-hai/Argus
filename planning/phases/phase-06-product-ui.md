# Phase 6 — Product UI and progress

**Status:** tested

## Goal

Make the research process understandable without hiding uncertainty.

## Scope

- Company selection, real graph progress, dashboard, financial chart, outcome, timeline, hypothesis cards, evidence drawer, report, and print view.
- Use a WebSocket for real node state; never present invented percentages.
- Make citations clickable and preserve the disclosed/derived distinction in charts.

## Gate

Browser tests complete a replay run. A manual reviewer can click a displayed claim and see its highlighted supporting quote.

## Implementation record

- Code: `/web/app/page.tsx`, `/web/components/AssistantPanel.tsx`, and `/web/lib/api.ts`.
- Inputs: API/replay response records. Outputs: dashboard views, status progress, evidence drawer, printable report, and accessible controls.
- Tests: TypeScript, Vitest, and Next production build pass. The API mapper converts raw USD into displayed millions and fetches source evidence on demand.
- Audit remediation: failed live starts/refreshes preserve the last valid state with a visible error; WebSocket loss becomes polling status; evidence-load errors are visible; and Print report switches to the report view before invoking browser print.
