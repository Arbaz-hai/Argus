import fixtureFile from "./fixtures/demo_cases.json";
import { mapRun, nodeLabels } from "./mapping";
import type { AssistantCitation, AssistantMessage, Company, Metric, ResearchRun } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

export const savedCompanies: Company[] = [
  { id: "wework", legal_name: "WeWork Inc.", ticker: "WE", cik: "1813756", status: "Bankruptcy" },
  { id: "bbby", legal_name: "Bed Bath & Beyond Inc.", ticker: "BBBYQ", cik: "886158", status: "Bankruptcy" },
  { id: "bird", legal_name: "Bird Global, Inc.", ticker: "BRDS", cik: "1861449", status: "Bankruptcy" },
  { id: "svb", legal_name: "SVB Financial Group", ticker: "SIVB", cik: "719739", status: "Bank failure" },
  { id: "carvana", legal_name: "Carvana Co.", ticker: "CVNA", cik: "1690820", status: "Survivor control" },
];

const cases: any[] = Array.isArray((fixtureFile as any).cases) ? (fixtureFile as any).cases : [];

/**
 * Convert a bundled fixture case into the same records the API returns, so the
 * offline view and a live replay run render through one mapper.
 */
export function runFromFixture(company: Company): ResearchRun | undefined {
  const item = cases.find((entry) => String(entry.company?.cik) === company.cik);
  if (!item) return undefined;
  const keyed = (list: any[] | undefined, prefix: string) => (list ?? []).map((entry, index) => ({ id: `${prefix}-${index + 1}`, ...entry }));
  const evidence = (item.evidence ?? []).map((entry: any) => ({
    ...entry,
    source: (item.sources ?? []).find((source: any) => source.source_key === entry.source_key),
  }));
  const claims = item.claims ?? [];
  const narrative = item.narrative ?? {};
  return mapRun({
    status: {
      id: `demo-${company.id}`,
      state: "completed",
      started_at: String(item.outcome?.date ?? "2024-01-01"),
      node_status: Object.fromEntries(Object.keys(nodeLabels).map((key) => [key, "done"])),
    },
    events: keyed(item.events, "event"),
    metrics: item.metrics ?? [],
    outcome: item.outcome ?? null,
    inflections: keyed(item.inflections, "inflection"),
    hypotheses: keyed(item.hypotheses, "hypothesis"),
    claims: keyed(claims, "claim"),
    patterns: { archetype: String(item.pattern_match?.archetype_key ?? "").replaceAll("_", " "), ...item.pattern_match, similar_cases: [] },
    report: {
      title: narrative.title,
      summary: narrative.executive_summary,
      profile: item.profile,
      narrative,
      sources: item.sources,
      outcome: item.outcome,
      timeline: item.events,
      hypotheses: item.hypotheses,
      limitations: narrative.limitations,
      verification: {
        checked: claims.length,
        supported: claims.filter((claim: any) => claim.result === "supported").length,
        removed: claims.filter((claim: any) => claim.result !== "supported").length,
      },
    },
    evidence,
  }, company, true);
}

export const replayRun: ResearchRun = runFromFixture(savedCompanies[0]) ?? {
  id: "demo-wework",
  replay: true,
  state: "completed",
  started_at: "2023-11-06T00:00:00Z",
  company: savedCompanies[0],
  node_status: [],
  evidence: [],
  events: [],
  metrics: [],
  inflections: [],
  outcome: { kind: "unknown", label: "Outcome not assessed", assessed_at: "2023-11-06", summary: "No offline data is bundled.", evidence_ids: [] },
  hypotheses: [],
  claims: [],
  patterns: { archetype: "No good match", score: 0, description: "", similar_cases: [] },
  verification: { checked: 0, supported: 0, removed: 0 },
  report: { title: "WeWork", summary: "No offline data is bundled.", limitations: [] },
};

const money = (value: number) => `${value < 0 ? "-" : ""}$${Math.abs(value) >= 1000 ? `${(Math.abs(value) / 1000).toFixed(2)}B` : `${Math.abs(value).toFixed(0)}M`}`;
const receipt = (ids: string[]) => ids.length ? ` ${ids.map((id) => `[${id}]`).join(" ")}` : "";

/**
 * Browser-side analyst for offline runs (no API). It mirrors the server's
 * offline analyst: intent routing over the run's own records, every factual
 * line carrying its receipt. Live runs are answered by the API instead.
 */
