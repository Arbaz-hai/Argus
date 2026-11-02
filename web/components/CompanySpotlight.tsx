import type { Metric, ResearchRun } from "../lib/types";
import CompanyLogo from "./CompanyLogo";

interface Props {
  run: ResearchRun;
  onOpenReport: () => void;
  onAsk: () => void;
}

function compactMoney(millions: number): string {
  const absolute = Math.abs(millions);
  return absolute >= 1000 ? `$${(millions / 1000).toFixed(1)}B` : `$${millions.toFixed(0)}M`;
}

/** Turn "About $47 billion private valuation…" into "$47B". */
function shortValuation(text: string | undefined): string | undefined {
  const match = text?.match(/\$\s?([\d.,]+)\s*(billion|million)/i);
  if (!match) return undefined;
  const plus = /above|more|over/i.test(text ?? "") ? "+" : "";
  return `$${match[1]}${match[2].toLowerCase().startsWith("b") ? "B" : "M"}${plus}`;
}

function year(value: string | undefined): string | undefined {
  return value?.match(/\d{4}/)?.[0];
}

function Sparkline({ series }: { series: Metric[] }) {
  if (series.length < 2) return null;
  const width = 220;
  const height = 54;
  const values = series.map((item) => item.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const points = series.map((item, index) => {
    const x = 4 + index * ((width - 8) / (series.length - 1));
    const y = height - 6 - ((item.value - min) / Math.max(1, max - min)) * (height - 14);
    return [x, y];
  });
  const line = points.map(([x, y]) => `${x},${y}`).join(" ");
  const area = `4,${height} ${line} ${width - 4},${height}`;
  const [lastX, lastY] = points.at(-1)!;
  return <svg viewBox={`0 0 ${width} ${height}`} className="spotlight-spark" aria-hidden>
    <defs><linearGradient id="spark-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#19c3ff" stopOpacity=".35" /><stop offset="100%" stopColor="#19c3ff" stopOpacity="0" /></linearGradient></defs>
    <polygon points={area} fill="url(#spark-fill)" />
    <polyline points={line} fill="none" stroke="#19c3ff" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
    <circle cx={lastX} cy={lastY} r="3.6" fill="#fff" stroke="#19c3ff" strokeWidth="2" />
  </svg>;
}

export default function CompanySpotlight({ run, onOpenReport, onAsk }: Props) {
  const profile = run.profile;
  const failed = run.outcome.kind !== "distress_without_failure" && run.outcome.kind !== "unknown";
  const trendMetric: Metric["metric"] = run.metrics.some((metric) => metric.metric === "Total deposits") ? "Total deposits" : "Revenue";
  const series = run.metrics.filter((metric) => metric.metric === trendMetric);
  const peak = series.reduce<Metric | undefined>((best, metric) => (!best || metric.value > best.value ? metric : best), undefined);
  const first = series.at(0);
  const last = series.at(-1);
  const change = first && last && first.value ? ((last.value - first.value) / Math.abs(first.value)) * 100 : undefined;

  const find = (pattern: RegExp) => run.events.find((event) => pattern.test(event.category));
  const milestones = [
    { label: "Founded", when: year(profile?.founded) ?? year(find(/founding/)?.date) },
    // A completed listing beats an IPO filing (WeWork filed in 2019 but listed in 2021).
    { label: "Listed", when: year((find(/public listing/) ?? find(/^ipo$/))?.date) },
    { label: "First warning", when: year(find(/going concern|financial warning|deposit run|liquidity/)?.date) },
    { label: failed ? "Outcome" : "Recovery", when: year(run.outcome.assessed_at) ?? year(find(/bankruptcy|recovery/)?.date), end: true },
  ].filter((item) => item.when);

  const stats = [
    { label: "Peak valuation", value: shortValuation(profile?.peak_valuation) },
    { label: `Peak ${trendMetric === "Revenue" ? "revenue" : "deposits"}`, value: peak ? `${compactMoney(peak.value)}` : undefined, hint: peak?.period },
    { label: "Evidence receipts", value: run.evidence.length ? String(run.evidence.length) : undefined },
    { label: "Claims verified", value: run.verification.checked ? `${run.verification.supported}/${run.verification.checked}` : undefined },
  ].filter((item) => item.value);

  return <article className="spotlight" key={run.company.cik} aria-label={`${run.company.legal_name} at a glance`}>
    <header className="spotlight-head">
      <CompanyLogo name={run.company.legal_name} cik={run.company.cik} ticker={run.company.ticker} size={58} className="spotlight-logo-tile" />
      <div className="spotlight-title">
        <p>Now investigating</p>
        <h2>{run.company.legal_name}</h2>
        <small>{[run.company.ticker, profile?.industry].filter(Boolean).join(" · ")}</small>
      </div>
      <span className={`spotlight-outcome ${failed ? "failed" : "survived"}`}>{run.outcome.label}{year(run.outcome.assessed_at) ? ` · ${year(run.outcome.assessed_at)}` : ""}</span>
    </header>

    <div className="spotlight-body">
      <div className="spotlight-stats">
        {stats.map((stat) => <div key={stat.label}><strong>{stat.value}</strong><span>{stat.label}{stat.hint ? ` · ${stat.hint}` : ""}</span></div>)}
      </div>
      {series.length > 1 && <div className="spotlight-trend">
        <span>{trendMetric} {first?.period}–{last?.period}{change !== undefined ? <b className={change < 0 ? "down" : "up"}> {change > 0 ? "▲" : "▼"} {Math.abs(change).toFixed(0)}%</b> : null}</span>
        <Sparkline series={series} />
      </div>}
    </div>

    {milestones.length > 1 && <ol className="spotlight-timeline" aria-label="Company lifecycle">
      {milestones.map((item) => <li key={item.label} className={item.end ? (failed ? "end failed" : "end survived") : ""}><i /><b>{item.when}</b><span>{item.label}</span></li>)}
    </ol>}

    <footer className="spotlight-actions">
      <button type="button" onClick={onOpenReport}>Open full report →</button>
      <button type="button" className="ghost" onClick={onAsk}>Ask ARGUS about {run.company.ticker ?? "it"}</button>
    </footer>
  </article>;
}
