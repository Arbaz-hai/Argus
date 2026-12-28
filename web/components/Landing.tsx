import { Brand } from "./Brand";
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Database,
  GitFork,
  ScanLine,
  UserRound,
  ExternalLink,
  BookOpen,
} from "lucide-react";
import { runFromFixture, savedCompanies } from "../lib/demo-data";
import { Company, ResearchRun } from "../lib/types";
import { formatDate } from "./Report";
import { Comparison } from "./Intelligence";

export const repo = "https://github.com/Arbaz-hai/Argus";
// A deterministic, tilted wireframe with moving traces. Geometry is decorative.
function Signal() {
  const track = (i: number) => {
    const a = (i * Math.PI) / 54;
    const x = 138 * Math.cos(a),
      y = 56 * Math.sin(2 * a);
    return (
      <ellipse
        key={i}
        cx={300 + x * 0.46}
        cy={230 + y * 0.55}
        rx={149 + Math.sin(a) * 58}
        ry={55 + Math.sin(a) * 40}
        transform={`rotate(${i * 3.333 - 45} ${300 + x * 0.46} ${230 + y * 0.55})`}
      />
    );
  };
  return (
    <svg
      className="signal"
      viewBox="0 0 600 470"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="aura">
          <stop stopColor="#282c88" stopOpacity=".28" />
          <stop offset=".6" stopColor="#3730a3" stopOpacity=".22" />
          <stop offset="1" stopColor="#09090b" stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id="mesh"
          gradientUnits="userSpaceOnUse"
          x1="130"
          x2="480"
          y1="80"
          y2="370"
        >
          <stop stopColor="#6366f1" />
          <stop offset=".43" stopColor="#aaaaff" />
          <stop offset=".76" stopColor="#6366f1" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
        <radialGradient id="node">
          <stop stopColor="#fff" />
          <stop offset=".18" stopColor="#9eefff" />
          <stop offset=".35" stopColor="#22d3ee" stopOpacity=".48" />
          <stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="300" cy="235" rx="300" ry="235" fill="url(#aura)" />
      <g stroke="#8689ba" opacity=".42" strokeDasharray="2 6">
        <circle cx="300" cy="230" r="212" />
        <path d="M18 230H580M300 5V455M100 430L500 30M100 30L500 430" />
      </g>
      <g className="orbit" stroke="url(#mesh)" strokeWidth=".85" opacity=".75">
        {Array.from({ length: 54 }, (_, i) => track(i))}
      </g>
      <g stroke="#9597f9" strokeWidth=".8">
        <ellipse
          cx="300"
          cy="230"
          rx="287"
          ry="97"
          transform="rotate(-26 300 230)"
          opacity=".52"
        />
        <path
          d="M44 321L160 280 222 142 354 94 437 166 510 270 367 369 160 280 437 166 367 369 222 142 510 270"
          opacity=".48"
        />
      </g>
      {[
        [160, 280],
        [222, 142],
        [354, 94],
        [437, 166],
        [510, 270],
        [367, 369],
      ].map(([x, y], i) => (
        <g key={x}>
          <circle
            cx={x}
            cy={y}
            r={15}
            fill="url(#node)"
            className="beacon"
            style={{ animationDelay: i * 0.57 + "s" }}
          />
          <circle cx={x} cy={y} r="3" fill="#efffff" />
        </g>
      ))}
      <g stroke="#8286b4">
        <path d="M222 142L160 80H65M437 166L490 113H565M367 369L403 405H529" />
      </g>
      <g className="annotations" fill="currentColor" fontSize="12">
        <text x="65" y="70">
          01 / SIGNAL
        </text>
        <text x="479" y="103">
          02 / EVENT
        </text>
        <text x="412" y="396">
          03 / OUTCOME
        </text>
      </g>
    </svg>
  );
}

