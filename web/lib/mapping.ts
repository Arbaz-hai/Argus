import type {
  Claim,
  Company,
  CompanyProfile,
  Confidence,
  Evidence,
  Hypothesis,
  Metric,
  MetricName,
  Narrative,
  NodeState,
  OutcomeKind,
  ResearchRun,
  SourceRecord,
} from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The API's normalized run records, as returned by the research endpoints. */
export interface RunParts {
  status: {
    id: string;
    state: ResearchRun["state"];
    started_at: string;
    completed_at?: string;
    error_message?: string;
    node_status?: Record<string, string | { state?: string; detail?: string }>;
  };
  events: any[];
  metrics: any[];
  outcome: any | null;
  inflections: any[];
  hypotheses: any[];
  claims: any[];
  patterns: any;
  report: any | null;
  evidence: any[];
}

export const nodeLabels: Record<string, string> = {
  resolve_company: "Confirm company",
  collect: "Collect primary sources",
  extract_events: "Extract dated events",
  compute_financials: "Compute financials",
  assess_outcome: "Assess outcome",
  detect_inflections: "Detect inflections",
  propose_hypotheses: "Propose hypotheses",
  critic: "Critique explanations",
  verify_claims: "Verify claims",
  match_patterns: "Match patterns",
  write_report: "Write evidence report",
};

const metricLabels: Record<string, MetricName> = {
  revenue: "Revenue",
  cash: "Cash",
  net_loss: "Net loss",
  operating_cash_flow: "Operating cash flow",
  total_debt: "Total debt",
  total_deposits: "Total deposits",
};

export function confidence(value: unknown): Confidence {
  const normalized = String(value ?? "insufficient").toLowerCase();
  if (normalized === "high") return "High";
  if (normalized === "moderate" || normalized === "medium") return "Moderate";
  if (normalized === "low") return "Low";
  return "Insufficient";
}

function nodeState(value: unknown): NodeState {
  return ["queued", "running", "done", "skipped", "failed"].includes(
    String(value),
  )
    ? (String(value) as NodeState)
    : "queued";
}

