from __future__ import annotations

import asyncio
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings
from app.db import Base
from app.models import Claim, Company, ConversationMessage, Evidence, OutcomeAssessment, ResearchRun
from app.providers.base import ProviderError, ProviderResponse
from app.providers.cache import RequestCache
from app.providers.sarvam import SarvamProvider
from app.services.conversation import ConversationService
from app.services.replay import load_replay_case

FIXTURE_DIR = Path(__file__).resolve().parents[2] / "fixtures"


def _session() -> Session:
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, expire_on_commit=False)()


def _completed_wework_run(db: Session) -> ResearchRun:
    company = Company(legal_name="WeWork Inc.", cik="1813756", ticker="WE", status="demo")
    db.add(company)
    db.commit()
    run = ResearchRun(company_id=company.id, state="queued", node_status={})
    db.add(run)
    db.commit()
    assert load_replay_case(db, run, company, FIXTURE_DIR)
    db.refresh(run)
    return run


def _offline_service(db: Session) -> ConversationService:
    # Tests must not inherit a developer's real Sarvam key from `.env`.
    settings = Settings(database_url="sqlite:///:memory:", sarvam_api_key=None)
    return ConversationService(db, settings, SarvamProvider(settings, RequestCache(Path("/tmp"))))


class FixedAnswerProvider:
    """Reasoning double that records the messages it receives."""

    def __init__(self, content: str) -> None:
        self.content = content
        self.calls: list[list[dict[str, str]]] = []

    async def complete(self, messages: list[dict[str, str]], **kwargs: object) -> ProviderResponse:
        del kwargs
        self.calls.append(messages)
        return ProviderResponse(content=self.content, metadata={"model": "sarvam-105b"})


class FailingProvider:
    async def complete(self, messages: list[dict[str, str]], **kwargs: object) -> ProviderResponse:
        del messages, kwargs
        raise ProviderError("Sarvam chat failed: 503")


def test_replay_loader_preserves_receipts_and_removes_unsupported_claims() -> None:
    db = _session()
    run = _completed_wework_run(db)
    assert run.state == "completed"
    keys = {item.evidence_key for item in db.scalars(select(Evidence).where(Evidence.run_id == run.id)).all()}
    supported = db.scalars(select(Claim).where(Claim.run_id == run.id, Claim.result == "supported")).all()
    unsupported = db.scalars(select(Claim).where(Claim.run_id == run.id, Claim.result == "unsupported")).all()
    assert len(keys) >= 15
    assert len(supported) >= 8
    assert all(set(claim.cited_evidence) <= keys for claim in supported)
    assert unsupported
    report = run.final_report
    assert report["verification"]["removed"] == len(unsupported)
    assert report["narrative"]["key_findings"] and report["profile"]["description"]
    assert report["summary"] and report["title"]


def test_offline_analyst_answers_conversationally_with_valid_receipts() -> None:
    db = _session()
    run = _completed_wework_run(db)
    service = _offline_service(db)
    outcome = db.scalar(select(OutcomeAssessment).where(OutcomeAssessment.run_id == run.id))
    assert outcome is not None

    answer = asyncio.run(service.reply(run, conversation_id=None, text="When was the Chapter 11 filing?", language="en"))
    assert answer.engine == "offline"
    assert set(outcome.evidence_ids) <= set(answer.citations)
    assert all(f"[{key}]" in answer.text for key in outcome.evidence_ids)

    keys = {item.evidence_key for item in db.scalars(select(Evidence).where(Evidence.run_id == run.id)).all()}
    for question in ("Hi there", "Why did WeWork fail?", "What happened to cash?", "Show me the timeline", "What lessons can we learn?"):
        reply = asyncio.run(service.reply(run, conversation_id=answer.conversation_id, text=question, language="en"))
        assert reply.text and "cannot confirm" not in reply.text.casefold(), question
        assert set(reply.citations) <= keys

    unknown = asyncio.run(service.reply(run, conversation_id=answer.conversation_id, text="Who will win tomorrow's cricket?", language="en"))
    assert unknown.citations == []


def test_offline_analyst_explains_a_named_receipt() -> None:
    db = _session()
    run = _completed_wework_run(db)
    answer = asyncio.run(_offline_service(db).reply(run, conversation_id=None, text="What does E-002 say?", language="en"))
    assert answer.citations == ["E-002"]