function Preview({ run, open }: { run: ResearchRun; open: () => void }) {
  const [index, setIndex] = useState(0);
  const events = [...run.events].sort((a, b) => a.date.localeCompare(b.date));
  const event = events[index];
  return (
    <div className="preview">
      <div className="previewHead">
        <div>
          <span className="kicker">Case study</span>
          <h2>{run.company.legal_name}</h2>
        </div>
        <button className="plain" onClick={open}>
          Open investigation <ArrowUpRight />
        </button>
      </div>
      <div className="previewGrid">
        <Comparison run={run} />
        <section className="chronicle">
          <h3>Failure timeline</h3>
          {event && (
            <>
              <div className="track">
                {events.map((e, i) => (
                  <button
                    title={e.category + " · " + e.date}
                    aria-label={e.category + " " + e.date}
                    aria-pressed={index === i}
                    key={e.id}
                    onClick={() => setIndex(i)}
                  />
                ))}
              </div>
              <div className="eventTop">
                <time>{formatDate(event.date, event.date_precision)}</time>
                <span>{event.category.replaceAll("_", " ")}</span>
              </div>
              <p key={event.id}>{event.description}</p>
              <button
                className="plain"
                onClick={() => setIndex((index + 1) % events.length)}
              >
                Next event <ChevronRight />
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export function Landing({
  start,
  open,
}: {
  start: () => void;
  open: (c: Company) => void;
}) {
  const [selected, select] = useState(0);
  const company = savedCompanies[selected];
  const example = runFromFixture(company);
  return (
    <div className="landing">
      <header className="mast">
        <div className="limit">
          <Brand />
          <nav>
            <a href="#examples">Case studies</a>
            <a href="#method">Methodology</a>
            <a href={repo + "/blob/main/architecture.md"}>
              Docs <ExternalLink />
            </a>
          </nav>
          <div className="actions">
            {process.env.NEXT_PUBLIC_API_BASE_URL === "" && (
              <a className="account" aria-label="Account" href="/account">
                <UserRound /> Account
              </a>
            )}
            <button className="secondary" onClick={start}>
              Workspace <ArrowUpRight />
            </button>
          </div>
        </div>
      </header>
      <main id="main">
        <section className="intro limit">
          <div className="pitch">
            <div className="kicker">
              <span className="pulse" />
              Corporate failure intelligence
            </div>
            <h1>
              Every Failure
              <br />
              Leaves a <em>Trail.</em>
            </h1>
            <p>
              AI-powered business intelligence that reconstructs failures,
              identifies critical decisions, and uncovers the evidence behind
              corporate collapse.
            </p>
            <div className="actions">
              <button className="primary" onClick={start}>
                Start an Investigation <ArrowRight />
              </button>
              <a className="secondary" href="#examples">
                <BookOpen /> Explore Case Studies
              </a>
            </div>
          </div>
          <Signal />
        </section>
        <section
          className="limit cases"
          id="examples"
          aria-label="Case studies"
        >
          <div className="caseTabs">
            {savedCompanies.map((c, i) => (
              <button
                key={c.id}
                aria-pressed={i === selected}
                onClick={() => select(i)}
              >
                {c.legal_name.replace(/,? Inc\.?$/, "")}
              </button>
            ))}
          </div>
          {example ? (
            <Preview
              key={company.id}
              run={example}
              open={() => open(company)}
            />
          ) : (
            <p>Case unavailable.</p>
          )}
        </section>
        <section id="method" className="limit method">
          <p className="kicker">Methodology</p>
          <h2>How Argus Works</h2>
          <div>
            {[
              [
                Database,
                "Collect the record",
                "Search SEC registrants and trace reported financials to filings. News headlines provide leads for further review.",
              ],
              [
                GitFork,
                "Reconstruct the timeline",
                "Compare financial changes with dated events. Examine when warning signs appeared and how decisions affected exposure.",
              ],
              [
                ScanLine,
                "Test explanations",
                "Inspect supporting and contradictory evidence. Export a report with citations, alternative hypotheses and gaps.",
              ],
            ].map(([Icon, title, text], i) => {
              const Glyph = Icon as typeof Database;
              return (
                <article key={i}>
                  <Glyph />
                  <h3>{String(title)}</h3>
                  <p>{String(text)}</p>
                </article>
              );
            })}
          </div>
        </section>
      </main>
      <footer className="limit">
        <Brand />
        <span>© 2026 Arbaz</span>
        <a href={repo}>GitHub</a>
        <a href={repo + "#readme"}>Documentation</a>
        <a href={repo + "/issues"}>Feedback</a>
      </footer>
    </div>
  );
}