function outcomeLabel(status: string): string {
  const labels: Record<string, string> = {
    bankruptcy: "Bankruptcy filing",
    distress_without_failure: "Distress without failure",
    going_concern: "Going-concern warning",
    wound_down: "Wound down",
    delisted: "Delisted",
  };
  return (
    labels[status] ??
    status
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

const ids = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(String) : [];
const keysOf = (item: any): string[] =>
  ids(
    item?.evidence_ids ??
      item?.evidence_keys ??
      item?.cited_evidence ??
      item?.cited_evidence_keys,
  );
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(String) : value ? [String(value)] : [];

export function mapEvidence(raw: any): Evidence {
  const source = raw.source ?? {};
  const text = String(raw.text ?? "");
  const start = Number(raw.quote_start ?? 0);
  const end = Number(raw.quote_end ?? text.length);
  return {
    id: String(raw.evidence_key ?? raw.id),
    source_id: String(raw.source_id ?? ""),
    title: String(source.title ?? `Evidence ${raw.evidence_key ?? raw.id}`),
    url: String(source.url ?? "#"),
    publisher: String(source.publisher ?? "Source record"),
    published_at: String(source.published_at ?? ""),
    quote: text.slice(start, end) || text,
    text,
  };
}

function mapNarrative(raw: any): Narrative | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  return {
    executive_summary: raw.executive_summary
      ? String(raw.executive_summary)
      : undefined,
    key_findings: (Array.isArray(raw.key_findings) ? raw.key_findings : []).map(
      (item: any) => ({
        title: String(item.title ?? "Finding"),
        finding: String(item.finding ?? ""),
        reasoning: item.reasoning ? String(item.reasoning) : undefined,
        evidence_ids: keysOf(item),
      }),
    ),
    root_cause_assessment: raw.root_cause_assessment
      ? String(raw.root_cause_assessment)
      : undefined,
    warning_signs: (Array.isArray(raw.warning_signs)
      ? raw.warning_signs
      : []
    ).map((item: any) => ({
      signal: String(item.signal ?? ""),
      first_seen: item.first_seen ? String(item.first_seen) : undefined,
      evidence_ids: keysOf(item),
    })),
    lessons: strings(raw.lessons),
  };
}

function mapSources(raw: unknown): SourceRecord[] {
  return (Array.isArray(raw) ? raw : []).map((item: any, index) => ({
    id: String(item.source_key ?? item.id ?? `S-${index + 1}`),
    title: String(item.title ?? "Source"),
    url: String(item.url ?? "#"),
    publisher: String(item.publisher ?? "Source record"),
    published_at: item.published_at ? String(item.published_at) : undefined,
    source_type: item.source_type ? String(item.source_type) : undefined,
  }));
}

/** Map normalized run records to the dashboard model. Used by live runs and offline fixtures alike. */
export function mapRun(
  parts: RunParts,
  company: Company,
  fixture: boolean,
): ResearchRun {
  const report = parts.report ?? {};
  const claims: Claim[] = (parts.claims ?? []).map((claim: any) => ({
    id: String(claim.id),
    text: String(claim.text),
    evidence_ids: keysOf(claim),
    result:
      claim.result === "supported"
        ? ("supported" as const)
        : ("unsupported" as const),
    reason: claim.reason ? String(claim.reason) : undefined,
  }));
  const supportedClaims = claims.filter(
    (claim) => claim.result === "supported",
  );
  const notesOrClaims = (
    notes: unknown,
    evidenceIds: unknown,
    prefix: string,
  ): Claim[] => {
    if (Array.isArray(notes) && notes.length > 0) {
      return notes.map((note: any, index) => ({
        id: `${prefix}-${index}`,
        text: String(note.text),
        evidence_ids: keysOf(note),
        result: "supported" as const,
      }));
    }
    const wanted = ids(evidenceIds);
    const matches = supportedClaims.filter((claim) =>
      claim.evidence_ids.some((id) => wanted.includes(id)),
    );
    return matches.length > 0
      ? matches.slice(0, 3)
      : wanted.map((id) => ({
          id: `${prefix}-${id}`,
          text: `Evidence receipt ${id}`,
          evidence_ids: [id],
          result: "supported" as const,
        }));
  };
  const reportHypotheses: any[] = Array.isArray(report.hypotheses)
    ? report.hypotheses
    : [];
  const significance = new Map<string, string>(
    (Array.isArray(report.timeline) ? report.timeline : []).map((item: any) => [
      `${item.date}|${item.description}`,
      String(item.significance ?? ""),
    ]),
  );
  const nodeStatus = Object.entries(parts.status.node_status ?? {}).map(
    ([key, value]) => ({
      key,
      label: nodeLabels[key] ?? key.replaceAll("_", " "),
      state: nodeState(typeof value === "string" ? value : value.state),
      detail: typeof value === "string" ? undefined : value.detail,
    }),
  );
  const evidence = (parts.evidence ?? []).map(mapEvidence);
  const patterns = parts.patterns ?? {};
  const similarCases = Array.isArray(patterns.similar_cases)
    ? patterns.similar_cases
    : [];
  const metrics: Metric[] = (parts.metrics ?? [])
    .filter((metric: any) => String(metric.metric) in metricLabels)
    .map((metric: any) => ({
      metric: metricLabels[String(metric.metric)],
      period: String(metric.period).replace("-", " "),
      value:
        String(metric.unit).toUpperCase() === "USD"
          ? Number(metric.value) / 1_000_000
          : Number(metric.value),
      unit: "USD millions" as const,
      kind:
        metric.kind === "derived"
          ? ("derived" as const)
          : ("disclosed" as const),
      evidence_id:
        (metric.evidence_id ?? metric.evidence_key)
          ? String(metric.evidence_id ?? metric.evidence_key)
          : undefined,
    }))
    .sort((a: Metric, b: Metric) => a.period.localeCompare(b.period));
  // Profile fields may arrive as lists (e.g. several founders); render them as one readable value.
  const profile: CompanyProfile | undefined =
    report.profile && Object.keys(report.profile).length > 0
      ? (Object.fromEntries(
          Object.entries(report.profile).map(([key, value]) => [
            key,
            key !== "key_people" && Array.isArray(value)
              ? value.join(", ")
              : value,
          ]),
        ) as CompanyProfile)
      : undefined;
  const narrative = mapNarrative(report.narrative);
  const limitations = strings(report.limitations);
  return {
    id: parts.status.id,
    company,
    state: parts.status.state,
    started_at: parts.status.started_at,
    completed_at: parts.status.completed_at,
    error_message: parts.status.error_message,
    replay:
      fixture &&
      ["completed", "completed_with_limits", "failed"].includes(
        parts.status.state,
      ),
    fixture,
    node_status: nodeStatus,
    evidence,
    events: (parts.events ?? [])
      .map((event: any, index: number) => ({
        id: String(event.id ?? `event-${index}`),
        date: String(event.date),
        date_precision: event.date_precision,
        category: String(event.category ?? "event").replaceAll("_", " "),
        description: String(event.description),
        evidence_ids: keysOf(event),
        confidence: confidence(event.confidence),
        significance: event.significance
          ? String(event.significance)
          : significance.get(`${event.date}|${event.description}`) || undefined,
      }))
      .sort((a: { date: string }, b: { date: string }) =>
        a.date.localeCompare(b.date),
      ),
    metrics,
    inflections: (parts.inflections ?? []).map((item: any, index: number) => ({
      id: String(item.id ?? `inflection-${index}`),
      period: String(item.period).replace("-", " "),
      metric: metricLabels[String(item.metric)] ?? String(item.metric),
      size: Number(item.size),
      explanation: String(item.explanation),
      evidence_ids: keysOf(item),
    })),
    outcome: {
      kind: (parts.outcome?.status ?? "unknown") as OutcomeKind,
      label: outcomeLabel(String(parts.outcome?.status ?? "unknown")),
      assessed_at: report.outcome?.date ? String(report.outcome.date) : "",
      summary: String(
        parts.outcome?.summary ?? "The outcome has not been assessed yet.",
      ),
      evidence_ids: keysOf(parts.outcome),
    },
    hypotheses: (parts.hypotheses ?? []).map(
      (hypothesis: any, index: number): Hypothesis => {
        const extra = reportHypotheses[index] ?? {};
        return {
          id: String(hypothesis.id ?? `hypothesis-${index}`),
          title: String(
            extra.title ?? hypothesis.title ?? `Explanation ${index + 1}`,
          ),
          mechanism: String(hypothesis.mechanism),
          supports: notesOrClaims(
            extra.support_notes,
            hypothesis.supports,
            `h${index}-for`,
          ),
          contradicts: notesOrClaims(
            extra.contradict_notes,
            hypothesis.contradicts,
            `h${index}-against`,
          ).filter((claim) => claim.evidence_ids.length > 0),
          missing: strings(hypothesis.missing),
          confidence: confidence(hypothesis.confidence),
          critic_notes: String(
            hypothesis.critic_notes ??
              "No additional critic note was recorded.",
          ),
          reasoning: extra.reasoning ? String(extra.reasoning) : undefined,
        };
      },
    ),
    claims,
    patterns: {
      archetype: String(
        patterns.archetype ?? patterns.archetype_key ?? "No good match",
      ),
      score: Number(patterns.score ?? 0),
      description: String(
        patterns.description ??
          "No sufficiently supported pattern match is available.",
      ),
      similarities: strings(patterns.similarities),
      differences: strings(patterns.differences),
      caution: patterns.caution ? String(patterns.caution) : undefined,
      similar_cases: similarCases.slice(0, 3).map((item: any) => ({
        name:
          typeof item === "string"
            ? item.replaceAll("_", " ")
            : String(item.name ?? "Comparable case"),
        similarity:
          typeof item === "string"
            ? "See recorded similarities"
            : String(item.summary ?? item.similarity ?? ""),
        difference:
          typeof item === "string"
            ? "See recorded differences"
            : String(item.difference ?? ""),
        outcome:
          typeof item === "string"
            ? undefined
            : item.outcome
              ? String(item.outcome)
              : undefined,
      })),
    },
    verification: {
      checked: Number(report.verification?.checked ?? claims.length),
      supported: Number(
        report.verification?.supported ?? supportedClaims.length,
      ),
      removed: Number(
        report.verification?.removed ?? claims.length - supportedClaims.length,
      ),
    },
    report: {
      title: String(
        report.title ?? `${company.legal_name}: evidence-backed decline review`,
      ),
      summary: String(
        report.summary ??
          narrative?.executive_summary ??
          "The completed research run contains only evidence-linked findings.",
      ),
      limitations:
        limitations.length > 0
          ? limitations
          : ["Public evidence can identify contributors, not prove causation."],
    },
    profile,
    narrative,
    sources: mapSources(report.sources),
  };
}
