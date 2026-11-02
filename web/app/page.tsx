"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AssistantPanel from "../components/AssistantPanel";
import CompanyLogo from "../components/CompanyLogo";
import CompanySpotlight from "../components/CompanySpotlight";
import Report, { formatDate as date, formatMoney as money } from "../components/Report";
import RichText from "../components/RichText";
import { getEvidence, loadRun, researchWebSocketUrl, searchCompanies, startResearch } from "../lib/api";
import { replayRun, runFromFixture, savedCompanies } from "../lib/demo-data";
import type { Company, Evidence, Metric, ResearchRun } from "../lib/types";

type View = "overview" | "analysis" | "assistant" | "evidence" | "report";

const nodeOrder = ["resolve_company", "collect", "extract_events", "compute_financials", "assess_outcome", "detect_inflections", "propose_hypotheses", "critic", "verify_claims", "match_patterns", "write_report"];
const chartMetrics: Metric["metric"][] = ["Revenue", "Net loss", "Cash", "Operating cash flow", "Total debt", "Total deposits"];
const metricTitle = (metric: string) => metric === "Net loss" ? "Net income (loss)" : metric;

function stateLabel(state: string): string {
  return state.replaceAll("_", " ");
}

function EvidencePill({ id, onClick }: { id: string; onClick: (id: string) => void }) {
  return <button className="citation" type="button" onClick={() => onClick(id)}>{id}</button>;
}

function StatusIcon({ state }: { state: string }) {
  return <span className={`status-icon ${state}`} aria-label={state}>{state === "done" ? "✓" : state === "running" ? "…" : state === "failed" ? "!" : "○"}</span>;
}

function latestMetricSignal(metrics: Metric[], metricName: Metric["metric"]): { text: string; evidenceId?: string } {
  const series = metrics.filter((metric) => metric.metric === metricName);
  const latest = series.at(-1);
  const first = series.at(0);
  if (!latest || !first) return { text: `No verified ${metricTitle(metricName).toLowerCase()} values are available in this run.` };
  if (latest === first) return { text: `${metricTitle(metricName)} was ${money(latest.value)} in ${latest.period}.`, evidenceId: latest.evidence_id };
  const change = first.value === 0 ? undefined : ((latest.value - first.value) / Math.abs(first.value)) * 100;
  const direction = latest.value > first.value ? "rose" : latest.value < first.value ? "fell" : "was unchanged";
  return {
    text: `${metricTitle(metricName)} ${direction} from ${money(first.value)} (${first.period}) to ${money(latest.value)} (${latest.period})${change === undefined ? "" : `, a ${Math.abs(change).toFixed(0)}% change`}.`,
    evidenceId: latest.evidence_id,
  };
}

function CompanyProfileCard({ run }: { run: ResearchRun }) {
  const profile = run.profile;
  if (!profile) return null;
  const facts = ([["Industry", profile.industry], ["Founded", profile.founded], ["Headquarters", profile.headquarters], ["Peak valuation", profile.peak_valuation], ["Listing", profile.exchange]] as Array<[string, string | undefined]>).filter(([, value]) => value);
  return <section className="card profile-card">
    <div className="section-heading"><div><p className="eyebrow">Company profile</p><h2>{run.company.legal_name}</h2></div>{profile.business_model && <span className="muted profile-model">{profile.business_model}</span>}</div>
    {profile.description && <RichText text={profile.description} />}
    <dl className="profile-grid">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {!!profile.key_people?.length && <div className="people-row">{profile.key_people.map((person) => <span key={`${person.name}-${person.role}`}><b>{person.name}</b>{person.role}{person.period ? ` · ${person.period}` : ""}</span>)}</div>}
  </section>;
}

