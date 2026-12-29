import { stageState } from "../lib/stage";
import { useState } from "react";
import {
  CheckCircle2,
  Circle,
  CircleAlert,
  LoaderCircle,
  Copy,
  Download,
  Printer,
  Share2,
  ArrowRight,
} from "lucide-react";
import type { ResearchRun } from "../lib/types";
import { formatMoney } from "./Report";

type Props = { run: ResearchRun };
const stages = [
  ["Data collection", "resolve_company", "collect"],
  [
    "Timeline reconstruction",
    "extract_events",
    "compute_financials",
    "assess_outcome",
  ],
  ["Inflection detection", "detect_inflections"],
  ["Root cause analysis", "propose_hypotheses", "critic", "verify_claims"],
  ["Pattern matching", "match_patterns"],
  ["Intelligence report", "write_report"],
];
export function Pipeline({ run }: Props) {
  const byKey = new Map(run.node_status.map((n) => [n.key, n]));
  if (run.id.startsWith("demo-"))
    return (
      <p className="notice">
        Bundled case study · No execution trace is available for this saved
        example.
      </p>
    );
  return (
    <section className="pipeline" aria-label="Agent activity">
      {stages.map(([title, ...keys]) => {
        const nodes = keys.map((k) => byKey.get(k));
        const state = stageState(nodes, run.state);
        const Icon =
          state === "Failed"
            ? CircleAlert
            : state === "Processing"
              ? LoaderCircle
              : state === "Completed"
                ? CheckCircle2
                : Circle;
        return (
          <details key={title} className={state}>
            <summary>
              <span>
                <Icon />
                {state}
              </span>
              {title}
            </summary>
            {keys.map((key, i) => (
              <div key={key}>
                {nodes[i]?.label ?? key.replaceAll("_", " ")}
                <small>
                  {nodes[i]?.state ?? "No update"} {nodes[i]?.detail}
                </small>
              </div>
            ))}
          </details>
        );
      })}
    </section>
  );
}

export function Comparison({ run }: Props) {
  const reports = run.metrics.filter((m) =>
    ["Revenue", "Net loss"].includes(m.metric),
  );
  const years = [...new Set(reports.map((m) => m.period))].sort().slice(-8);
  const max = Math.max(1, ...reports.map((m) => Math.abs(m.value)));
  const [focus, setFocus] = useState("");
  const active = years.includes(focus) ? focus : years.at(-1);
  if (!active)
    return (
      <section className="comparison">
        <h3>Financial performance</h3>
        <p>No revenue or income data for this case.</p>
      </section>
    );
  return (
    <section className="comparison">
      <h3>Financial performance</h3>
      <div className="legend">
        {["Revenue", "Net loss"].map((metric, i) => {
          const m = reports.find(
            (v) => v.period === active && v.metric === metric,
          );
          return (
            <span key={metric}>
              <i />
              {i ? "Net income (loss)" : "Revenue"}{" "}
              <b>{m ? formatMoney(m.value) : "—"}</b>
            </span>
          );
        })}
      </div>
      <div className="bars">
        {years.map((year) => (
          <button
            key={year}
            aria-pressed={active === year}
            onClick={() => setFocus(year)}
            onFocus={() => setFocus(year)}
            onMouseEnter={() => setFocus(year)}
          >
            {reports
              .filter((m) => m.period === year)
              .map((m, i) => (
                <i
                  key={i}
                  className={m.metric === "Revenue" ? "revenue" : "income"}
                  style={{
                    height: Math.max(1, (Math.abs(m.value) / max) * 46) + "%",
                    [m.value < 0 ? "top" : "bottom"]: "50%",
                  }}
                  title={m.metric + " " + formatMoney(m.value)}
                />
              ))}
            <small>{year.replace("FY", "")}</small>
          </button>
        ))}
      </div>
      <div className="axis">
        {active} · USD · Signed values relative to zero
      </div>
    </section>
  );
}