export function answerFromReplay(question: string, run: ResearchRun = replayRun): Pick<AssistantMessage, "content" | "citations" | "language"> {
  const q = question.toLowerCase();
  const language = /[ऀ-ॿ]/.test(question) ? "hi" : "en";
  const cited: string[] = [];
  const cite = (ids: string[]) => { cited.push(...ids); return receipt(ids); };
  const series = (name: Metric["metric"]) => run.metrics.filter((metric) => metric.metric === name);
  const trend = (name: Metric["metric"]) => {
    const values = series(name);
    if (!values.length) return undefined;
    return `**${name}** — ${values.map((metric) => `${metric.period}: ${money(metric.value)}`).join(", ")}.${cite([...new Set(values.map((metric) => metric.evidence_id).filter(Boolean) as string[])])}`;
  };
  const evidenceKeys = [...question.matchAll(/\bE-?(\d{3,})\b/gi)].map((match) => `E-${match[1]}`);
  let content: string;
  if (evidenceKeys.length) {
    content = evidenceKeys.map((id) => {
      const item = run.evidence.find((entry) => entry.id === id);
      return item ? `**${id}** — ${item.title} (${item.publisher}):\n${item.text ?? item.quote}${cite([id])}` : `${id} is not part of this run.`;
    }).join("\n\n");
  } else if (/^(hi|hello|hey|namaste|नमस्ते)\b[\s,!.]*/.test(q) && q.replace(/^(hi|hello|hey|namaste|नमस्ते)\b[\s,!.]*/, "").split(/\s+/).filter(Boolean).length < 3) {
    content = `Hello! I'm the ARGUS research assistant for **${run.company.legal_name.replace(/\.$/, "")}**. Ask me why it failed, how cash or revenue moved, when key events happened, or what a receipt such as E-001 says.`;
  } else if (/lesson|learn|takeaway|avoid/.test(q) && run.narrative?.lessons.length) {
    content = `Lessons from this case (analytical takeaways):\n${run.narrative.lessons.map((lesson) => `- ${lesson}`).join("\n")}`;
  } else if (/warning|red flag|signal/.test(q) && run.narrative?.warning_signs.length) {
    content = `Warning signs, in the order they appeared:\n${run.narrative.warning_signs.map((sign) => `- **${sign.first_seen ?? ""}** — ${sign.signal}${cite(sign.evidence_ids)}`).join("\n")}`;
  } else if (/why|cause|reason|fail|collapse|wrong|क्यों|कारण/.test(q) && run.hypotheses.length) {
    content = [
      run.narrative?.root_cause_assessment ? `${run.narrative.root_cause_assessment}${cite(run.hypotheses[0].supports.flatMap((claim) => claim.evidence_ids).slice(0, 2))}` : "",
      "**Competing explanations (contributors, not a single proven cause):**",
      ...run.hypotheses.map((hypothesis, index) => `${index + 1}. **${hypothesis.title}** (${hypothesis.confidence}) — ${hypothesis.mechanism}${cite(hypothesis.supports.flatMap((claim) => claim.evidence_ids).slice(0, 3))}`),
    ].filter(Boolean).join("\n");
  } else if (/cash|liquidity|burn|money|पैसा|कैश/.test(q)) {
    content = [trend("Cash"), trend("Operating cash flow")].filter(Boolean).join("\n") || "This run has no verified cash values.";
  } else if (/revenue|sales|loss|profit|income|financ/.test(q)) {
    content = [trend("Revenue"), trend("Net loss"), trend("Operating cash flow")].filter(Boolean).join("\n") || "This run has no verified financial values.";
  } else if (/bankrupt|chapter|outcome|happen|end|दिवालिया/.test(q)) {
    content = `**Outcome: ${run.outcome.label}.** ${run.outcome.summary}${cite(run.outcome.evidence_ids)}`;
  } else if (/timeline|when|date|history/.test(q)) {
    content = `Verified timeline (${run.events.length} events):\n${run.events.map((event) => `- **${event.date}** — ${event.description}${cite(event.evidence_ids)}`).join("\n")}`;
  } else if (/summar|overview|report|brief|key finding|tell me about|who (is|was) |what (is|was|does) (this|the|it)/.test(q) && run.narrative?.key_findings.length) {
    content = [run.report.summary.split("\n\n")[0], "**Key findings:**", ...run.narrative.key_findings.slice(0, 4).map((finding) => `- **${finding.title}** — ${finding.finding}${cite(finding.evidence_ids)}`)].join("\n");
  } else {
    content = "I cannot confirm that from this approved research run. I can explain the verified timeline, financial metrics, outcome, warning signs, or the evidence behind a listed hypothesis.";
  }
  const citations: AssistantCitation[] = [...new Set(cited)].map((evidence_id) => ({ evidence_id }));
  return { content, citations, language };
}
