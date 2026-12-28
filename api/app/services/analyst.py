"""Offline conversational analyst used when Sarvam is unavailable.

It answers from the run dossier only: it recognises the intent of a question,
assembles the matching records, and attaches the evidence receipts behind each
statement. It never adds outside facts, so its answers stay auditable.
"""

from __future__ import annotations

import re
from collections.abc import Callable

from .dossier import METRIC_LABELS, Dossier, money, tags

EVIDENCE_KEY = re.compile(r"\b[Ee]-?(\d{3,})\b")
GREETING = re.compile(r"^(hi|hello|hey|namaste|hola|good (morning|afternoon|evening)|नमस्ते|हेलो)\b[\s,!.]*")
WORD = re.compile(r"[\wऀ-ॿ]+")
STOPWORDS = {
    "what", "when", "where", "which", "who", "whom", "why", "how", "does", "did", "the", "and", "for", "with",
    "this", "that", "from", "about", "into", "were", "was", "are", "is", "its", "it's", "have", "has", "had",
    "tell", "explain", "show", "give", "please", "company", "could", "would", "should", "their", "there",
    "will", "can", "you", "me", "they", "them", "been", "being", "than", "then", "also", "just", "some", "any",
}


def _has(question: str, *patterns: str) -> bool:
    return any(re.search(pattern, question) for pattern in patterns)


