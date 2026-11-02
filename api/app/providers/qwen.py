"""Qwen3 chat through any OpenAI-compatible endpoint (Cerebras, Groq, OpenRouter, DashScope, Ollama)."""

from __future__ import annotations

import re
from typing import Any

import httpx

from ..config import Settings
from .base import ConversationProvider, ProviderError, ProviderResponse, ProviderUnavailable

THINK_BLOCK_PATTERN = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)


class QwenProvider(ConversationProvider):
    """Chat-only adapter; Qwen3 is used for conversation, never for research or evidence."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @property
    def api_key(self) -> str | None:
        # Cerebras serves Qwen3 too, so an existing Cerebras key is reused for its endpoint.
        if self.settings.qwen_api_key:
            return self.settings.qwen_api_key
        if "cerebras.ai" in self.settings.qwen_base_url:
            return self.settings.cerebras_api_key
        return None

    @property
    def configured(self) -> bool:
        # A local Ollama endpoint needs no key.
        return bool(self.api_key) or "localhost" in self.settings.qwen_base_url or "127.0.0.1" in self.settings.qwen_base_url

    @staticmethod
    def _clean(content: str | None) -> str:
        text = THINK_BLOCK_PATTERN.sub("", content or "")
        if "</think>" in text:
            text = text.rsplit("</think>", 1)[1]
        return text.strip()

    async def _post(self, payload: dict[str, Any]) -> dict[str, Any]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        url = f"{self.settings.qwen_base_url.rstrip('/')}/chat/completions"
        timeout = httpx.Timeout(self.settings.qwen_timeout_seconds, connect=10.0)
        async with httpx.AsyncClient(timeout=timeout) as client:
            try:
                response = await client.post(url, headers=headers, json=payload)
            except httpx.TransportError as error:
                raise ProviderError(f"Qwen3 chat unreachable: {type(error).__name__}") from error
            try:
                response.raise_for_status()
            except httpx.HTTPStatusError as error:
                raise ProviderError(f"Qwen3 chat failed: {error.response.status_code} {error.response.text[:300]}") from error
            return response.json()

    async def complete(self, messages: list[dict[str, str]], **kwargs: Any) -> ProviderResponse:
        """Ask Qwen3 with bounded reasoning.

        Unbounded thinking can spend the whole token budget before any answer is
        written, so reasoning is capped and a cut-off reply is retried once with
        reasoning off.
        """

        if not self.configured:
            raise ProviderUnavailable("Qwen3 is not configured. Add QWEN_API_KEY to enable it.")
        effort = kwargs.pop("reasoning_effort", self.settings.qwen_reasoning_effort) or None
        base: dict[str, Any] = {
            "model": kwargs.pop("model", self.settings.qwen_model),
            "messages": messages,
            "temperature": kwargs.pop("temperature", self.settings.qwen_temperature),
            "max_tokens": kwargs.pop("max_tokens", self.settings.qwen_max_tokens),
            "stream": False,
            **kwargs,
        }
        attempts = [effort] if effort in {None, "none"} else [effort, "none"]
        last_reason = "empty"
        for attempt in attempts:
            payload = {**base, **({"reasoning_effort": attempt} if attempt else {})}
            result = await self._post(payload)
            choice = (result.get("choices") or [{}])[0]
            content = self._clean((choice.get("message") or {}).get("content"))
            if content:
                return ProviderResponse(
                    content=content,
                    metadata={
                        "usage": result.get("usage", {}),
                        "model": result.get("model", base["model"]),
                        "reasoning_effort": attempt,
                    },
                )
            last_reason = str(choice.get("finish_reason") or "empty")
        raise ProviderError(f"Qwen3 returned an empty response ({last_reason}).")