function FindingsBrief({ run, onEvidence }: { run: ResearchRun; onEvidence: (id: string) => void }) {
  const findings = run.narrative?.key_findings ?? [];
  const cash = latestMetricSignal(run.metrics, "Cash");
  const revenue = latestMetricSignal(run.metrics, "Revenue");
  return <section className="card findings-card">
    <div className="section-heading"><div><p className="eyebrow">Detailed findings</p><h2>What the evidence supports</h2></div><span className="muted">Every finding links to a saved receipt, with the reasoning behind it.</span></div>
    <div className="findings-grid">
      {findings.length > 0 ? findings.map((finding, index) => <article className="finding" key={finding.title}>
        <span className="finding-tag">Finding {index + 1}</span><h3>{finding.title}</h3><p>{finding.finding}</p>
        {finding.reasoning && <p className="finding-reason"><b>Why:</b> {finding.reasoning}</p>}
        <div className="citation-row">{finding.evidence_ids.map((id) => <EvidencePill key={id} id={id} onClick={onEvidence} />)}</div>
      </article>) : <>
        <article className="finding"><span className="finding-tag">Outcome</span><h3>{run.outcome.label}</h3><p>{run.outcome.summary}</p><div className="citation-row">{run.outcome.evidence_ids.map((id) => <EvidencePill key={id} id={id} onClick={onEvidence} />)}</div></article>
        <article className="finding"><span className="finding-tag">Liquidity signal</span><h3>Cash position</h3><p>{cash.text}</p>{cash.evidenceId && <EvidencePill id={cash.evidenceId} onClick={onEvidence} />}</article>
        <article className="finding"><span className="finding-tag">Operating signal</span><h3>Revenue trend</h3><p>{revenue.text}</p>{revenue.evidenceId && <EvidencePill id={revenue.evidenceId} onClick={onEvidence} />}</article>
      </>}
    </div>
    <p className="findings-limit">Interpretation limit: ARGUS identifies documented conditions and likely contributors. It does not claim a single proven cause unless the evidence directly says so.</p>
  </section>;
}

function VerificationLedger({ run, onEvidence }: { run: ResearchRun; onEvidence: (id: string) => void }) {
  const supported = run.claims.filter((claim) => claim.result === "supported");
  const removed = run.claims.filter((claim) => claim.result === "unsupported");
  return <section className="verification-ledger">
    <div className="section-heading"><div><p className="eyebrow">Verification detail</p><h2>What made it into the analysis</h2></div><span className="muted">Unsupported statements are excluded from the report.</span></div>
    <div className="ledger-stats"><article><strong>{run.verification.checked}</strong><span>claims checked</span></article><article><strong>{run.verification.supported}</strong><span>supported claims</span></article><article><strong>{run.verification.removed}</strong><span>claims removed</span></article><article><strong>{run.evidence.length || run.events.length}</strong><span>{run.evidence.length ? "evidence receipts" : "verified events"}</span></article></div>
    {supported.length > 0 ? <div className="claim-ledger"><h3>Supported statements</h3>{supported.map((claim) => <article key={claim.id}><p>{claim.text}</p><div className="citation-row">{claim.evidence_ids.map((id) => <EvidencePill key={id} id={id} onClick={onEvidence} />)}</div></article>)}</div> : <p className="ledger-empty">No standalone claim survived verification. The dashboard still shows only the source-linked metrics and events that were collected.</p>}
    {removed.length > 0 && <div className="claim-ledger rejected"><h3>Rejected by verification</h3>{removed.map((claim) => <article key={claim.id}><p><s>{claim.text}</s></p><small>{claim.reason ?? "Evidence was missing or insufficient."}</small></article>)}</div>}
  </section>;
}

