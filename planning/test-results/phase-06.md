# Phase 6 test result — Product UI

**Status:** tested

- `npm.cmd run typecheck` passed.
- `npm.cmd run test` passed.
- `npm.cmd run build` passed.
- The API adapter now maps live/replay API records into dashboard models, including units, node status, citations, and evidence drawer lookup.
- 2026-11-01 audit remediation: `web/lib/api.test.ts` adds regression coverage for no live-to-replay substitution and cited assistant SSE mapping. The suite now has 5 passing frontend tests.
- 2026-11-01 runtime remediation: a Bird card click initially sent the stable frontend ID `bird`, while the database used a UUID. The API now resolves the supplied CIK fallback; the exact request completed successfully in Docker replay mode. Backend suite: 17 passing tests.
- Browser follow-up: manually verify print-from-Overview switches to Final report, evidence-service error drawer, and WebSocket disconnect/polling label against a running stack.
