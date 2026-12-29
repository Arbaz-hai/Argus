import { Brand } from "./Brand";
import type { Metric, ResearchRun } from "../lib/types";
import CompanyLogo from "./CompanyLogo";
import RichText from "./RichText";

interface Props {
  run: ResearchRun;
  onEvidence: (id: string) => void;
}

const METRIC_ORDER: Metric["metric"][] = [
  "Revenue",
  "Net loss",
  "Operating cash flow",
  "Cash",
  "Total debt",
  "Total deposits",
];
const METRIC_TITLES: Record<string, string> = {
  "Net loss": "Net income (loss)",
  Cash: "Cash & equivalents",
};

export function formatMoney(value: number): string {
  const absolute = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  return absolute >= 1000
    ? `${sign}$${(absolute / 1000).toFixed(2)}B`
    : `${sign}$${absolute.toLocaleString("en-US", { maximumFractionDigits: 0 })}M`;
}

export function formatDate(
  value: string | undefined,
  precision?: string,
): string {
  if (!value) return "Undated";
  if (/^FY\d{4}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  // Source dates are calendar dates; format in UTC so they never shift a day.
  const options: Intl.DateTimeFormatOptions =
    precision === "year"
      ? { year: "numeric", timeZone: "UTC" }
      : precision === "month" || precision === "quarter"
        ? { year: "numeric", month: "short", timeZone: "UTC" }
        : { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" };
  return new Intl.DateTimeFormat("en", options).format(parsed);
}

function Receipts({
  ids,
  onEvidence,
}: {
  ids: string[];
  onEvidence: (id: string) => void;
}) {
  if (!ids.length) return <span className="muted">—</span>;
  return (
    <span className="citation-row">
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          className="citation"
          onClick={() => onEvidence(id)}
        >
          {id}
        </button>
      ))}
    </span>
  );
}

