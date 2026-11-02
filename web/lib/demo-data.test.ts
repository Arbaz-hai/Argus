import { describe, expect, it } from "vitest";
import { answerFromReplay, replayRun, runFromFixture, savedCompanies } from "./demo-data";

describe("bundled offline dataset", () => {
  it("builds a rich run for every saved company", () => {
    for (const company of savedCompanies) {
      const run = runFromFixture(company);
      expect(run, company.legal_name).toBeDefined();
      expect(run!.evidence.length).toBeGreaterThan(10);
      expect(run!.events.length).toBeGreaterThan(8);
      expect(run!.narrative?.key_findings.length).toBeGreaterThan(2);
    }
  });

  it("keeps every displayed receipt resolvable", () => {
    const evidence = new Set(replayRun.evidence.map((item) => item.id));
    const receipts = [
      ...replayRun.events.flatMap((event) => event.evidence_ids),
      ...replayRun.outcome.evidence_ids,
      ...replayRun.metrics.map((metric) => metric.evidence_id).filter(Boolean) as string[],
      ...(replayRun.narrative?.key_findings.flatMap((finding) => finding.evidence_ids) ?? []),
    ];
    for (const id of receipts) expect(evidence.has(id), id).toBe(true);
  });
});

describe("browser-side analyst", () => {
  it("answers conversational questions with resolvable citations", () => {
    const evidence = new Set(replayRun.evidence.map((item) => item.id));
    for (const question of ["Why did it fail?", "What happened to cash?", "Walk me through the timeline"]) {
      const answer = answerFromReplay(question);
      expect(answer.content).not.toContain("cannot confirm");
      expect(answer.citations?.length).toBeGreaterThan(0);
      for (const citation of answer.citations ?? []) expect(evidence.has(citation.evidence_id)).toBe(true);
    }
  });

  it("does not fabricate an answer for unsupported questions", () => {
    expect(answerFromReplay("Who will win the cricket tomorrow?").content).toContain("cannot confirm");
  });
});