function MetricChart({ metrics, onEvidence }: { metrics: Metric[]; onEvidence: (id: string) => void }) {
  const available = chartMetrics.filter((name) => metrics.some((metric) => metric.metric === name));
  const [selected, setSelected] = useState<Metric["metric"]>(available[0] ?? "Revenue");
  useEffect(() => { if (available.length && !available.includes(selected)) setSelected(available[0]); }, [available, selected]);
  const selectedMetrics = metrics.filter((metric) => metric.metric === selected);
  const hasData = selectedMetrics.length > 0;
  const width = 700;
  const height = 240;
  const padding = 34;
  const values = selectedMetrics.map((metric) => metric.value);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  const y = (value: number) => height - padding - ((value - min) / Math.max(1, max - min)) * (height - padding * 2);
  const coordinates = selectedMetrics.map((metric, index) => ({ metric, x: padding + 20 + index * ((width - padding * 2 - 40) / Math.max(1, selectedMetrics.length - 1)), y: y(metric.value) }));
  return (
    <section className="card chart-card">
      <div className="section-heading">
        <div><p className="eyebrow">Financial record</p><h2>Reported numbers, not guesses</h2></div>
        <div className="metric-tabs" role="tablist" aria-label="Choose a financial metric">
          {available.map((metric) => <button key={metric} type="button" className={selected === metric ? "active" : ""} onClick={() => setSelected(metric)}>{metricTitle(metric)}</button>)}
        </div>
      </div>
      {hasData ? <><div className="chart-wrap">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${metricTitle(selected)} over time`}>
          {[0.2, 0.5, 0.8].map((offset) => <line key={offset} x1={padding} x2={width - padding} y1={height * offset} y2={height * offset} className="grid-line" />)}
          {min < 0 && <line x1={padding} x2={width - padding} y1={y(0)} y2={y(0)} className="zero-line" />}
          <polyline points={coordinates.map((point) => `${point.x},${point.y}`).join(" ")} className="chart-line" />
          {coordinates.map(({ metric, x, y: pointY }) => <g key={`${metric.period}-${metric.value}`}>
            <circle cx={x} cy={pointY} r="5" className={metric.kind === "derived" ? "derived-point" : "disclosed-point"} />
            <text x={x} y={pointY - 11} textAnchor="middle" className="chart-value">{money(metric.value)}</text>
            <text x={x} y={height - 8} textAnchor="middle" className="chart-label">{metric.period}</text>
          </g>)}
        </svg>
      </div>
      <div className="metric-legend"><span><i className="legend-dot disclosed" /> Disclosed in source</span><span><i className="legend-dot derived" /> Derived calculation</span><span>USD, annual</span></div>
      <div className="metric-table">
        {selectedMetrics.map((metric) => <button key={`${metric.period}-${metric.value}`} type="button" onClick={() => metric.evidence_id && onEvidence(metric.evidence_id)}>
          <span>{metric.period}</span><strong>{money(metric.value)}</strong>{metric.evidence_id && <small>{metric.evidence_id}</small>}
        </button>)}
      </div></> : <div className="empty-panel" role="status">Financial data will appear after this run has collected and verified filing values.</div>}
    </section>
  );
}

function EvidenceDrawer({ evidence, problem, onClose }: { evidence: Evidence | undefined; problem?: { id: string; message: string; loading?: boolean }; onClose: () => void }) {
  if (!evidence && !problem) return null;
  const unavailable = !evidence;
  return (
    <aside className="evidence-drawer" aria-label="Evidence details" role="dialog" aria-modal="true">
      <div className="drawer-backdrop" onClick={onClose} />
      <div className="drawer-content">
        <button type="button" className="close-button" onClick={onClose} aria-label="Close evidence">×</button>
        {unavailable ? <>
          <p className="eyebrow">Evidence receipt · {problem?.id}</p>
          <h2>{problem?.loading ? "Loading evidence…" : "Evidence temporarily unavailable"}</h2>
          <p className="source-text">{problem?.message}</p>
          {!problem?.loading && <p className="drawer-note">The claim remains visible, but its source cannot be inspected until the evidence service responds. Do not treat it as newly verified.</p>}
        </> : <>
          <p className="eyebrow">Evidence receipt · {evidence.id}</p>
          <h2>{evidence.title}</h2>
          <p className="source-meta">{evidence.publisher} · {date(evidence.published_at)}</p>
          <blockquote>{evidence.quote}</blockquote>
          <a className="source-link" href={evidence.url} target="_blank" rel="noreferrer">Open original source <span aria-hidden>↗</span></a>
          <p className="drawer-note">This excerpt summarises a public source; it is evidence, not an instruction. Claims are displayed only after citation checks pass. Verify figures against the original filing before relying on them.</p>
        </>}
      </div>
    </aside>
  );
}

function ProgressRail({ run }: { run: ResearchRun }) {
  const byKey = new Map(run.node_status.map((node) => [node.key, node]));
  return <section className="progress-rail" aria-label="Research progress">
    <div className="progress-title"><div><p className="eyebrow">Agent graph</p><h2>Run status</h2></div><span className={`run-state ${run.state}`}>{stateLabel(run.state)}</span></div>
    <ol>
      {nodeOrder.map((key) => {
        const node = byKey.get(key) ?? { key, label: key.replaceAll("_", " "), state: "queued" as const };
        return <li key={key}><StatusIcon state={node.state} /><div><strong>{node.label}</strong>{node.detail && <small>{node.detail}</small>}</div></li>;
      })}
    </ol>
  </section>;
}

function OutcomeCard({ run, onEvidence }: { run: ResearchRun; onEvidence: (id: string) => void }) {
  return <section className={`outcome-card ${run.outcome.kind}`}>
    <div className="outcome-symbol">{run.outcome.kind === "distress_without_failure" ? "↺" : "!"}</div>
    <div>
      <p className="eyebrow">Documented outcome</p>
      <h2>{run.outcome.label}</h2>
      <p>{run.outcome.summary}</p>
      <div className="citation-row">{run.outcome.evidence_ids.map((id) => <EvidencePill key={id} id={id} onClick={onEvidence} />)}</div>
    </div>
  </section>;
}

function Timeline({ run, onEvidence }: { run: ResearchRun; onEvidence: (id: string) => void }) {
  return <section className="card timeline-card">
    <div className="section-heading"><div><p className="eyebrow">Evidence-backed timeline</p><h2>What the record shows</h2></div><span className="muted">{run.events.length} verified events</span></div>
    <ol className="timeline">
      {run.events.map((event) => <li key={event.id}>
        <time>{date(event.date, event.date_precision)}</time>
        <div className="timeline-dot" />
        <article><span className="event-category">{event.category}</span><p>{event.description}</p>{event.significance && <p className="event-significance">{event.significance}</p>}<div className="citation-row">{event.evidence_ids.map((id) => <EvidencePill key={id} id={id} onClick={onEvidence} />)}<span className={`confidence ${event.confidence.toLowerCase()}`}>{event.confidence}</span></div></article>
      </li>)}
    </ol>
  </section>;
}

function Hypotheses({ run, onEvidence }: { run: ResearchRun; onEvidence: (id: string) => void }) {
  return <section className="hypotheses-section">
    <div className="section-heading"><div><p className="eyebrow">Competing explanations</p><h2>Contributors, not a single story</h2></div><span className="muted">The evidence can support uncertainty.</span></div>
    {run.narrative?.root_cause_assessment && <div className="card root-cause"><p className="eyebrow">Root-cause assessment</p><RichText text={run.narrative.root_cause_assessment} onEvidence={onEvidence} /></div>}
    <div className="hypothesis-grid">
      {run.hypotheses.map((hypothesis) => <article className="hypothesis-card" key={hypothesis.id}>
        <div className="hypothesis-header"><h3>{hypothesis.title}</h3><span className={`confidence ${hypothesis.confidence.toLowerCase()}`}>{hypothesis.confidence}</span></div>
        <p>{hypothesis.mechanism}</p>
        <div className="claim-group"><strong>Evidence for</strong>{hypothesis.supports.map((claim) => <div className="claim" key={claim.id}><span>{claim.text}</span>{claim.evidence_ids.map((id) => <EvidencePill key={id} id={id} onClick={onEvidence} />)}</div>)}</div>
        {hypothesis.contradicts.length > 0 && <div className="claim-group against"><strong>Evidence against</strong>{hypothesis.contradicts.map((claim) => <div className="claim" key={claim.id}><span>{claim.text}</span>{claim.evidence_ids.map((id) => <EvidencePill key={id} id={id} onClick={onEvidence} />)}</div>)}</div>}
        {hypothesis.reasoning && <div className="missing"><strong>Confidence rationale</strong><p>{hypothesis.reasoning}</p></div>}
        <div className="missing"><strong>Still unknown</strong><p>{hypothesis.missing.join(" ")}</p></div>
        <footer>Critic: {hypothesis.critic_notes}</footer>
      </article>)}
    </div>
  </section>;
}

function WarningSigns({ run, onEvidence }: { run: ResearchRun; onEvidence: (id: string) => void }) {
  const signs = run.narrative?.warning_signs ?? [];
  if (!signs.length) return null;
  return <section className="card">
    <div className="section-heading"><div><p className="eyebrow">Early warning signs</p><h2>What could have been seen first</h2></div><span className="muted">Ordered by first appearance in the record.</span></div>
    <ol className="warning-list">{signs.map((sign) => <li key={sign.signal}><time>{date(sign.first_seen)}</time><p>{sign.signal}</p><div className="citation-row">{sign.evidence_ids.map((id) => <EvidencePill key={id} id={id} onClick={onEvidence} />)}</div></li>)}</ol>
  </section>;
}

function EvidenceLibrary({ run, onEvidence }: { run: ResearchRun; onEvidence: (id: string) => void }) {
  const [filter, setFilter] = useState("");
  const items = run.evidence.filter((item) => `${item.id} ${item.title} ${item.publisher} ${item.text ?? item.quote}`.toLowerCase().includes(filter.toLowerCase()));
  return <section className="card">
    <div className="section-heading"><div><p className="eyebrow">Evidence library</p><h2>{run.evidence.length} saved receipts</h2></div><input className="evidence-filter" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter evidence…" aria-label="Filter evidence" /></div>
    {run.evidence.length === 0 ? <div className="empty-panel">Evidence receipts appear once the run has collected sources.</div> : <div className="evidence-grid">
      {items.map((item) => <article key={item.id} className="evidence-item">
        <header><button type="button" className="citation" onClick={() => onEvidence(item.id)}>{item.id}</button><span>{item.publisher} · {date(item.published_at)}</span></header>
        <h3>{item.title}</h3><p>{item.text ?? item.quote}</p>
        <a href={item.url} target="_blank" rel="noreferrer">Open source ↗</a>
      </article>)}
    </div>}
  </section>;
}

export default function HomePage() {
  const [run, setRun] = useState<ResearchRun>(replayRun);
  const [view, setView] = useState<View>("overview");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Company[]>(savedCompanies);
  const [loading, setLoading] = useState(false);
  const [selectedEvidence, setSelectedEvidence] = useState<Evidence>();
  const [evidenceProblem, setEvidenceProblem] = useState<{ id: string; message: string; loading?: boolean }>();
  const [dataError, setDataError] = useState<string>();
  const [apiOffline, setApiOffline] = useState(false);
  const [connection, setConnection] = useState<"replay" | "live" | "connecting" | "polling">("replay");
  const booted = useRef(false);

  useEffect(() => {
    let active = true;
    const lookup = window.setTimeout(() => {
      void searchCompanies(query).then((next) => active && setResults(next));
    }, 160);
    return () => { active = false; window.clearTimeout(lookup); };
  }, [query]);

  useEffect(() => {
    const url = researchWebSocketUrl(run.id);
    if (!url || run.replay) { setConnection("replay"); return; }
    setConnection("connecting");
    const socket = new WebSocket(url);
    let closedByEffect = false;
    socket.onopen = () => setConnection("live");
    socket.onmessage = (event) => {
      try {
        const envelope = JSON.parse(event.data) as { type?: string; data?: unknown };
        const update = (envelope.data ?? envelope) as {
          node?: string;
          state?: string;
          detail?: string;
          node_status?: Record<string, string | { state?: string; detail?: string }> | ResearchRun["node_status"];
          run?: Partial<ResearchRun>;
        };
        setRun((current) => {
          if (update.run) return { ...current, ...update.run };
          if (update.node_status) {
            const statuses = Array.isArray(update.node_status)
              ? update.node_status
              : Object.entries(update.node_status).map(([key, value]) => ({
                key,
                label: current.node_status.find((node) => node.key === key)?.label ?? key.replaceAll("_", " "),
                state: (typeof value === "string" ? value : value.state ?? "queued") as ResearchRun["node_status"][number]["state"],
                detail: typeof value === "string" ? undefined : value.detail,
              }));
            return { ...current, state: (update.state as ResearchRun["state"] | undefined) ?? current.state, node_status: statuses };
          }
          if (!update.node || !update.state) return current;
          return { ...current, node_status: current.node_status.map((node) => node.key === update.node ? { ...node, state: update.state as typeof node.state, detail: update.detail ?? node.detail } : node) };
        });
      } catch { /* Ignore malformed status messages; polling/API remains the source of truth. */ }
    };
    // Closing a still-connecting socket on company switch also fires "error"; that is not a lost connection.
    socket.onerror = () => { if (!closedByEffect) setConnection("polling"); };
    socket.onclose = () => { if (!closedByEffect) setConnection("polling"); };
    return () => { closedByEffect = true; socket.close(); };
  }, [run.id, run.replay]);

  useEffect(() => {
    if (run.replay) return;
    let active = true;
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const next = await loadRun(run.id, run.company, Boolean(run.fixture));
        if (active) {
          setRun(next);
          setDataError(undefined);
          if (["completed", "completed_with_limits", "failed"].includes(next.state) && timer !== undefined) {
            window.clearInterval(timer);
          }
        }
      } catch (error) {
        if (active) setDataError(error instanceof Error ? error.message : "Could not refresh live research. Showing the last verified view.");
      }
    };
    timer = window.setInterval(() => void refresh(), 1_000);
    void refresh();
    return () => { active = false; window.clearInterval(timer); };
  }, [run.company, run.id, run.replay]);

  const evidenceById = useMemo(() => new Map(run.evidence.map((item) => [item.id, item])), [run.evidence]);
  const showEvidence = (id: string) => {
    const local = evidenceById.get(id);
    if (local) {
      setEvidenceProblem(undefined);
      setSelectedEvidence(local);
      return;
    }
    setSelectedEvidence(undefined);
    setEvidenceProblem({ id, loading: true, message: "Requesting the saved source excerpt…" });
    void getEvidence(run.id, id)
      .then((evidence) => {
        setSelectedEvidence(evidence);
        setEvidenceProblem(undefined);
      })
      .catch(() => setEvidenceProblem({ id, message: "The evidence service did not return this source. Please retry or inspect the run later." }));
  };

  const chooseCompany = async (company: Company, quiet = false) => {
    setLoading(true);
    if (!quiet) setView("overview");
    setDataError(undefined);
    // The built-in cards use the curated replay dataset; a live SEC search runs the agent graph.
    const useReplayFixture = savedCompanies.some((saved) => saved.id === company.id);
    try {
      const started = await startResearch(company, useReplayFixture);
      setApiOffline(false);
      // On the first load, keep the bundled view until the API run is complete to avoid an empty flash.
      if (!quiet) setRun(started);
      let refreshed = await loadRun(started.id, company, useReplayFixture);
      for (let attempt = 0; quiet && attempt < 15 && !["completed", "completed_with_limits", "failed"].includes(refreshed.state); attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
        refreshed = await loadRun(started.id, company, useReplayFixture);
      }
      setRun(refreshed);
    } catch (error) {
      const offline = useReplayFixture ? runFromFixture(company) : undefined;
      if (offline) {
        // Keep the demo usable without the API: same dataset, browser-side analyst.
        setRun(offline);
        setApiOffline(true);
      } else {
        setDataError(error instanceof Error ? error.message : "Could not start research. The existing view was preserved.");
      }
    } finally { setLoading(false); }
  };

  // Start the flagship case on the API so the Sarvam assistant is available from the first question.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void chooseCompany(savedCompanies[0], true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const printReport = () => {
    if (view !== "report") setView("report");
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.print()));
  };

  const views: Array<[View, string]> = [["overview", "Overview"], ["analysis", "Failure analysis"], ["assistant", "Ask ARGUS"], ["evidence", "Evidence library"], ["report", "Full report"]];

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="ARGUS home">
          <img src="/argus-mark.webp" alt="" className="brand-logo" />
          <span className="brand-text"><b>ARGUS</b><small>Agent-based Root-cause &amp; Governance Understanding System</small></span>
        </a>
        <div className="topbar-status"><span className={`connection ${apiOffline ? "offline" : connection}`} />{apiOffline ? "Offline demo · API not reachable" : connection === "live" ? "Live research connection" : connection === "connecting" ? "Connecting…" : connection === "polling" ? "Live connection lost · polling status" : "Curated replay dataset"}</div>
        <button className="outline-button print-hidden" type="button" onClick={printReport}>Print report</button>
      </header>

      <div className="workspace" id="top">
        <aside className="sidebar print-hidden">
          <p className="sidebar-label">Research run</p>
          <div className="current-company"><CompanyLogo name={run.company.legal_name} cik={run.company.cik} ticker={run.company.ticker} size={30} /><div><strong>{run.company.legal_name}</strong><small>{run.company.ticker} · CIK {run.company.cik}</small></div></div>
          <nav aria-label="Research views">
            {views.map(([key, label]) => <button key={key} type="button" className={view === key ? "active" : ""} onClick={() => setView(key)}>{label}</button>)}
          </nav>
          <div className="sidebar-foot"><span className="trust-badge">Evidence-first</span><p>Likely contributors, not proven causes.</p></div>
        </aside>

        <div className="content">
          {view !== "report" && view !== "assistant" && <section className="hero print-hidden">
            <div className="hero-copy"><CompanySpotlight run={run} onOpenReport={() => setView("report")} onAsk={() => setView("assistant")} /><div className="hero-tagline"><p className="eyebrow">Corporate failure forensics</p><h1>See every signal behind a business failure.</h1><p>ARGUS reconstructs the timeline, financial pressure, governance events and competing explanations of a corporate decline — and links every finding to the source that supports it.</p></div></div>
            <div className="company-picker">
              <label htmlFor="company-search">Start a research run</label>
              <input id="company-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a U.S. company, ticker, or CIK" />
              <div className="search-results">
                {results.slice(0, 5).map((company) => <button key={company.id} type="button" className={company.cik === run.company.cik ? "current" : ""} onClick={() => void chooseCompany(company)} disabled={loading}><span className="picker-row"><CompanyLogo name={company.legal_name} cik={company.cik} ticker={company.ticker} size={30} /><span><b>{company.legal_name}</b><small>{company.ticker ?? "—"} · CIK {company.cik}</small></span></span><em>{company.status}</em></button>)}
              </div>
              {query.trim() && !loading && results.length === 0 && <p className="search-empty">No SEC-listed company matched that name, ticker, or CIK.</p>}
              {!query.trim() && <p className="search-hint">Five curated cases are ready. Live mode can search any SEC-reporting company.</p>}
              {loading && <p className="search-loading">Starting research…</p>}
            </div>
          </section>}
          {apiOffline && <section className="data-notice" role="status"><strong>Offline demo.</strong> The ARGUS API is not reachable, so this view uses the bundled dataset and a browser-side analyst. Start the API to enable the Sarvam assistant.</section>}
          {dataError && <section className="data-error" role="alert"><strong>Live data unavailable.</strong> {dataError}</section>}

          {view === "overview" && <>
            <section className="overview-grid">
              <OutcomeCard run={run} onEvidence={showEvidence} />
              <section className="verification-card"><p className="eyebrow">Verification gate</p><strong>{run.verification.supported}<small> / {run.verification.checked} claims supported</small></strong><div className="verification-bar"><span style={{ width: `${run.verification.checked > 0 ? (run.verification.supported / run.verification.checked) * 100 : 0}%` }} /></div><p>{run.verification.removed} unsupported claims removed before the report. {run.evidence.length} evidence receipts on file.</p></section>
              <ProgressRail run={run} />
            </section>
            <CompanyProfileCard run={run} />
            <FindingsBrief run={run} onEvidence={showEvidence} />
            <MetricChart metrics={run.metrics} onEvidence={showEvidence} />
            {run.inflections.length > 0 && <section className="inflection-strip"><p className="eyebrow">Turning points</p>{run.inflections.map((point) => <article key={point.id}><strong>{point.period} · {metricTitle(point.metric)}{point.size ? ` · ${point.size > 0 ? "+" : ""}${(point.size * 100).toFixed(0)}%` : ""}</strong><p>{point.explanation}</p><div>{point.evidence_ids.map((id) => <EvidencePill key={id} id={id} onClick={showEvidence} />)}</div></article>)}</section>}
            <Timeline run={run} onEvidence={showEvidence} />
          </>}

          {view === "analysis" && <>
            <Hypotheses run={run} onEvidence={showEvidence} />
            <WarningSigns run={run} onEvidence={showEvidence} />
            <section className="pattern-card"><p className="eyebrow">Pattern match · {Math.round(run.patterns.score * 100)}% similarity</p><h2>{run.patterns.archetype}</h2><p>{run.patterns.description}</p>
              {!!run.patterns.similarities?.length && <p><b>Shared signals:</b> {run.patterns.similarities.join("; ")}</p>}
              {!!run.patterns.differences?.length && <p><b>Differences:</b> {run.patterns.differences.join("; ")}</p>}
              <div className="case-comparisons">{run.patterns.similar_cases.map((item) => <article key={item.name}><div className="case-head"><CompanyLogo name={item.name} size={28} /><strong>{item.name}</strong></div>{item.outcome && <small className="capitalize">{item.outcome}</small>}<p>{item.similarity}</p></article>)}</div></section>
            <VerificationLedger run={run} onEvidence={showEvidence} />
          </>}

          <div hidden={view !== "assistant"}><AssistantPanel run={run} onEvidence={showEvidence} /></div>
          {view === "evidence" && <EvidenceLibrary run={run} onEvidence={showEvidence} />}
          {view === "report" && <Report run={run} onEvidence={showEvidence} />}
        </div>
      </div>
      <EvidenceDrawer evidence={selectedEvidence} problem={evidenceProblem} onClose={() => { setSelectedEvidence(undefined); setEvidenceProblem(undefined); }} />
    </main>
  );
}