export function Signals({
  run,
  onEvidence,
}: Props & { onEvidence: (id: string) => void }) {
  const counts = new Map<string, number>();
  const sources = new Map(
    run.evidence.map((e) => [
      e.url || e.source_id || e.id,
      e.publisher || "Unattributed",
    ]),
  );
  sources.forEach((name) => counts.set(name, (counts.get(name) ?? 0) + 1));
  const metrics = [...new Set(run.metrics.map((m) => m.metric))];
  const periods = [...new Set(run.metrics.map((m) => m.period))]
    .sort()
    .slice(-6);
  return (
    <>
      <div className="split">
        <section className="card">
          <h3>Source distribution</h3>
          {[...counts]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([name, n]) => (
              <div className="distribution" key={name}>
                <span>{name}</span>
                <b>{n}</b>
                <progress max={sources.size} value={n} />
              </div>
            ))}
          <small>{sources.size} distinct sources · Top publishers</small>
        </section>
        <section className="card">
          <h3>Financial risk signals</h3>
          <div className="table-scroll">
            <table className="heat">
              <thead>
                <tr>
                  <th>Period</th>
                  {periods.map((p) => (
                    <th key={p}>{p}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {metrics.map((metric) => (
                  <tr key={metric}>
                    <th>{metric === "Net loss" ? "Net income" : metric}</th>
                    {periods.map((period, i) => {
                      const series = run.metrics.filter(
                        (m) => m.metric === metric,
                      );
                      const now = series.find((m) => m.period === period),
                        prev = series.find((m) => m.period === periods[i - 1]);
                      const change =
                        now && prev && prev.value !== 0
                          ? ((now.value - prev.value) / Math.abs(prev.value)) *
                            100
                          : null;
                      const adverse =
                        change &&
                        change * (metric === "Total debt" ? -1 : 1) < 0;
                      return (
                        <td
                          key={period}
                          style={{
                            background: change
                              ? "rgb(" +
                                (adverse ? "239 68 68" : "16 185 129") +
                                " / " +
                                Math.min(0.45, 0.09 + Math.abs(change) / 170) +
                                ")"
                              : undefined,
                          }}
                          title={now ? formatMoney(now.value) : "Unavailable"}
                        >
                          {change === null ? "—" : Math.round(change) + "%"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>
            Change from prior period. Red indicates declines or rising debt.
            Intensity shows magnitude.
          </small>
        </section>
      </div>
      {!!run.hypotheses.length && (
        <section className="card">
          <h3>Evidence relationships</h3>
          <p>Explore the records behind each proposed explanation.</p>
          {run.hypotheses.map((h) => (
            <div key={h.id} className="graphRow">
              <div>
                {[...new Set(h.supports.flatMap((c) => c.evidence_ids))]
                  .slice(0, 4)
                  .map((id) => (
                    <button
                      className="citation"
                      key={id}
                      onClick={() => onEvidence(id)}
                    >
                      {id}
                    </button>
                  ))}
              </div>
              <ArrowRight />
              <strong>
                {h.title}
                <small>{h.confidence} confidence</small>
              </strong>
              <ArrowRight />
              <span>{run.outcome.label}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export function ReportActions({ run }: Props) {
  const [message, setMessage] = useState("");
  async function act(kind: string) {
    const report = document.querySelector<HTMLElement>(".report-page");
    if (!report) return;
    const text =
      report.innerText +
      "\n\n" +
      run.evidence.map((e) => e.id + " " + e.url).join("\n");
    try {
      if (kind === "Print") {
        window.print();
        return;
      }
      if (kind === "Copy") {
        await navigator.clipboard.writeText(text);
        setMessage("Report copied");
        return;
      }
      const file = new File(
        [text],
        (run.company.ticker || run.company.cik) + "-report.txt",
        { type: "text/plain" },
      );
      if (kind === "Share") {
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: run.report.title });
          setMessage("Shared");
        } else {
          await navigator.clipboard.writeText(text);
          setMessage("Report copied for sharing");
        }
        return;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      setMessage("Export ready");
    } catch (e) {
      setMessage(
        e instanceof Error && e.name === "AbortError"
          ? "Sharing cancelled"
          : "Permission unavailable. Try Export.",
      );
    }
  }
  return (
    <div className="actions tools">
      {[
        ["Copy", Copy],
        ["Export", Download],
        ["Print", Printer],
        ["Share", Share2],
      ].map(([label, icon]) => {
        const Icon = icon as typeof Copy;
        return (
          <button key={String(label)} onClick={() => void act(String(label))}>
            <Icon />
            {String(label)}
          </button>
        );
      })}
      <small role="status">{message}</small>
    </div>
  );
}