def test_sarvam_reply_is_used_and_unknown_receipts_are_stripped() -> None:
    db = _session()
    run = _completed_wework_run(db)
    settings = Settings(database_url="sqlite:///:memory:", sarvam_api_key="test-key")
    provider = FixedAnswerProvider(
        "WeWork filed for Chapter 11 in November 2023 [E-001]. A made-up source [E-999] adds nothing [context]. "
        "See [the docs](https://example.com)."
    )
    service = ConversationService(db, settings, provider)  # type: ignore[arg-type]

    answer = asyncio.run(service.reply(run, conversation_id=None, text="When did it file?", language="en"))

    assert answer.engine == "sarvam"
    assert answer.citations == ["E-001"]
    assert "E-999" not in answer.text
    assert "[context]" not in answer.text
    assert "[the docs](https://example.com)" in answer.text
    stored = db.get(ConversationMessage, answer.message_id)
    assert stored is not None and stored.provider_metadata["engine"] == "sarvam"
    system_prompt = provider.calls[0][0]["content"]
    assert "RESEARCH RUN" in system_prompt and "[E-001]" in system_prompt


def test_follow_up_questions_send_conversation_history_to_sarvam() -> None:
    db = _session()
    run = _completed_wework_run(db)
    settings = Settings(database_url="sqlite:///:memory:", sarvam_api_key="test-key")
    provider = FixedAnswerProvider("Here is the answer [E-001].")
    service = ConversationService(db, settings, provider)  # type: ignore[arg-type]

    first = asyncio.run(service.reply(run, conversation_id=None, text="Why did it fail?", language="en"))
    asyncio.run(service.reply(run, conversation_id=first.conversation_id, text="Explain that more simply", language="en"))

    follow_up = provider.calls[1]
    assert [message["role"] for message in follow_up] == ["system", "user", "assistant", "user"]
    assert follow_up[1]["content"] == "Why did it fail?"
    assert follow_up[-1]["content"] == "Explain that more simply"


def test_sarvam_failure_falls_back_to_the_offline_analyst() -> None:
    db = _session()
    run = _completed_wework_run(db)
    settings = Settings(database_url="sqlite:///:memory:", sarvam_api_key="test-key")
    service = ConversationService(db, settings, FailingProvider())  # type: ignore[arg-type]

    answer = asyncio.run(service.reply(run, conversation_id=None, text="Why did WeWork fail?", language="en"))

    assert answer.engine == "offline"
    assert answer.citations
    assert answer.notice and "Sarvam" in answer.notice


def test_all_replay_cases_preserve_the_survivor_control() -> None:
    db = _session()
    expected = {
        "1813756": "bankruptcy",
        "886158": "bankruptcy",
        "1861449": "bankruptcy",
        "719739": "bankruptcy",
        "1690820": "distress_without_failure",
    }
    for cik, status in expected.items():
        company = Company(legal_name=f"Fixture {cik}", cik=cik, ticker=f"T{cik[-3:]}", status="demo")
        db.add(company)
        db.commit()
        run = ResearchRun(company_id=company.id, state="queued", node_status={})
        db.add(run)
        db.commit()
        assert load_replay_case(db, run, company, FIXTURE_DIR)
        outcome = db.scalar(select(OutcomeAssessment).where(OutcomeAssessment.run_id == run.id))
        assert outcome is not None
        assert outcome.status == status


class FakeQwen(FixedAnswerProvider):
    configured = True


class FailingQwen(FailingProvider):
    configured = True


def test_qwen_answers_first_when_configured() -> None:
    db = _session()
    run = _completed_wework_run(db)
    settings = Settings(database_url="sqlite:///:memory:", sarvam_api_key="test-key", qwen_model="qwen-3-235b")
    qwen = FakeQwen("WeWork filed because its leases outlasted its members [E-001].")
    service = ConversationService(db, settings, FailingProvider(), qwen)  # type: ignore[arg-type]

    answer = asyncio.run(service.reply(run, conversation_id=None, text="Why did it fail?", language="en"))

    assert answer.engine == "qwen"
    assert answer.citations == ["E-001"]
    assert answer.notice is None
    assert "explain WHY" in qwen.calls[0][0]["content"]


def test_qwen_failure_hands_over_to_sarvam_with_a_notice() -> None:
    db = _session()
    run = _completed_wework_run(db)
    settings = Settings(database_url="sqlite:///:memory:", sarvam_api_key="test-key")
    sarvam = FixedAnswerProvider("Sarvam answer [E-001].")
    service = ConversationService(db, settings, sarvam, FailingQwen())  # type: ignore[arg-type]

    answer = asyncio.run(service.reply(run, conversation_id=None, text="Why did it fail?", language="en"))

    assert answer.engine == "sarvam"
    assert answer.notice and "Qwen3" in answer.notice and "Sarvam answered" in answer.notice