class OfflineAnalyst:
    def __init__(self, dossier: Dossier) -> None:
        self.d = dossier
        self.cited: list[str] = []

    # ----- helpers -------------------------------------------------------
    def _cite(self, keys: list[str] | None) -> str:
        valid = self.d.valid(keys)
        self.cited.extend(valid)
        return f" {tags(valid)}" if valid else ""

    def _metric_trend(self, metric: str) -> str | None:
        series = self.d.metric_series(metric)
        if not series:
            return None
        label = METRIC_LABELS.get(metric, metric)
        points = ", ".join(f"{item.period}: {money(item.value, item.unit)}" for item in series)
        first, last = series[0], series[-1]
        direction = ""
        if len(series) > 1 and first.value:
            change = (last.value - first.value) / abs(first.value)
            word = "rose" if last.value > first.value else "fell"
            direction = f" Overall it {word} {abs(change):.0%} from {first.period} to {last.period}."
        keys = list(dict.fromkeys(item.evidence_id for item in series if item.evidence_id))
        return f"**{label}** — {points}.{direction}{self._cite(keys)}"

    def _events(self, categories: set[str] | None = None, limit: int = 8) -> list[str]:
        rows = [event for event in self.d.events if not categories or event.category in categories]
        return [f"- **{event.date}** — {event.description}{self._cite(event.evidence_ids)}" for event in rows[:limit]]

    def _retrieve(self, question: str, limit: int = 4) -> list[str]:
        words = {word for word in WORD.findall(question.casefold()) if len(word) > 3 and word not in STOPWORDS}
        if not words:
            return []
        candidates: list[tuple[str, list[str]]] = []
        candidates += [(f"{event.date}: {event.description}", event.evidence_ids) for event in self.d.events]
        candidates += [(claim.text, claim.cited_evidence) for claim in self.d.claims]
        candidates += [
            (f"{finding.get('title')}: {finding.get('finding')}", finding.get("evidence_keys", []))
            for finding in self.d.narrative.get("key_findings", [])
        ]
        candidates += [(item.text.split(": ", 1)[-1], [item.key]) for item in self.d.evidence.values()]
        scored = []
        for text, keys in candidates:
            lowered = text.casefold()
            score = sum(1 for word in words if re.search(rf"\b{re.escape(word)}", lowered))
            if score:
                scored.append((score, text, keys))
        scored.sort(key=lambda item: item[0], reverse=True)
        seen: set[str] = set()
        lines: list[str] = []
        for _, text, keys in scored:
            if text in seen:
                continue
            seen.add(text)
            lines.append(f"- {text}{self._cite(keys)}")
            if len(lines) == limit:
                break
        return lines

    # ----- intents -------------------------------------------------------
    def greeting(self) -> str:
        outcome = self.d.outcome.status.replace("_", " ") if self.d.outcome else "an open outcome"
        return (
            f"Hello! I'm the ARGUS research assistant for **{self.d.name.rstrip('.')}**. This run documents {outcome} with "
            f"{len(self.d.evidence)} evidence receipts, {len(self.d.events)} dated events and {len(self.d.hypotheses)} "
            "competing explanations. Ask me why it failed, what the cash or revenue trend was, when key events "
            "happened, which warning signs appeared first, or what a specific receipt such as E-001 says."
        )

    def capabilities(self) -> str:
        return (
            "I can explain anything recorded in this research run:\n"
            "- **Why it failed** — the competing explanations, their evidence and confidence\n"
            "- **Timeline** — dated events from founding to outcome\n"
            "- **Financials** — revenue, net income (loss), cash and operating cash flow\n"
            "- **Warning signs and turning points**\n"
            "- **People and governance** — leadership changes\n"
            "- **Lessons, comparable cases and limitations**\n"
            "- **Any evidence receipt** — e.g. \"What does E-004 say?\"\n"
            "Every factual statement carries its receipt so you can open the source."
        )

    def summary(self) -> str:
        narrative = self.d.narrative
        parts: list[str] = []
        if narrative.get("executive_summary"):
            first = narrative["executive_summary"].split("\n\n")[0]
            keys = [key for finding in narrative.get("key_findings", [])[:2] for key in finding.get("evidence_keys", [])]
            parts.append(first + self._cite(keys))
        elif self.d.outcome:
            parts.append(self.d.outcome.summary + self._cite(self.d.outcome.evidence_ids))
        findings = narrative.get("key_findings", [])[:4]
        if findings:
            parts.append("**Key findings:**")
            parts += [f"- **{item.get('title')}** — {item.get('finding')}{self._cite(item.get('evidence_keys'))}" for item in findings]
        return "\n".join(parts)

    def why(self) -> str:
        parts: list[str] = []
        assessment = self.d.narrative.get("root_cause_assessment")
        if assessment:
            keys = [key for item in self.d.hypotheses for key in item.get("supports", [])[:1]]
            parts.append(assessment + self._cite(keys))
        if self.d.hypotheses:
            parts.append("**Competing explanations (contributors, not a single proven cause):**")
            for index, item in enumerate(self.d.hypotheses, start=1):
                title = item.get("title") or f"Explanation {index}"
                parts.append(
                    f"{index}. **{title}** ({item.get('confidence', 'unrated')} confidence) — {item.get('mechanism')}"
                    f"{self._cite(item.get('supports'))}"
                )
        if not parts:
            return self.unknown()
        parts.append("The public record supports these as contributors; it does not prove any one of them was the sole cause.")
        return "\n".join(parts)

    def outcome(self) -> str:
        if not self.d.outcome:
            return self.unknown()
        text = f"**Outcome: {self.d.outcome.status.replace('_', ' ')}.** {self.d.outcome.summary}{self._cite(self.d.outcome.evidence_ids)}"
        final = self._events({"bankruptcy", "delisting", "asset_sale", "emergence", "recovery", "regulatory"}, limit=5)
        return text + ("\n\nRelated events:\n" + "\n".join(final) if final else "")

    def timeline(self) -> str:
        if not self.d.events:
            return self.unknown()
        lines = self._events(limit=20)
        return f"Here is the verified timeline for {self.d.name} ({len(self.d.events)} events):\n" + "\n".join(lines)

    def financials(self, metrics: list[str]) -> str:
        lines = [line for metric in metrics if (line := self._metric_trend(metric))]
        if not lines:
            return "This run has no verified values for that metric yet."
        turning = [
            f"- {item.period} {METRIC_LABELS.get(item.metric, item.metric)} ({item.size:+.0%}): {item.explanation}{self._cite(item.evidence_ids)}"
            for item in self.d.inflections
            if item.metric in metrics
        ]
        return "\n".join(lines) + ("\n\n**Turning points:**\n" + "\n".join(turning) if turning else "")

    def warnings(self) -> str:
        signs = self.d.narrative.get("warning_signs", [])
        if signs:
            lines = [f"- **{item.get('first_seen')}** — {item.get('signal')}{self._cite(item.get('evidence_keys'))}" for item in signs]
            return "Warning signs in the record, in the order they first appeared:\n" + "\n".join(lines)
        lines = self._events({"financial_warning", "going_concern", "layoffs", "debt", "restructuring"})
        return ("Warning signs in the record:\n" + "\n".join(lines)) if lines else self.unknown()

    def people(self) -> str:
        people = self.d.profile.get("key_people", [])
        parts: list[str] = []
        if people:
            parts.append("**Key people:**")
            parts += [f"- {item.get('name')} — {item.get('role')} ({item.get('period', 'dates not recorded')})" for item in people]
        changes = self._events({"leadership_change", "governance"})
        if changes:
            parts.append("**Leadership and governance events:**")
            parts += changes
        return "\n".join(parts) if parts else self.unknown()

    def profile(self) -> str:
        profile = self.d.profile
        if not profile:
            return self.summary()
        facts = [
            f"- **{label}:** {profile[key]}"
            for key, label in (
                ("industry", "Industry"), ("founded", "Founded"), ("founders", "Founders"),
                ("headquarters", "Headquarters"), ("exchange", "Listing"), ("peak_valuation", "Peak valuation"),
                ("business_model", "Business model"),
            )
            if profile.get(key)
        ]
        description = profile.get("description", "").split("\n\n")[0]
        return f"**{self.d.name}** — {description}\n" + "\n".join(facts)

    def hypotheses_detail(self) -> str:
        if not self.d.hypotheses:
            return self.unknown()
        parts = []
        for index, item in enumerate(self.d.hypotheses, start=1):
            title = item.get("title") or f"Explanation {index}"
            parts.append(f"**{index}. {title}** — {item.get('confidence', 'unrated')} confidence")
            parts.append(f"{item.get('mechanism')}{self._cite(item.get('supports'))}")
            for note in item.get("support_notes", [])[:2]:
                parts.append(f"- For: {note.get('text')}{self._cite(note.get('evidence_keys'))}")
            for note in item.get("contradict_notes", [])[:2]:
                parts.append(f"- Against: {note.get('text')}{self._cite(note.get('evidence_keys'))}")
            if item.get("missing"):
                parts.append(f"- Still unknown: {'; '.join(item['missing'])}")
        return "\n".join(parts)

    def lessons(self) -> str:
        lessons = self.d.narrative.get("lessons", [])
        if not lessons:
            return self.unknown()
        return "Lessons drawn from this case (analytical takeaways, not proven facts):\n" + "\n".join(f"- {item}" for item in lessons)

    def comparison(self) -> str:
        pattern = self.d.pattern
        if not pattern:
            return self.unknown()
        parts = [f"The closest failure archetype is **{pattern.get('archetype')}** (similarity {float(pattern.get('score') or 0):.0%}). {pattern.get('description', '')}"]
        for case in pattern.get("similar_cases", []):
            parts.append(f"- **{case.get('name')}** — similar: {case.get('similarity')}; different: {case.get('difference')}")
        parts.append("Comparable cases are context from the knowledge base, not evidence about this company.")
        return "\n".join(parts)

    def limitations(self) -> str:
        items = self.d.narrative.get("limitations") or ["Public records identify contributors; they cannot prove a single cause."]
        return "Limits of this analysis:\n" + "\n".join(f"- {item}" for item in items)

    def evidence(self, keys: list[str]) -> str:
        lines = []
        for key in keys:
            item = self.d.evidence.get(key)
            if not item:
                lines.append(f"- {key} is not part of this research run.")
                continue
            self.cited.append(key)
            lines.append(f"**{key}** — {item.title} ({item.publisher}, {item.published_at}):\n{item.text} [{key}]")
        return "\n\n".join(lines)

    def unknown(self) -> str:
        return "I cannot confirm that from the verified evidence in this analysis."

    # ----- routing -------------------------------------------------------
    def answer(self, question: str) -> tuple[str, list[str]]:
        self.cited = []
        if not self.d.completed:
            return (
                (f"This research run is currently {self.d.run.state}. I can report its progress, but I cannot make "
                "evidence-backed findings until verification finishes."),
                [],
            )
        q = question.casefold().strip()
        keys = [f"E-{number}" for number in EVIDENCE_KEY.findall(question)]
        # Answer the question inside "hi, why did it fail?" rather than only greeting back.
        remainder = GREETING.sub("", q).strip(" ,.!?")
        is_greeting = remainder != q.strip(" ,.!?") and len(remainder.split()) < 3
        routes: list[tuple[bool, Callable[[], str]]] = [
            (bool(keys), lambda: self.evidence(keys)),
            (is_greeting, self.greeting),
            (_has(q, r"what can you|help me|how (do|can) i use|what should i ask", r"क्या कर सकते"), self.capabilities),
            (_has(q, r"lesson|learn|takeaway|avoid|prevent|could have", r"सबक|सीख"), self.lessons),
            (_has(q, r"warning|red flag|early sign|signal", r"चेतावनी|संकेत"), self.warnings),
            (_has(q, r"compar|similar|archetype|pattern|like other", r"तुलना"), self.comparison),
            (_has(q, r"limit|caveat|uncertain|reliab|trust|confiden"), self.limitations),
            (_has(q, r"hypothes|explanation|evidence (for|against)|counter"), self.hypotheses_detail),
            (_has(q, r"why|cause|reason|root|fail|collapse|went wrong|downfall", r"क्यों|कारण|असफल|डूब"), self.why),
            (_has(q, r"ceo|founder|leader|management|board|governance|who ran|executive|people", r"संस्थापक|प्रबंधन"), self.people),
            (_has(q, r"cash|liquidity|burn|runway|money", r"पैसा|कैश|नकद"), lambda: self.financials(["cash", "operating_cash_flow"])),
            (_has(q, r"revenue|sales|growth|income|top.?line", r"राजस्व|बिक्री"), lambda: self.financials(["revenue", "net_loss"])),
            (_has(q, r"loss|profit|earning|margin", r"घाटा|मुनाफा"), lambda: self.financials(["net_loss", "revenue"])),
            (_has(q, r"debt|deposit|leverage|borrow|interest|bond|note"), lambda: self.financials(["total_debt", "total_deposits", "cash"])),
            (_has(q, r"financ|number|metric|figure"), lambda: self.financials(list(METRIC_LABELS))),
            (_has(q, r"bankrupt|chapter 11|outcome|happen|end|delist|receiver|fdic|emerge", r"दिवालिया|नतीजा"), self.outcome),
            (_has(q, r"timeline|when|date|history|chronolog|sequence|year", r"कब|समयरेखा"), self.timeline),
            (_has(q, r"who is|what is|what was|about|profile|business model|overview|describe|industry", r"कंपनी"), self.profile),
            (_has(q, r"summar|tl;?dr|brief|key finding|report|main point", r"सारांश"), self.summary),
        ]
        for matched, handler in routes:
            if matched:
                text = handler()
                return text, list(dict.fromkeys(self.cited))
        retrieved = self._retrieve(question)
        if retrieved:
            text = "Here is what the verified record says that relates to your question:\n" + "\n".join(retrieved)
            return text, list(dict.fromkeys(self.cited))
        return self.unknown(), []
