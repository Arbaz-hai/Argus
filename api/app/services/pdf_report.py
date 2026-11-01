"""Render a completed research run as a downloadable PDF report."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from fpdf import FPDF
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Company, Event, Hypothesis, Metric, OutcomeAssessment, ResearchRun, Source

NAVY = (24, 39, 75)
LOGO = Path(__file__).with_name("argus-mark.png")
GREY = (90, 98, 112)


def _latin(text: object) -> str:
    """Core PDF fonts are Latin-1 only; normalise common typography first."""
    value = str(text or "")
    for old, new in {"—": "-", "–": "-", "−": "-", "’": "'", "‘": "'",
                     "“": '"', "”": '"', "…": "...", " ": " "}.items():
        value = value.replace(old, new)
    return value.encode("latin-1", "replace").decode("latin-1")


def _money(value: float, unit: str) -> str:
    if unit.upper() == "USD":
        millions = value / 1_000_000
        sign = "-" if millions < 0 else ""
        return f"{sign}${abs(millions):,.0f}m"
    return f"{value:,.2f} {unit}"


class _Report(FPDF):
    title_text = ""

    def header(self) -> None:
        self.image(str(LOGO), x=self.l_margin, y=8, w=9, h=9)
        self.set_xy(self.l_margin + 11, 8)
        self.set_font("Helvetica", "B", 11)
        self.set_text_color(*NAVY)
        self.cell(22, 5, "ARGUS")
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*GREY)
        self.cell(0, 5, _latin(f"|  {self.title_text}"), new_x="LMARGIN", new_y="NEXT")
        self.set_x(self.l_margin + 11)
        self.set_font("Helvetica", "", 7)
        self.set_text_color(31, 111, 224)
        self.cell(0, 4, "Agent-based Root-cause & Governance Understanding System")
        self.ln(9)

    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*GREY)
        self.cell(0, 6, f"Page {self.page_no()}  |  Likely contributors, not proven causes.", align="C")


def _heading(pdf: _Report, text: str) -> None:
    pdf.ln(3)
    pdf.set_font("Helvetica", "B", 13)
    pdf.set_text_color(*NAVY)
    pdf.cell(0, 8, _latin(text), new_x="LMARGIN", new_y="NEXT")
    pdf.set_draw_color(*NAVY)
    pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
    pdf.ln(2)


def _body(pdf: _Report, text: str, size: int = 10, bold: bool = False) -> None:
    pdf.set_font("Helvetica", "B" if bold else "", size)
    pdf.set_text_color(20, 20, 20)
    pdf.multi_cell(0, 5.2, _latin(text), new_x="LMARGIN", new_y="NEXT")


def build_report_pdf(db: Session, run: ResearchRun) -> bytes:
    company = db.get(Company, run.company_id)
    report = run.final_report or {}
    name = company.legal_name if company else "Company"
    pdf = _Report(format="A4")
    pdf.title_text = name
    pdf.set_auto_page_break(auto=True, margin=16)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 20)
    pdf.set_text_color(*NAVY)
    pdf.multi_cell(0, 9, _latin(report.get("title") or f"{name}: decline review"), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(*GREY)
    ticker = f"{company.ticker} | " if company and company.ticker else ""
    cik = f"CIK {company.cik} | " if company and company.cik else ""
    pdf.cell(0, 6, _latin(f"{ticker}{cik}Run {run.id[:8]} | Generated {datetime.now(UTC):%d %b %Y}"),
             new_x="LMARGIN", new_y="NEXT")

    _heading(pdf, "Executive summary")
    summary = report.get("summary")
    if not summary:
        # Replay reports carry verified claims and a pattern match, not prose.
        claims = [c.get("text") for c in report.get("claims", []) if c.get("result") == "supported"]
        pattern = (report.get("pattern_match") or {}).get("archetype")
        parts = claims + ([f"Closest failure pattern: {pattern}."] if pattern else [])
        summary = " ".join(parts) or "No verified summary is available for this run yet."
    _body(pdf, summary)

    outcome = db.scalar(select(OutcomeAssessment).where(OutcomeAssessment.run_id == run.id))
    if outcome:
        _heading(pdf, "Outcome assessment")
        _body(pdf, f"{outcome.status.replace('_', ' ').title()}  (confidence: {outcome.confidence})", bold=True)
        _body(pdf, outcome.summary)

    metrics = db.scalars(select(Metric).where(Metric.run_id == run.id).order_by(Metric.metric, Metric.period)).all()
    if metrics:
        _heading(pdf, "Financial signals")
        pdf.set_font("Helvetica", "B", 9)
        pdf.set_fill_color(232, 236, 245)
        widths = (55, 35, 45, 30, 25)
        for label, width in zip(("Metric", "Period", "Value", "Kind", "Evidence"), widths, strict=True):
            pdf.cell(width, 7, label, border=1, fill=True)
        pdf.ln()
        pdf.set_font("Helvetica", "", 9)
        for metric in metrics:
            row = (metric.metric.replace("_", " ").title(), metric.period, _money(metric.value, metric.unit),
                   metric.kind, metric.evidence_id or "-")
            for value, width in zip(row, widths, strict=True):
                pdf.cell(width, 6.5, _latin(value), border=1)
            pdf.ln()

    events = db.scalars(select(Event).where(Event.run_id == run.id).order_by(Event.date)).all()
    if events:
        _heading(pdf, "Timeline of decline")
        for event in events:
            cites = " ".join(f"[{key}]" for key in event.evidence_ids)
            _body(pdf, f"{event.date}  -  {event.category.replace('_', ' ').title()}", size=9, bold=True)
            _body(pdf, f"{event.description} {cites}", size=9)
            pdf.ln(1)

    hypotheses = db.scalars(select(Hypothesis).where(Hypothesis.run_id == run.id)).all()
    if hypotheses:
        _heading(pdf, "Competing explanations")
        for index, item in enumerate(hypotheses, start=1):
            _body(pdf, f"{index}. {item.mechanism}  (confidence: {item.confidence})", size=10, bold=True)
            if item.critic_notes:
                _body(pdf, f"Critic: {item.critic_notes}", size=9)
            pdf.ln(1)

    limitations = report.get("limitations") or ["Public evidence can identify contributors, not prove causation."]
    _heading(pdf, "Limitations")
    for line in limitations if isinstance(limitations, list) else [limitations]:
        _body(pdf, f"- {line}", size=9)

    sources = db.scalars(select(Source).where(Source.run_id == run.id)).all()
    if sources:
        _heading(pdf, "Sources")
        for source in sources:
            _body(pdf, f"- {source.title or source.publisher or 'Source'}: {source.url}", size=8)

    return bytes(pdf.output())