function FinancialTable({ run, onEvidence }: Props) {
  const metrics = METRIC_ORDER.filter((name) =>
    run.metrics.some((metric) => metric.metric === name),
  );
  const periods = [
    ...new Set(run.metrics.map((metric) => metric.period)),
  ].sort();
  if (!metrics.length)
    return (
      <p className="muted">
        No verified financial values were collected for this run.
      </p>
    );
  const find = (name: string, period: string) =>
    run.metrics.find(
      (metric) => metric.metric === name && metric.period === period,
    );
  return (
    <div className="table-scroll">
      <table className="report-table numeric">
        <thead>
          <tr>
            <th>Metric (USD)</th>
            {periods.map((period) => (
              <th key={period}>{period}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {metrics.map((name) => (
            <tr key={name}>
              <th scope="row">{METRIC_TITLES[name] ?? name}</th>
              {periods.map((period, index) => {
                const value = find(name, period);
                const previous =
                  index > 0 ? find(name, periods[index - 1]) : undefined;
                const change =
                  value && previous && previous.value !== 0
                    ? (value.value - previous.value) / Math.abs(previous.value)
                    : undefined;
                return (
                  <td
                    key={period}
                    className={value && value.value < 0 ? "negative" : ""}
                  >
                    {value ? (
                      <>
                        <span>{formatMoney(value.value)}</span>
                        {change !== undefined && (
                          <small className={change < 0 ? "down" : "up"}>
                            {change > 0 ? "▲" : "▼"}{" "}
                            {Math.abs(change * 100).toFixed(0)}%
                          </small>
                        )}
                        {value.evidence_id && (
                          <button
                            type="button"
                            className="cell-receipt"
                            onClick={() => onEvidence(value.evidence_id!)}
                          >
                            {value.evidence_id}
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Report({ run, onEvidence }: Props) {
  const narrative = run.narrative;
  const profile = run.profile;
  const supported = run.claims.filter((claim) => claim.result === "supported");
  const rejected = run.claims.filter((claim) => claim.result === "unsupported");
  const evidenceIds = new Set(run.evidence.map((item) => item.id));
  const decisions = run.events.filter((event) =>
    /financing|debt|acquisition|merger|ipo|restructuring|leadership_change|public_listing|capital_markets|divestiture|buyback|strategy/.test(
      event.category,
    ),
  );
  const sections = [
    "Executive summary",
    profile && "Company profile",
    "Documented outcome",
    narrative?.key_findings.length && "Key findings",
    "Chronology",
    decisions.length && "Key corporate decisions",
    "Financial record",
    "Root-cause analysis",
    narrative?.warning_signs.length && "Warning signs",
    "Pattern comparison",
    "Verification ledger",
    narrative?.lessons.length && "Lessons",
    "Limitations & method",
    run.evidence.length && "Appendix A — Evidence register",
    run.sources?.length && "Appendix B — Sources",
  ].filter(Boolean) as string[];
  const anchor = (title: string) =>
    `report-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const number = (title: string) => {
    const index = sections.indexOf(title);
    return title.startsWith("Appendix") ? "" : `${index + 1}. `;
  };
  const Heading = ({ title }: { title: string }) => (
    <h2 id={anchor(title)}>
      {number(title)}
      {title}
    </h2>
  );

  return (
    <article className="report-page">
      <header className="report-cover">
        <Brand />
        <div className="report-cover-body">
          <p className="eyebrow">
            ARGUS evidence report ·{" "}
            {run.replay ? "Curated replay dataset" : "Live research run"}
          </p>
          <h1>{run.report.title}</h1>
          <dl className="report-meta">
            <div>
              <dt>Company</dt>
              <dd className="logo-cell">
                <CompanyLogo
                  name={run.company.legal_name}
                  cik={run.company.cik}
                  ticker={run.company.ticker}
                  size={26}
                />
                {run.company.legal_name}
              </dd>
            </div>
            <div>
              <dt>Ticker · CIK</dt>
              <dd>
                {run.company.ticker ?? "—"} · {run.company.cik}
              </dd>
            </div>
            <div>
              <dt>Outcome</dt>
              <dd>
                <span className={`outcome-badge ${run.outcome.kind}`}>
                  {run.outcome.label}
                </span>
              </dd>
            </div>
            <div>
              <dt>Evidence</dt>
              <dd>
                {run.evidence.length} receipts · {run.events.length} events ·{" "}
                {run.verification.supported}/{run.verification.checked} claims
                verified
              </dd>
            </div>
            <div>
              <dt>Run</dt>
              <dd>{run.id}</dd>
            </div>
          </dl>
        </div>
      </header>

      <nav
        className="report-toc print-avoid-break"
        aria-label="Report contents"
      >
        <strong>Contents</strong>
        <ol>
          {sections.map((title) => (
            <li key={title}>
              <a href={`#${anchor(title)}`}>{title}</a>
            </li>
          ))}
        </ol>
      </nav>

      <section>
        <Heading title="Executive summary" />
        <RichText text={run.report.summary} onEvidence={onEvidence} />
        <div className="report-callout">
          <strong>Bottom line.</strong> {run.outcome.summary}{" "}
          <Receipts ids={run.outcome.evidence_ids} onEvidence={onEvidence} />
        </div>
      </section>

      {profile && (
        <section>
          <Heading title="Company profile" />
          {profile.description && <RichText text={profile.description} />}
          <dl className="profile-grid">
            {(
              [
                ["Industry", profile.industry],
                ["Founded", profile.founded],
                ["Founders", profile.founders],
                ["Headquarters", profile.headquarters],
                ["Listing", profile.exchange],
                ["Peak valuation", profile.peak_valuation],
                ["Business model", profile.business_model],
              ] as Array<[string, string | undefined]>
            )
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
          {!!profile.key_people?.length && (
            <table className="report-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Role</th>
                  <th>Period</th>
                </tr>
              </thead>
              <tbody>
                {profile.key_people.map((person) => (
                  <tr key={`${person.name}-${person.role}`}>
                    <td>{person.name}</td>
                    <td>{person.role}</td>
                    <td>{person.period ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      <section>
        <Heading title="Documented outcome" />
        <p>
          <strong>{run.outcome.label}</strong>
          {run.outcome.assessed_at
            ? ` (${formatDate(run.outcome.assessed_at)})`
            : ""}
          . {run.outcome.summary}{" "}
          <Receipts ids={run.outcome.evidence_ids} onEvidence={onEvidence} />
        </p>
      </section>

      {!!narrative?.key_findings.length && (
        <section>
          <Heading title="Key findings" />
          <ol className="finding-list">
            {narrative.key_findings.map((finding) => (
              <li key={finding.title}>
                <h3>{finding.title}</h3>
                <p>{finding.finding}</p>
                {finding.reasoning && (
                  <p className="reasoning">
                    <span>Why the evidence supports this</span>
                    {finding.reasoning}
                  </p>
                )}
                <div className="evidence-line">
                  <span>Evidence</span>
                  <Receipts
                    ids={finding.evidence_ids}
                    onEvidence={onEvidence}
                  />
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <Heading title="Chronology" />
        <div className="table-scroll">
          <table className="report-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Event</th>
                <th>Why it matters</th>
                <th>Evidence</th>
                <th>Confidence</th>
              </tr>
            </thead>
            <tbody>
              {run.events.map((event) => (
                <tr key={event.id}>
                  <td className="nowrap">
                    {formatDate(event.date, event.date_precision)}
                  </td>
                  <td className="capitalize">{event.category}</td>
                  <td>{event.description}</td>
                  <td className="muted-cell">{event.significance ?? "—"}</td>
                  <td>
                    <Receipts
                      ids={event.evidence_ids}
                      onEvidence={onEvidence}
                    />
                  </td>
                  <td>
                    <span
                      className={`confidence ${event.confidence.toLowerCase()}`}
                    >
                      {event.confidence}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {!!decisions.length && (
        <section>
          <Heading title="Key corporate decisions" />
          <p>
            Financing, strategy and leadership events in the record. Timing
            alone cannot establish causation.
          </p>
          {decisions.map((event) => (
            <article key={event.id}>
              <h3>
                {formatDate(event.date, event.date_precision)} ·{" "}
                {event.category.replaceAll("_", " ")}
              </h3>
              <p>
                {event.description}{" "}
                <Receipts ids={event.evidence_ids} onEvidence={onEvidence} />
              </p>
              {event.significance && <p>{event.significance}</p>}
            </article>
          ))}
        </section>
      )}
      <section>
        <Heading title="Financial record" />
        <p className="muted">
          Annual values in U.S. dollars as reported in public filings (rounded).
          Arrows show the change from the prior period. Click a receipt to see
          the source.
        </p>
        <FinancialTable run={run} onEvidence={onEvidence} />
        {run.inflections.length > 0 && (
          <>
            <h3>Turning points</h3>
            <ul className="plain-list">
              {run.inflections.map((item) => (
                <li key={item.id}>
                  <strong>
                    {item.period} · {item.metric}
                    {item.size
                      ? ` (${item.size > 0 ? "+" : ""}${(item.size * 100).toFixed(0)}%)`
                      : ""}
                    :
                  </strong>{" "}
                  {item.explanation}{" "}
                  <Receipts ids={item.evidence_ids} onEvidence={onEvidence} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section>
        <Heading title="Root-cause analysis" />
        {narrative?.root_cause_assessment && (
          <RichText
            text={narrative.root_cause_assessment}
            onEvidence={onEvidence}
          />
        )}
        {run.hypotheses.map((hypothesis, index) => (
          <div className="report-hypothesis" key={hypothesis.id}>
            <div className="hypothesis-header">
              <h3>
                {index + 1}. {hypothesis.title}
              </h3>
              <span
                className={`confidence ${hypothesis.confidence.toLowerCase()}`}
              >
                {hypothesis.confidence} confidence
              </span>
            </div>
            <p>{hypothesis.mechanism}</p>
            <div className="evidence-columns">
              <div>
                <h4>Evidence for</h4>
                <ul>
                  {hypothesis.supports.map((claim) => (
                    <li key={claim.id}>
                      {claim.text}{" "}
                      <Receipts
                        ids={claim.evidence_ids}
                        onEvidence={onEvidence}
                      />
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4>Evidence against</h4>
                {hypothesis.contradicts.length ? (
                  <ul>
                    {hypothesis.contradicts.map((claim) => (
                      <li key={claim.id}>
                        {claim.text}{" "}
                        <Receipts
                          ids={claim.evidence_ids}
                          onEvidence={onEvidence}
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">
                    No contradicting evidence was recorded.
                  </p>
                )}
              </div>
            </div>
            {hypothesis.reasoning && (
              <p className="reasoning">
                <span>Confidence rationale</span>
                {hypothesis.reasoning}
              </p>
            )}
            {hypothesis.missing.length > 0 && (
              <p className="reasoning unknown">
                <span>What the record cannot show</span>
                {hypothesis.missing.join("; ")}
              </p>
            )}
            <p className="critic">Critic review: {hypothesis.critic_notes}</p>
          </div>
        ))}
      </section>

      {!!narrative?.warning_signs.length && (
        <section>
          <Heading title="Warning signs" />
          <table className="report-table">
            <thead>
              <tr>
                <th>First seen</th>
                <th>Signal</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {narrative.warning_signs.map((sign) => (
                <tr key={sign.signal}>
                  <td className="nowrap">{formatDate(sign.first_seen)}</td>
                  <td>{sign.signal}</td>
                  <td>
                    <Receipts ids={sign.evidence_ids} onEvidence={onEvidence} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <Heading title="Pattern comparison" />
        <p>
          <strong>{run.patterns.archetype}</strong>
          {run.patterns.score
            ? ` — ${Math.round(run.patterns.score * 100)}% similarity`
            : ""}
          . {run.patterns.description}
        </p>
        {!!run.patterns.similarities?.length && (
          <p>
            <strong>Shared signals:</strong>{" "}
            {run.patterns.similarities.join("; ")}.
          </p>
        )}
        {!!run.patterns.differences?.length && (
          <p>
            <strong>Important differences:</strong>{" "}
            {run.patterns.differences.join("; ")}.
          </p>
        )}
        {run.patterns.similar_cases.length > 0 && (
          <table className="report-table">
            <thead>
              <tr>
                <th>Comparable case</th>
                <th>Outcome</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {run.patterns.similar_cases.map((item) => (
                <tr key={item.name}>
                  <td>
                    <span className="logo-cell">
                      <CompanyLogo name={item.name} size={24} />
                      {item.name}
                    </span>
                  </td>
                  <td className="capitalize">{item.outcome ?? "—"}</td>
                  <td>{item.similarity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {run.patterns.caution && (
          <p className="muted">Caution: {run.patterns.caution}</p>
        )}
      </section>

      <section>
        <Heading title="Verification ledger" />
        <p>
          {run.verification.checked} candidate claims were checked against the
          saved evidence:{" "}
          <strong>{run.verification.supported} supported</strong> and{" "}
          <strong>{run.verification.removed} removed</strong>. Only supported
          claims appear in this report's findings.
        </p>
        {supported.length > 0 && (
          <table className="report-table">
            <thead>
              <tr>
                <th>Supported claim</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {supported.map((claim) => (
                <tr key={claim.id}>
                  <td>{claim.text}</td>
                  <td>
                    <Receipts
                      ids={claim.evidence_ids}
                      onEvidence={onEvidence}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rejected.length > 0 && (
          <>
            <h3>Claims rejected by verification</h3>
            <table className="report-table rejected">
              <thead>
                <tr>
                  <th>Rejected claim</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {rejected.map((claim) => (
                  <tr key={claim.id}>
                    <td>
                      <s>{claim.text}</s>
                    </td>
                    <td>
                      {claim.reason ?? "Evidence was missing or insufficient."}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      {!!narrative?.lessons.length && (
        <section>
          <Heading title="Lessons" />
          <ul className="plain-list">
            {narrative.lessons.map((lesson) => (
              <li key={lesson}>{lesson}</li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <Heading title="Limitations & method" />
        <ul className="plain-list">
          {run.report.limitations.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
        <p className="muted">
          Method: ARGUS resolves the company, collects primary sources, extracts
          dated events and reported financials, assesses the outcome, proposes
          competing explanations, critiques them, and verifies every claim
          against a saved evidence excerpt before it can appear here. Comparable
          cases come from a knowledge base and are context, not evidence about
          this company. This is not investment or financial advice.
        </p>
      </section>

      {run.evidence.length > 0 && (
        <section className="appendix">
          <Heading title="Appendix A — Evidence register" />
          <table className="report-table evidence-register">
            <thead>
              <tr>
                <th>Receipt</th>
                <th>Source</th>
                <th>Excerpt</th>
              </tr>
            </thead>
            <tbody>
              {run.evidence.map((item) => (
                <tr key={item.id} id={`evidence-${item.id}`}>
                  <td>
                    <button
                      type="button"
                      className="citation"
                      onClick={() => onEvidence(item.id)}
                    >
                      {item.id}
                    </button>
                  </td>
                  <td>
                    <strong>{item.title}</strong>
                    <br />
                    <small>
                      {item.publisher} · {formatDate(item.published_at)}
                    </small>
                    <br />
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="source-url"
                    >
                      {item.url}
                    </a>
                  </td>
                  <td>{item.text ?? item.quote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {!!run.sources?.length && (
        <section className="appendix">
          <Heading title="Appendix B — Sources" />
          <ol className="source-list">
            {run.sources.map((source) => (
              <li key={source.id}>
                <strong>{source.title}</strong> — {source.publisher}
                {source.published_at
                  ? `, ${formatDate(source.published_at)}`
                  : ""}
                {source.source_type
                  ? ` (${source.source_type.replaceAll("_", " ")})`
                  : ""}
                .{" "}
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.url}
                </a>
              </li>
            ))}
          </ol>
          {evidenceIds.size > 0 && (
            <p className="muted">
              {evidenceIds.size} evidence receipts reference{" "}
              {run.sources.length} sources.
            </p>
          )}
        </section>
      )}

      <footer className="report-footer">
        Generated by ARGUS · Business failure intelligence · Evidence-first,
        contributors not proven causes.
      </footer>
    </article>
  );
}
