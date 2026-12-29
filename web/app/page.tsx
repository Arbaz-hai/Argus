"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AssistantPanel from "../components/AssistantPanel";
import CompanyLogo from "../components/CompanyLogo";
import { Brand } from "../components/Brand";
import { Landing, repo } from "../components/Landing";
import {
  Comparison,
  Pipeline,
  Signals,
  ReportActions,
} from "../components/Intelligence";
import {
  PanelLeft,
  Plus,
  LayoutDashboard,
  History,
  BookOpen,
  FileText,
  Settings,
  Search,
  Bot,
  Database,
  GitFork,
  UserRound,
  ArrowUpRight,
  X,
  CircleAlert,
  ChevronRight,
} from "lucide-react";
import Report, {
  formatDate as date,
  formatMoney as money,
} from "../components/Report";
import RichText from "../components/RichText";
import {
  getEvidence,
  loadRun,
  researchWebSocketUrl,
  searchCompanies,
  startResearch,
} from "../lib/api";
import { replayRun, runFromFixture, savedCompanies } from "../lib/demo-data";
import type { Company, Evidence, Metric, ResearchRun } from "../lib/types";

type View =
  | "new"
  | "history"
  | "cases"
  | "settings"
  | "overview"
  | "analysis"
  | "assistant"
  | "evidence"
  | "report";

const chartMetrics: Metric["metric"][] = [
  "Revenue",
  "Net loss",
  "Cash",
  "Operating cash flow",
  "Total debt",
  "Total deposits",
];
const metricTitle = (metric: string) =>
  metric === "Net loss" ? "Net income (loss)" : metric;

function stateLabel(state: string): string {
  return state.replaceAll("_", " ");
}

function EvidencePill({
  id,
  onClick,
}: {
  id: string;
  onClick: (id: string) => void;
}) {
  return (
    <button className="citation" type="button" onClick={() => onClick(id)}>
      {id}
    </button>
  );
}

function latestMetricSignal(
  metrics: Metric[],
  metricName: Metric["metric"],
): { text: string; evidenceId?: string } {
  const series = metrics.filter((metric) => metric.metric === metricName);
  const latest = series.at(-1);
  const first = series.at(0);
  if (!latest || !first)
    return {
      text: `No verified ${metricTitle(metricName).toLowerCase()} values are available in this run.`,
    };
  if (latest === first)
    return {
      text: `${metricTitle(metricName)} was ${money(latest.value)} in ${latest.period}.`,
      evidenceId: latest.evidence_id,
    };
  const change =
    first.value === 0
      ? undefined
      : ((latest.value - first.value) / Math.abs(first.value)) * 100;
  const direction =
    latest.value > first.value
      ? "rose"
      : latest.value < first.value
        ? "fell"
        : "was unchanged";
  return {
    text: `${metricTitle(metricName)} ${direction} from ${money(first.value)} (${first.period}) to ${money(latest.value)} (${latest.period})${change === undefined ? "" : `, a ${Math.abs(change).toFixed(0)}% change`}.`,
    evidenceId: latest.evidence_id,
  };
}

