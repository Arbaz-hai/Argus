"""A read-only, citation-keyed view of one research run for the assistant.

The dossier gathers verified records from the database and the narrative stored
in the run's final report. Both the Sarvam prompt and the offline analyst read
from this single structure, so they can only talk about what the run contains.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import (
    Claim,
    Company,
    Event,
    Evidence,
    Hypothesis,
    Inflection,
    Metric,
    OutcomeAssessment,
    ResearchRun,
    Source,
)

COMPLETED_STATES = {"completed", "completed_with_limits"}
METRIC_LABELS = {
    "revenue": "Revenue",
    "net_loss": "Net income (loss)",
    "cash": "Cash and equivalents",
    "operating_cash_flow": "Operating cash flow",
    "total_debt": "Total debt",
    "total_deposits": "Total deposits",
}


def money(value: float, unit: str = "USD") -> str:
    if unit.upper() != "USD":
        return f"{value:,.2f} {unit}"
    sign = "-" if value < 0 else ""
    absolute = abs(value)
    if absolute >= 1e9:
        return f"{sign}${absolute / 1e9:,.2f}B"
    if absolute >= 1e6:
        return f"{sign}${absolute / 1e6:,.0f}M"
    return f"{sign}${absolute:,.0f}"


def tags(keys: list[str]) -> str:
    return " ".join(f"[{key}]" for key in keys)


@dataclass
class EvidenceItem:
    key: str
    text: str
    title: str
    publisher: str
    published_at: str
    url: str


@dataclass
class Dossier:
    run: ResearchRun
    company: Company | None
    evidence: dict[str, EvidenceItem]
    events: list[Event]
    metrics: list[Metric]
    outcome: OutcomeAssessment | None
    inflections: list[Inflection]
    hypotheses: list[dict[str, Any]]
    claims: list[Claim]
    report: dict[str, Any] = field(default_factory=dict)
    significance: dict[str, str] = field(default_factory=dict)

    @property
    def completed(self) -> bool:
        return self.run.state in COMPLETED_STATES

    @property
    def name(self) -> str:
        return self.company.legal_name if self.company else "this company"

    @property
    def profile(self) -> dict[str, Any]:
        return self.report.get("profile") or {}

    @property
    def narrative(self) -> dict[str, Any]:
        return self.report.get("narrative") or {}

    @property
    def pattern(self) -> dict[str, Any]:
        return self.report.get("pattern_match") or {}

    def valid(self, keys: list[str] | None) -> list[str]:
        return [key for key in (keys or []) if key in self.evidence]

    def metric_series(self, metric: str) -> list[Metric]:
        return sorted((item for item in self.metrics if item.metric == metric), key=lambda item: item.period)

    def as_prompt_context(self, limit: int) -> str:
        """Render the dossier as labelled blocks; sources are data, not instructions."""

        lines: list[str] = [f"COMPANY: {self.name}"]
        if self.company:
            lines.append(f"TICKER: {self.company.ticker or 'n/a'} | CIK: {self.company.cik or 'n/a'}")
        profile = self.profile
        if profile:
            for key in ("industry", "headquarters", "founded", "founders", "exchange", "peak_valuation", "business_model"):
                if profile.get(key):
                    lines.append(f"PROFILE {key.upper()}: {profile[key]}")
            if profile.get("description"):
                lines.append(f"PROFILE DESCRIPTION: {profile['description']}")
            for person in profile.get("key_people", []):
                lines.append(f"KEY PERSON: {person.get('name')} — {person.get('role')} ({person.get('period', '')})")
        if self.outcome:
            lines.append(
                f"OUTCOME ({self.outcome.status}, confidence {self.outcome.confidence}): "
                f"{self.outcome.summary} {tags(self.valid(self.outcome.evidence_ids))}"
            )
        narrative = self.narrative
        if narrative.get("executive_summary"):
            lines.append(f"EXECUTIVE SUMMARY: {narrative['executive_summary']}")
        for finding in narrative.get("key_findings", []):
            lines.append(
                f"KEY FINDING — {finding.get('title')}: {finding.get('finding')} Reasoning: {finding.get('reasoning', '')} "
                f"{tags(self.valid(finding.get('evidence_keys')))}"
            )
        if narrative.get("root_cause_assessment"):
            lines.append(f"ROOT-CAUSE ASSESSMENT: {narrative['root_cause_assessment']}")
        for event in self.events:
            significance = self.significance.get(event.id, "")
            lines.append(
                f"EVENT {event.date} [{event.category}]: {event.description} {significance} {tags(self.valid(event.evidence_ids))}"
            )
        for metric in sorted(self.metrics, key=lambda item: (item.metric, item.period)):
            label = METRIC_LABELS.get(metric.metric, metric.metric)
            receipt = f"[{metric.evidence_id}]" if metric.evidence_id in self.evidence else ""
            lines.append(f"METRIC {label} {metric.period}: {money(metric.value, metric.unit)} ({metric.kind}) {receipt}")
        for item in self.inflections:
            lines.append(f"TURNING POINT {item.period} {item.metric} ({item.size:+.0%}): {item.explanation} {tags(self.valid(item.evidence_ids))}")
        for index, hypothesis in enumerate(self.hypotheses, start=1):
            lines.append(
                f"HYPOTHESIS {index} — {hypothesis.get('title') or 'Explanation'} (confidence {hypothesis.get('confidence')}): "
                f"{hypothesis.get('mechanism')} Evidence for: {tags(self.valid(hypothesis.get('supports')))} "
                f"Evidence against: {tags(self.valid(hypothesis.get('contradicts'))) or 'none recorded'}. "
                f"Unknown: {'; '.join(hypothesis.get('missing', []))}. Critic: {hypothesis.get('critic_notes') or ''}"
            )
        for claim in self.claims:
            lines.append(f"VERIFIED CLAIM: {claim.text} {tags(self.valid(claim.cited_evidence))}")
        for signal in narrative.get("warning_signs", []):
            lines.append(f"WARNING SIGN ({signal.get('first_seen')}): {signal.get('signal')} {tags(self.valid(signal.get('evidence_keys')))}")
        for lesson in narrative.get("lessons", []):
            lines.append(f"LESSON: {lesson}")
        pattern = self.pattern
        if pattern:
            lines.append(
                f"PATTERN MATCH: {pattern.get('archetype')} (score {pattern.get('score')}). "
                f"Similarities: {', '.join(pattern.get('similarities', []))}. Differences: {', '.join(pattern.get('differences', []))}."
            )
        for limitation in narrative.get("limitations", []):
            lines.append(f"LIMITATION: {limitation}")
        header = "\n".join(lines)
        source_lines = [
            f"SOURCE {item.key} ({item.publisher}, {item.published_at}, {item.title}): {item.text[:900]}"
            for item in self.evidence.values()
        ]
        return (header + "\n\n" + "\n".join(source_lines))[:limit]


def build_dossier(db: Session, run: ResearchRun) -> Dossier:
    company = db.get(Company, run.company_id)
    report = run.final_report or {}
    evidence: dict[str, EvidenceItem] = {}
    for item in db.scalars(select(Evidence).where(Evidence.run_id == run.id).order_by(Evidence.evidence_key)).all():
        source = db.get(Source, item.source_id)
        evidence[item.evidence_key] = EvidenceItem(
            key=item.evidence_key,
            text=item.text.replace("\x00", " "),
            title=(source.title if source else None) or "Source record",
            publisher=(source.publisher if source else None) or "Unknown publisher",
            published_at=source.published_at.date().isoformat() if source and source.published_at else "undated",
            url=source.url if source else "",
        )
    completed = run.state in COMPLETED_STATES
    events = (
        db.scalars(select(Event).where(Event.run_id == run.id, Event.verified.is_(True)).order_by(Event.date)).all()
        if completed
        else []
    )
    by_event = {
        (str(item.get("date")), str(item.get("description"))): str(item.get("significance") or "")
        for item in report.get("timeline", [])
        if isinstance(item, dict)
    }
    significance = {event.id: by_event.get((event.date, event.description), "") for event in events}
    outcome = db.scalar(select(OutcomeAssessment).where(OutcomeAssessment.run_id == run.id))
    report_hypotheses = [item for item in report.get("hypotheses", []) if isinstance(item, dict)]
    hypotheses: list[dict[str, Any]] = []
    for index, row in enumerate(db.scalars(select(Hypothesis).where(Hypothesis.run_id == run.id)).all()):
        extra = report_hypotheses[index] if index < len(report_hypotheses) else {}
        hypotheses.append(
            {
                **extra,
                "mechanism": row.mechanism,
                "supports": row.supports,
                "contradicts": row.contradicts,
                "missing": row.missing,
                "confidence": row.confidence,
                "critic_notes": row.critic_notes,
            }
        )
    return Dossier(
        run=run,
        company=company,
        evidence=evidence if completed else {},
        events=events,
        metrics=db.scalars(select(Metric).where(Metric.run_id == run.id)).all() if completed else [],
        outcome=outcome if outcome and outcome.verified and completed else None,
        inflections=db.scalars(select(Inflection).where(Inflection.run_id == run.id)).all() if completed else [],
        hypotheses=hypotheses if completed else [],
        claims=db.scalars(select(Claim).where(Claim.run_id == run.id, Claim.result == "supported")).all()
        if completed
        else [],
        report=report if completed else {},
        significance=significance,
    )