function CompanyProfileCard({ run }: { run: ResearchRun }) {
  const profile = run.profile;
  if (!profile) return null;
  const facts = (
    [
      ["Industry", profile.industry],
      ["Founded", profile.founded],
      ["Headquarters", profile.headquarters],
      ["Peak valuation", profile.peak_valuation],
      ["Listing", profile.exchange],
    ] as Array<[string, string | undefined]>
  ).filter(([, value]) => value);
  return (
    <section className="card profile-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Company profile</p>
          <h2>{run.company.legal_name}</h2>
        </div>
        {profile.business_model && (
          <span className="muted profile-model">{profile.business_model}</span>
        )}
      </div>
      {profile.description && <RichText text={profile.description} />}
      <dl className="profile-grid">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {!!profile.key_people?.length && (
        <div className="people-row">
          {profile.key_people.map((person) => (
            <span key={`${person.name}-${person.role}`}>
              <b>{person.name}</b>
              {person.role}
              {person.period ? ` · ${person.period}` : ""}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function FindingsBrief({
  run,
  onEvidence,
}: {
  run: ResearchRun;
  onEvidence: (id: string) => void;
}) {
  const findings = run.narrative?.key_findings ?? [];
  const cash = latestMetricSignal(run.metrics, "Cash");
  const revenue = latestMetricSignal(run.metrics, "Revenue");
  return (
    <section className="card findings-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Detailed findings</p>
          <h2>What the evidence supports</h2>
        </div>
        <span className="muted">Follow a citation to inspect its source.</span>
      </div>
      <div className="findings-grid">
        {findings.length > 0 ? (
          findings.map((finding, index) => (
            <article className="finding" key={finding.title}>
              <span className="finding-tag">Finding {index + 1}</span>
              <h3>{finding.title}</h3>
              <p>{finding.finding}</p>
              {finding.reasoning && (
                <p className="finding-reason">
                  <b>Why:</b> {finding.reasoning}
                </p>
              )}
              <div className="citation-row">
                {finding.evidence_ids.map((id) => (
                  <EvidencePill key={id} id={id} onClick={onEvidence} />
                ))}
              </div>
            </article>
          ))
        ) : (
          <>
            <article className="finding">
              <span className="finding-tag">Outcome</span>
              <h3>{run.outcome.label}</h3>
              <p>{run.outcome.summary}</p>
              <div className="citation-row">
                {run.outcome.evidence_ids.map((id) => (
                  <EvidencePill key={id} id={id} onClick={onEvidence} />
                ))}
              </div>
            </article>
            <article className="finding">
              <span className="finding-tag">Liquidity signal</span>
              <h3>Cash position</h3>
              <p>{cash.text}</p>
              {cash.evidenceId && (
                <EvidencePill id={cash.evidenceId} onClick={onEvidence} />
              )}
            </article>
            <article className="finding">
              <span className="finding-tag">Operating signal</span>
              <h3>Revenue trend</h3>
              <p>{revenue.text}</p>
              {revenue.evidenceId && (
                <EvidencePill id={revenue.evidenceId} onClick={onEvidence} />
              )}
            </article>
          </>
        )}
      </div>
      <p className="findings-limit">
        Interpretation limit: ARGUS identifies documented conditions and likely
        contributors. It does not claim a single proven cause unless the
        evidence directly says so.
      </p>
    </section>
  );
}

function VerificationLedger({
  run,
  onEvidence,
}: {
  run: ResearchRun;
  onEvidence: (id: string) => void;
}) {
  const supported = run.claims.filter((claim) => claim.result === "supported");
  const removed = run.claims.filter((claim) => claim.result === "unsupported");
  return (
    <section className="verification-ledger">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Verification detail</p>
          <h2>What made it into the analysis</h2>
        </div>
        <span className="muted">
          Unsupported statements are excluded from the report.
        </span>
      </div>
      <div className="ledger-stats">
        <article>
          <strong>{run.verification.checked}</strong>
          <span>claims checked</span>
        </article>
        <article>
          <strong>{run.verification.supported}</strong>
          <span>supported claims</span>
        </article>
        <article>
          <strong>{run.verification.removed}</strong>
          <span>claims removed</span>
        </article>
        <article>
          <strong>{run.evidence.length || run.events.length}</strong>
          <span>
            {run.evidence.length ? "evidence receipts" : "verified events"}
          </span>
        </article>
      </div>
      {supported.length > 0 ? (
        <div className="claim-ledger">
          <h3>Supported statements</h3>
          {supported.map((claim) => (
            <article key={claim.id}>
              <p>{claim.text}</p>
              <div className="citation-row">
                {claim.evidence_ids.map((id) => (
                  <EvidencePill key={id} id={id} onClick={onEvidence} />
                ))}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="ledger-empty">
          No standalone claim survived verification. The dashboard still shows
          only the source-linked metrics and events that were collected.
        </p>
      )}
      {removed.length > 0 && (
        <div className="claim-ledger rejected">
          <h3>Rejected by verification</h3>
          {removed.map((claim) => (
            <article key={claim.id}>
              <p>
                <s>{claim.text}</s>
              </p>
              <small>
                {claim.reason ?? "Evidence was missing or insufficient."}
              </small>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function MetricChart({
  metrics,
  onEvidence,
}: {
  metrics: Metric[];
  onEvidence: (id: string) => void;
}) {
  const available = chartMetrics.filter((name) =>
    metrics.some((metric) => metric.metric === name),
  );
  const [selected, setSelected] = useState<Metric["metric"]>(
    available[0] ?? "Revenue",
  );
  useEffect(() => {
    if (available.length && !available.includes(selected))
      setSelected(available[0]);
  }, [available, selected]);
  const selectedMetrics = metrics.filter(
    (metric) => metric.metric === selected,
  );
  const hasData = selectedMetrics.length > 0;
  const width = Math.max(600, selectedMetrics.length * 105);
  const height = 240;
  const padding = 34;
  const values = selectedMetrics.map((metric) => metric.value);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  const y = (value: number) =>
    height -
    padding -
    ((value - min) / Math.max(1, max - min)) * (height - padding * 2);
  const coordinates = selectedMetrics.map((metric, index) => ({
    metric,
    x:
      padding +
      20 +
      index *
        ((width - padding * 2 - 40) / Math.max(1, selectedMetrics.length - 1)),
    y: y(metric.value),
  }));
  return (
    <section className="card chart-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Financial record</p>
          <h2>Financial trends</h2>
        </div>
        <div
          className="metric-tabs"
          role="group"
          aria-label="Choose a financial metric"
        >
          {available.map((metric) => (
            <button
              key={metric}
              type="button"
              aria-pressed={selected === metric}
              className={selected === metric ? "active" : ""}
              onClick={() => setSelected(metric)}
            >
              {metricTitle(metric)}
            </button>
          ))}
        </div>
      </div>
      {hasData ? (
        <>
          <div className="chart-wrap">
            <svg
              style={{ minWidth: width }}
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={`${metricTitle(selected)} over time`}
            >
              {[0.2, 0.5, 0.8].map((offset) => (
                <line
                  key={offset}
                  x1={padding}
                  x2={width - padding}
                  y1={height * offset}
                  y2={height * offset}
                  className="grid-line"
                />
              ))}
              {min < 0 && (
                <line
                  x1={padding}
                  x2={width - padding}
                  y1={y(0)}
                  y2={y(0)}
                  className="zero-line"
                />
              )}
              <polyline
                points={coordinates
                  .map((point) => `${point.x},${point.y}`)
                  .join(" ")}
                className="chart-line"
              />
              {coordinates.map(({ metric, x, y: pointY }) => (
                <g key={`${metric.period}-${metric.value}`}>
                  <title>
                    {metric.period} · {money(metric.value)}
                  </title>
                  <circle
                    cx={x}
                    cy={pointY}
                    r="5"
                    className={
                      metric.kind === "derived"
                        ? "derived-point"
                        : "disclosed-point"
                    }
                  />
                  <text
                    x={x}
                    y={pointY - 11}
                    textAnchor="middle"
                    className="chart-value"
                  >
                    {money(metric.value)}
                  </text>
                  <text
                    x={x}
                    y={height - 8}
                    textAnchor="middle"
                    className="chart-label"
                  >
                    {metric.period}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <div className="metric-legend">
            <span>
              <i className="legend-dot disclosed" /> Disclosed in source
            </span>
            <span>
              <i className="legend-dot derived" /> Derived calculation
            </span>
            <span>USD, annual</span>
          </div>
          <div className="metric-table">
            {selectedMetrics.map((metric) => (
              <button
                key={`${metric.period}-${metric.value}`}
                type="button"
                disabled={!metric.evidence_id}
                onClick={() =>
                  metric.evidence_id && onEvidence(metric.evidence_id)
                }
              >
                <span>{metric.period}</span>
                <strong>{money(metric.value)}</strong>
                {metric.evidence_id && <small>{metric.evidence_id}</small>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="empty-panel" role="status">
          Financial data will appear after this run has collected and verified
          filing values.
        </div>
      )}
    </section>
  );
}

function EvidenceDrawer({
  evidence,
  problem,
  onClose,
}: {
  evidence: Evidence | undefined;
  problem?: { id: string; message: string; loading?: boolean };
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = !!(evidence || problem);
  useEffect(() => {
    const dialog = ref.current;
    if (open) dialog?.showModal();
    return () => dialog?.close();
  }, [open]);
  if (!open) return null;
  const unavailable = !evidence;
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      className="evidence-drawer"
      aria-label="Evidence details"
    >
      <div className="drawer-content">
        <button
          type="button"
          className="close-button"
          onClick={onClose}
          aria-label="Close evidence"
        >
          <X />
        </button>
        {unavailable ? (
          <>
            <p className="eyebrow">Evidence receipt · {problem?.id}</p>
            <h2>
              {problem?.loading
                ? "Loading evidence…"
                : "Evidence temporarily unavailable"}
            </h2>
            <p className="source-text">{problem?.message}</p>
            {!problem?.loading && (
              <p className="drawer-note">
                The claim remains visible, but its source cannot be inspected
                until the evidence service responds. Do not treat it as newly
                verified.
              </p>
            )}
          </>
        ) : (
          <>
            <p className="eyebrow">Evidence receipt · {evidence.id}</p>
            <h2>{evidence.title}</h2>
            <p className="source-meta">
              {evidence.publisher} · {date(evidence.published_at)}
            </p>
            <blockquote>{evidence.quote}</blockquote>
            <a
              className="source-link"
              href={evidence.url}
              target="_blank"
              rel="noreferrer"
            >
              Open original source <span aria-hidden>↗</span>
            </a>
            <p className="drawer-note">
              Check figures and context against the original filing. Headlines
              are unverified leads.
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}

function OutcomeCard({
  run,
  onEvidence,
}: {
  run: ResearchRun;
  onEvidence: (id: string) => void;
}) {
  return (
    <section className={`outcome-card ${run.outcome.kind}`}>
      <div className="outcome-symbol">
        {run.outcome.kind === "distress_without_failure" ? "↺" : "!"}
      </div>
      <div>
        <p className="eyebrow">Documented outcome</p>
        <h2>{run.outcome.label}</h2>
        {run.outcome.summary.length > 260 ? (
          <details>
            <summary>
              {run.outcome.summary.slice(0, 220).replace(/\s+\S*$/, "") + "…"}{" "}
              <span className="muted">Read more</span>
            </summary>
            <p>{run.outcome.summary}</p>
          </details>
        ) : (
          <p>{run.outcome.summary}</p>
        )}
        <div className="citation-row">
          {run.outcome.evidence_ids.map((id) => (
            <EvidencePill key={id} id={id} onClick={onEvidence} />
          ))}
        </div>
      </div>
    </section>
  );
}

function Timeline({
  run,
  onEvidence,
}: {
  run: ResearchRun;
  onEvidence: (id: string) => void;
}) {
  return (
    <section className="card timeline-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Evidence-backed timeline</p>
          <h2>What the record shows</h2>
        </div>
        <span className="muted">{run.events.length} recorded events</span>
      </div>
      <ol className="timeline">
        {[...run.events]
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((event) => (
            <li key={event.id}>
              <time>{date(event.date, event.date_precision)}</time>
              <div className="timeline-dot" />
              <article>
                <details>
                  <summary>
                    <span className="event-category">
                      {event.category.replaceAll("_", " ")}
                    </span>{" "}
                    {event.description}
                  </summary>
                  {event.significance && (
                    <p className="event-significance">{event.significance}</p>
                  )}
                  <div className="citation-row">
                    {event.evidence_ids.map((id) => (
                      <EvidencePill key={id} id={id} onClick={onEvidence} />
                    ))}
                    <span
                      className={`confidence ${event.confidence.toLowerCase()}`}
                    >
                      {event.confidence}
                    </span>
                  </div>
                </details>
              </article>
            </li>
          ))}
      </ol>
    </section>
  );
}

function Hypotheses({
  run,
  onEvidence,
}: {
  run: ResearchRun;
  onEvidence: (id: string) => void;
}) {
  return (
    <section className="hypotheses-section">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Competing explanations</p>
          <h2>Alternative hypotheses</h2>
        </div>
        <span className="muted">The evidence can support uncertainty.</span>
      </div>
      {run.narrative?.root_cause_assessment && (
        <div className="card root-cause">
          <p className="eyebrow">Root-cause assessment</p>
          <RichText
            text={run.narrative.root_cause_assessment}
            onEvidence={onEvidence}
          />
        </div>
      )}
      <div className="hypothesis-grid">
        {run.hypotheses.map((hypothesis) => (
          <article className="hypothesis-card" key={hypothesis.id}>
            <div className="hypothesis-header">
              <h3>{hypothesis.title}</h3>
              <span
                className={`confidence ${hypothesis.confidence.toLowerCase()}`}
              >
                {hypothesis.confidence}
              </span>
            </div>
            <p>{hypothesis.mechanism}</p>
            <div className="claim-group">
              <strong>Evidence for</strong>
              {hypothesis.supports.map((claim) => (
                <div className="claim" key={claim.id}>
                  <span>{claim.text}</span>
                  {claim.evidence_ids.map((id) => (
                    <EvidencePill key={id} id={id} onClick={onEvidence} />
                  ))}
                </div>
              ))}
            </div>
            {hypothesis.contradicts.length > 0 && (
              <div className="claim-group against">
                <strong>Evidence against</strong>
                {hypothesis.contradicts.map((claim) => (
                  <div className="claim" key={claim.id}>
                    <span>{claim.text}</span>
                    {claim.evidence_ids.map((id) => (
                      <EvidencePill key={id} id={id} onClick={onEvidence} />
                    ))}
                  </div>
                ))}
              </div>
            )}
            {hypothesis.reasoning && (
              <div className="missing">
                <strong>Confidence rationale</strong>
                <p>{hypothesis.reasoning}</p>
              </div>
            )}
            <div className="missing">
              <strong>Still unknown</strong>
              <p>{hypothesis.missing.join(" ")}</p>
            </div>
            <footer>Critic: {hypothesis.critic_notes}</footer>
          </article>
        ))}
      </div>
    </section>
  );
}

function WarningSigns({
  run,
  onEvidence,
}: {
  run: ResearchRun;
  onEvidence: (id: string) => void;
}) {
  const signs = run.narrative?.warning_signs ?? [];
  if (!signs.length) return null;
  return (
    <section className="card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Early warning signs</p>
          <h2>What could have been seen first</h2>
        </div>
        <span className="muted">
          Ordered by first appearance in the record.
        </span>
      </div>
      <ol className="warning-list">
        {signs.map((sign) => (
          <li key={sign.signal}>
            <time>{date(sign.first_seen)}</time>
            <p>{sign.signal}</p>
            <div className="citation-row">
              {sign.evidence_ids.map((id) => (
                <EvidencePill key={id} id={id} onClick={onEvidence} />
              ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function EvidenceLibrary({
  run,
  onEvidence,
}: {
  run: ResearchRun;
  onEvidence: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const items = run.evidence.filter((item) =>
    `${item.id} ${item.title} ${item.publisher} ${item.text ?? item.quote}`
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  return (
    <section className="card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Evidence library</p>
          <h2>{run.evidence.length} evidence records</h2>
        </div>
        <input
          className="evidence-filter"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter evidence…"
          aria-label="Filter evidence"
        />
      </div>
      {run.evidence.length === 0 ? (
        <div className="empty-panel">
          Evidence receipts appear once the run has collected sources.
        </div>
      ) : (
        <div className="evidence-grid">
          {!items.length && <p>No sources match your filter.</p>}
          {items.map((item) => (
            <article key={item.id} className="evidence-item">
              <header>
                <button
                  type="button"
                  className="citation"
                  onClick={() => onEvidence(item.id)}
                >
                  {item.id}
                </button>
                <span>
                  {item.publisher} · {date(item.published_at)}
                </span>
              </header>
              <h3>{item.title}</h3>
              <p>{item.text ?? item.quote}</p>
              <a href={item.url} target="_blank" rel="noreferrer">
                Open source ↗
              </a>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default function HomePage() {
  const [run, setRun] = useState<ResearchRun>(replayRun);
  const [view, setView] = useState<View>("overview");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Company[]>(savedCompanies);
  const [loading, setLoading] = useState(false);
  const [selectedEvidence, setSelectedEvidence] = useState<Evidence>();
  const [evidenceProblem, setEvidenceProblem] = useState<{
    id: string;
    message: string;
    loading?: boolean;
  }>();
  const [dataError, setDataError] = useState<string>();
  const [apiOffline, setApiOffline] = useState(false);
  const [connection, setConnection] = useState<
    "replay" | "live" | "connecting" | "polling"
  >("replay");
  const [landing, setLanding] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [light, setLight] = useState(false);
  const [history, setHistory] = useState<
    Array<{ id: string; company: Company; fixture: boolean }>
  >([]);
  const [directoryOffline, setDirectoryOffline] = useState(false);
  const [searching, setSearching] = useState(false);
  const [started, setStarted] = useState(false);
  const request = useRef(0);
  const receipt = useRef(0);
  useEffect(() => {
    try {
      setLight(localStorage.getItem("argus-theme") === "light");
      const entries = JSON.parse(localStorage.getItem("argus-history") || "[]");
      if (Array.isArray(entries))
        setHistory(
          entries.filter(
            (e) => e?.company?.legal_name && typeof e.id === "string",
          ),
        );
    } catch {
      /* Storage is optional. */
    }
  }, []);
  useEffect(() => {
    if (!started || !["completed", "completed_with_limits"].includes(run.state))
      return;
    setHistory((prev) => {
      const next = [
        {
          id: run.id,
          company: run.company,
          fixture: !!(run.replay || run.fixture),
        },
        ...prev.filter((e) => e.id !== run.id),
      ].slice(0, 20);
      try {
        localStorage.setItem("argus-history", JSON.stringify(next));
      } catch {
        /* Keep this session in memory. */
      }
      return next;
    });
  }, [started, run.id, run.state, run.fixture, run.replay, run.company]);
  function navigate(next: View) {
    setLanding(false);
    setView(next);
    setDataError(undefined);
    window.scrollTo(0, 0);
    if (next === "new") {
      setQuery("");
      requestAnimationFrame(() =>
        document.getElementById("company-search")?.focus(),
      );
    }
  }

  useEffect(() => {
    let active = true;
    setSearching(true);
    setDirectoryOffline(false);
    const controller = new AbortController();
    const lookup = window.setTimeout(() => {
      void searchCompanies(query, () => {
        if (active) setDirectoryOffline(true);
      },controller.signal).then((next) => {
        if (active) {
          setResults(next);
          setSearching(false);
        }
      });
    }, 160);
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(lookup);
    };
  }, [query]);

  useEffect(() => {
    const url = researchWebSocketUrl(run.id);
    if (
      !started ||
      !url ||
      run.replay ||
      ["completed", "completed_with_limits", "failed"].includes(run.state)
    ) {
      setConnection("replay");
      return;
    }
    setConnection("connecting");
    const socket = new WebSocket(url);
    let closedByEffect = false;
    socket.onopen = () => setConnection("live");
    socket.onmessage = (event) => {
      try {
        const envelope = JSON.parse(event.data) as {
          type?: string;
          data?: unknown;
        };
        const update = (envelope.data ?? envelope) as {
          node?: string;
          state?: string;
          detail?: string;
          node_status?:
            | Record<string, string | { state?: string; detail?: string }>
            | ResearchRun["node_status"];
          run?: Partial<ResearchRun>;
        };
        setRun((current) => {
          if (update.run) return { ...current, ...update.run };
          if (update.node_status) {
            const statuses = Array.isArray(update.node_status)
              ? update.node_status
              : Object.entries(update.node_status).map(([key, value]) => ({
                  key,
                  label:
                    current.node_status.find((node) => node.key === key)
                      ?.label ?? key.replaceAll("_", " "),
                  state: (typeof value === "string"
                    ? value
                    : (value.state ??
                      "queued")) as ResearchRun["node_status"][number]["state"],
                  detail: typeof value === "string" ? undefined : value.detail,
                }));
            return { ...current, node_status: statuses };
          }
          if (!update.node || !update.state) return current;
          return {
            ...current,
            node_status: current.node_status.map((node) =>
              node.key === update.node
                ? {
                    ...node,
                    state: update.state as typeof node.state,
                    detail: update.detail ?? node.detail,
                  }
                : node,
            ),
          };
        });
      } catch {
        /* Ignore malformed status messages; polling/API remains the source of truth. */
      }
    };
    // Closing a still-connecting socket on company switch also fires "error"; that is not a lost connection.
    socket.onerror = () => {
      if (!closedByEffect) setConnection("polling");
    };
    socket.onclose = () => {
      if (!closedByEffect) setConnection("polling");
    };
    return () => {
      closedByEffect = true;
      socket.close();
    };
  }, [started, run.id, run.replay, run.state]);

  useEffect(() => {
    if (!started || run.replay || !["queued", "running"].includes(run.state))
      return;
    let active = true;
    let timer: number | undefined;
    let fetching = false;
    const refresh = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const next = await loadRun(run.id, run.company, Boolean(run.fixture));
        if (active) {
          setRun(next);
          setDataError(undefined);
          if (
            ["completed", "completed_with_limits", "failed"].includes(
              next.state,
            ) &&
            timer !== undefined
          ) {
            window.clearInterval(timer);
          }
        }
      } catch (error) {
        if (active)
          setDataError(
            error instanceof Error
              ? error.message
              : "Could not refresh live research. Showing the last verified view.",
          );
      } finally {
        fetching = false;
      }
    };
    timer = window.setInterval(() => void refresh(), 1_000);
    void refresh();
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [started, run.company, run.id, run.replay, run.state, run.fixture]);

  const evidenceById = useMemo(
    () => new Map(run.evidence.map((item) => [item.id, item])),
    [run.evidence],
  );
  const showEvidence = (id: string) => {
    const serial = ++receipt.current;
    const local = evidenceById.get(id);
    if (local) {
      setEvidenceProblem(undefined);
      setSelectedEvidence(local);
      return;
    }
    setSelectedEvidence(undefined);
    setEvidenceProblem({
      id,
      loading: true,
      message: "Requesting the saved source excerpt…",
    });
    void getEvidence(run.id, id)
      .then((evidence) => {
        if (serial !== receipt.current) return;
        setSelectedEvidence(evidence);
        setEvidenceProblem(undefined);
      })
      .catch(
        () =>
          serial === receipt.current &&
          setEvidenceProblem({
            id,
            message:
              "The evidence service did not return this source. Please retry or inspect the run later.",
          }),
      );
  };

  const chooseCompany = async (
    company: Company,
    existing?: string,
    fixture?: boolean,
  ) => {
    setLoading(true);
    const serial = ++request.current;
    navigate("overview");
    setStarted(false);
    setApiOffline(false);
    setDataError(undefined);
    // The built-in cards use the curated replay dataset; a live SEC search runs the agent graph.
    const useReplayFixture =
      fixture ?? savedCompanies.some((saved) => saved.id === company.id);
    if (useReplayFixture && !existing && process.env.NEXT_PUBLIC_ARGUS_BACKEND) {
      const saved = runFromFixture(company);
      if (saved) {
        setRun(saved);
        setStarted(true);
        setLoading(false);
        return;
      }
    }
    try {
      const next = existing
        ? await loadRun(existing, company, useReplayFixture)
        : await startResearch(company, useReplayFixture);
      if (serial !== request.current) return;
      setRun(next);
      setStarted(true);
    } catch (error) {
      if (serial !== request.current) return;
      const offline = useReplayFixture ? runFromFixture(company) : undefined;
      if (offline) {
        setRun(offline);
        setApiOffline(true);
        setStarted(true);
      } else
        setDataError(
          existing
            ? "This saved run is no longer available. Search the company to run it again."
            : error instanceof Error
              ? error.message
              : "Unable to start research.",
        );
    } finally {
      if (serial === request.current) setLoading(false);
    }
  };
  const views = [
    ["new", "New Investigation", Plus],
    ["overview", "Dashboard", LayoutDashboard],
    ["history", "Investigation History", History],
    ["cases", "Case Studies", BookOpen],
    ["analysis", "Root causes", GitFork],
    ["evidence", "Evidence", Database],
    ["assistant", "Ask ARGUS", Bot],
    ["report", "Reports", FileText],
    ["settings", "Settings", Settings],
  ] as const;
  const ready =
    started && ["completed", "completed_with_limits"].includes(run.state);
  const detail = [
    "overview",
    "report",
    "analysis",
    "assistant",
    "evidence",
  ].includes(view);
  const choices = view === "cases" ? savedCompanies : results;
  const recent = view === "history" || (!started && view === "report");
  if (landing)
    return (
      <Landing
        start={() => navigate("new")}
        open={(c) => void chooseCompany(c)}
      />
    );
  return (
    <div
      className={`shell ${collapsed ? "compact" : ""} ${light ? "light" : ""} ${ready && detail && view !== "report" && view !== "assistant" ? "withRail" : ""}`}
    >
      <a className="skip" href="#workspace">
        Skip navigation
      </a>
      <header className="bar">
        <button
          aria-label="Argus home"
          onClick={() => {
            setLanding(true);
            window.scrollTo(0, 0);
          }}
        >
          <Brand />
        </button>
        <button
          className="collapse"
          aria-label="Toggle navigation"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          <PanelLeft />
        </button>
        <span className="crumb">{views.find((v) => v[0] === view)?.[1]}</span>
        <button className="quick" onClick={() => navigate("new")}>
          <Search />
          Search companies
        </button>
        {process.env.NEXT_PUBLIC_API_BASE_URL === "" && (
          <a href="/account">
            <UserRound /> Account
          </a>
        )}
      </header>
      <nav className="side" aria-label="Workspace">
        {views.map(([id, label, Icon]) => (
          <button
            key={id}
            title={label}
            aria-label={label}
            aria-current={view === id ? "page" : undefined}
            className={id === "new" ? "primary" : ""}
            onClick={() => navigate(id)}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
        <a
          href={repo + "/blob/main/architecture.md"}
          title="Documentation"
          aria-label="Documentation"
        >
          <BookOpen />
          <span>Documentation</span>
        </a>
      </nav>
      <main id="workspace" className="workspace" tabIndex={-1}>
        {dataError && (
          <div role="alert" className="data-error">
            {dataError}{" "}
            <button onClick={() => navigate("new")}>Search again</button>
          </div>
        )}
        {(view === "new" || view === "cases") && (
          <section className="picker">
            <p className="eyebrow">
              {view === "new" ? "Company research" : "Saved examples"}
            </p>
            <h1>
              {view === "new"
                ? "Start an investigation"
                : "Explore case studies"}
            </h1>
            {view === "new" && (
              <>
                <p>
                  Search US public companies by name, ticker or SEC identifier.
                </p>
                <label className="searchBox">
                  <Search />
                  <input
                    type="search"
                    aria-label="Search companies"
                    id="company-search"
                    placeholder="Company, ticker or CIK"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
              </>
            )}
            <h3>
              {view === "new" && query.trim()
                ? "Search results"
                : "Curated case studies"}
            </h3>
            {directoryOffline && view === "new" && (
              <p role="status" className="notice">
                Company search is unavailable. Showing matching saved cases
                only.
              </p>
            )}
            {searching && view === "new" ? (
              <p role="status">Searching…</p>
            ) : choices.length ? (
              choices.slice(0, 12).map((c) => (
                <button
                  key={c.id}
                  className="choice"
                  onClick={() => void chooseCompany(c)}
                >
                  <CompanyLogo
                    name={c.legal_name}
                    ticker={c.ticker}
                    cik={c.cik}
                    size={32}
                  />
                  <span>
                    <b>{c.legal_name}</b>
                    <small>
                      {c.ticker} · CIK {c.cik}
                    </small>
                  </span>
                  <small>
                    {savedCompanies.some((v) => v.id === c.id)
                      ? "Case study"
                      : "Live SEC research"}
                  </small>
                  <ChevronRight />
                </button>
              ))
            ) : (
              <p role="status">
                No matches. Try a ticker or another company name.
              </p>
            )}
          </section>
        )}
        {recent && (
          <section className="picker">
            <h1>
              {view === "history" ? "Investigation history" : "Saved reports"}
            </h1>
            <p>
              Recent investigations on this browser. Server records may expire.
            </p>
            {history.map((h) => (
              <button
                className="choice"
                key={h.id}
                onClick={() => {
                  void chooseCompany(h.company, h.id, h.fixture);
                  if (view === "report") setView("report");
                }}
              >
                <FileText />
                <span>
                  {h.company.legal_name}
                  <small>
                    {h.fixture ? "Case study" : "SEC research"} ·{" "}
                    {h.id.slice(0, 10)}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
            {!history.length && <p>No completed investigations yet.</p>}
            <button className="secondary" onClick={() => navigate("new")}>
              New investigation
            </button>
          </section>
        )}
        {view === "settings" && (
          <section className="picker">
            <h1>Workspace settings</h1>
            <p>Preferences apply to this browser.</p>
            <button
              className="choice"
              role="switch"
              aria-checked={light}
              onClick={() => {
                setLight(!light);
                try {
                  localStorage.setItem("argus-theme", String(!light));
                } catch {}
              }}
            >
              Light workspace <b>{light ? "On" : "Off"}</b>
            </button>
            <button
              className="choice"
              onClick={() => {
                setHistory([]);
                try {
                  localStorage.removeItem("argus-history");
                } catch {}
              }}
              disabled={!history.length}
            >
              Clear local history <small>{history.length} entries</small>
            </button>
          </section>
        )}
        {detail && !recent && !started && !loading && !dataError && (
          <section className="picker">
            <h1>No investigation selected</h1>
            <button className="primary" onClick={() => navigate("new")}>
              Select a company
            </button>
          </section>
        )}
        {detail && loading && (
          <div className="skeleton" role="status">
            Opening investigation…
          </div>
        )}
        {detail && started && (
          <>
            <div className="identity">
              <CompanyLogo
                name={run.company.legal_name}
                cik={run.company.cik}
                ticker={run.company.ticker}
                size={44}
              />
              <div>
                <span className="eyebrow">
                  {run.fixture || run.replay
                    ? "Case study"
                    : "SEC investigation"}{" "}
                  · {run.company.ticker || run.company.cik}
                </span>
                <h1>{run.company.legal_name}</h1>
              </div>
              <span className="runState">
                {stateLabel(run.state)}
                {run.completed_at &&
                  Date.parse(run.completed_at) >= Date.parse(run.started_at) &&
                  " · " +
                    (
                      (Date.parse(run.completed_at) -
                        Date.parse(run.started_at)) /
                      1000
                    ).toFixed(1) +
                    "s"}
              </span>
            </div>
            {apiOffline && (
              <p className="notice" role="status">
                The research service is unavailable. Viewing the saved case
                study.
              </p>
            )}
            {view !== "report" && <Pipeline run={run} />}
            {!ready && run.state !== "failed" && (
              <div className="skeleton" role="status">
                Collecting evidence · {connection}
              </div>
            )}
            {run.state === "failed" && (
              <p role="alert" className="data-error">
                <CircleAlert /> Investigation failed.{" "}
                <button onClick={() => void chooseCompany(run.company)}>
                  Retry
                </button>
              </p>
            )}
            {ready && (
              <>
                <nav className="tabs" aria-label="Investigation sections">
                  {views
                    .filter((v) =>
                      [
                        "overview",
                        "analysis",
                        "evidence",
                        "assistant",
                        "report",
                      ].includes(v[0]),
                    )
                    .map(([id, title]) => (
                      <button
                        key={id}
                        aria-current={id === view ? "page" : undefined}
                        onClick={() => navigate(id)}
                      >
                        {title}
                      </button>
                    ))}
                </nav>
                {run.state === "completed_with_limits" && (
                  <p className="notice">
                    {run.error_message ||
                      run.report.limitations.join(" ") ||
                      "Some data sources were unavailable."}
                  </p>
                )}
                {view === "overview" && (
                  <>
                    <section className="overview-grid">
                      <OutcomeCard run={run} onEvidence={showEvidence} />
                      <section className="verification-card">
                        <p className="eyebrow">Verification gate</p>
                        <strong>
                          {run.verification.supported}
                          <small>
                            {" "}
                            / {run.verification.checked} claims supported
                          </small>
                        </strong>
                        <div className="verification-bar">
                          <span
                            style={{
                              width: `${run.verification.checked > 0 ? (run.verification.supported / run.verification.checked) * 100 : 0}%`,
                            }}
                          />
                        </div>
                        <p>
                          {run.verification.removed} unsupported{" "}
                          {run.verification.removed === 1 ? "claim" : "claims"}{" "}
                          removed before the report. {run.evidence.length}{" "}
                          evidence receipts on file.
                        </p>
                      </section>
                    </section>
                    <div className="card">
                      <Comparison run={run} />
                    </div>
                    <CompanyProfileCard run={run} />
                    <FindingsBrief run={run} onEvidence={showEvidence} />
                    <MetricChart
                      metrics={run.metrics}
                      onEvidence={showEvidence}
                    />
                    {run.inflections.length > 0 && (
                      <section className="inflection-strip">
                        <p className="eyebrow">Turning points</p>
                        {run.inflections.map((point) => (
                          <article key={point.id}>
                            <strong>
                              {point.period} · {metricTitle(point.metric)}
                              {point.size
                                ? ` · ${point.size > 0 ? "+" : ""}${(point.size * 100).toFixed(0)}%`
                                : ""}
                            </strong>
                            <p>{point.explanation}</p>
                            <div>
                              {point.evidence_ids.map((id) => (
                                <EvidencePill
                                  key={id}
                                  id={id}
                                  onClick={showEvidence}
                                />
                              ))}
                            </div>
                          </article>
                        ))}
                      </section>
                    )}
                    {!run.events.length && (
                      <p className="notice">No dated events were returned.</p>
                    )}
                    <Timeline run={run} onEvidence={showEvidence} />
                  </>
                )}

                {view === "analysis" && (
                  <>
                    <Signals run={run} onEvidence={showEvidence} />
                    <Hypotheses run={run} onEvidence={showEvidence} />
                    <WarningSigns run={run} onEvidence={showEvidence} />
                    <section className="pattern-card">
                      <p className="eyebrow">
                        Pattern match · {Math.round(run.patterns.score * 100)}%
                        similarity
                      </p>
                      <h2>{run.patterns.archetype}</h2>
                      <p>{run.patterns.description}</p>
                      {!!run.patterns.similarities?.length && (
                        <p>
                          <b>Shared signals:</b>{" "}
                          {run.patterns.similarities.join("; ")}
                        </p>
                      )}
                      {!!run.patterns.differences?.length && (
                        <p>
                          <b>Differences:</b>{" "}
                          {run.patterns.differences.join("; ")}
                        </p>
                      )}
                      <div className="case-comparisons">
                        {run.patterns.similar_cases.map((item) => (
                          <article key={item.name}>
                            <div className="case-head">
                              <CompanyLogo name={item.name} size={28} />
                              <strong>{item.name}</strong>
                            </div>
                            {item.outcome && (
                              <small className="capitalize">
                                {item.outcome}
                              </small>
                            )}
                            <p>{item.similarity}</p>
                            <p>{item.difference}</p>
                          </article>
                        ))}
                      </div>
                    </section>
                    <VerificationLedger run={run} onEvidence={showEvidence} />
                  </>
                )}

                {view === "evidence" && (
                  <EvidenceLibrary run={run} onEvidence={showEvidence} />
                )}
                {view === "report" && (
                  <>
                    <ReportActions run={run} />
                    <Report run={run} onEvidence={showEvidence} />
                  </>
                )}
              </>
            )}
          </>
        )}
      </main>
      {ready && (
        <aside
          className={view === "assistant" ? "intel expanded" : "intel"}
          hidden={!detail || view === "report"}
        >
          <AssistantPanel key={run.id} run={run} onEvidence={showEvidence} />
          {view !== "assistant" && (
            <div className="related">
              <h3>Related evidence</h3>
              {run.evidence.slice(0, 3).map((e) => (
                <button key={e.id} onClick={() => showEvidence(e.id)}>
                  {e.title}
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          )}
        </aside>
      )}
      <EvidenceDrawer
        evidence={selectedEvidence}
        problem={evidenceProblem}
        onClose={() => {
          receipt.current++;
          setSelectedEvidence(undefined);
          setEvidenceProblem(undefined);
        }}
      />
    </div>
  );
}
