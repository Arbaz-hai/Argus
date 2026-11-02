"""Sarvam raw-model adapter for grounded conversation and transient speech processing."""

from __future__ import annotations

import base64
import re
from typing import Any

import httpx

from ..config import Settings
from .base import (
    ConversationProvider,
    ProviderError,
    ProviderResponse,
    ProviderUnavailable,
    SpeechToTextProvider,
    TextToSpeechProvider,
)
from .cache import RequestCache

THINK_BLOCK_PATTERN = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)


class SarvamProvider(ConversationProvider, SpeechToTextProvider, TextToSpeechProvider):
    """Use Sarvam's model APIs, not managed Voice Agents, to retain evidence controls.

    Audio is deliberately not passed through ``RequestCache``: user recordings and
    generated reply audio are transient by product policy.
    """

    def __init__(self, settings: Settings, cache: RequestCache) -> None:
        self.settings = settings
        self.cache = cache

    @property
    def _headers(self) -> dict[str, str]:
        if not self.settings.sarvam_api_key:
            raise ProviderUnavailable("Sarvam is not configured. Add SARVAM_API_KEY to enable the Sarvam assistant.")
        # Sarvam documents ``api-subscription-key``; the Bearer form keeps
        # OpenAI-compatible gateways working with the same key.
        return {
            "api-subscription-key": self.settings.sarvam_api_key,
            "Authorization": f"Bearer {self.settings.sarvam_api_key}",
        }

    @staticmethod
    def _clean_content(content: str | None) -> str:
        """Drop any inline reasoning trace so only the final answer reaches users."""

        text = THINK_BLOCK_PATTERN.sub("", content or "")
        if "</think>" in text:
            text = text.rsplit("</think>", 1)[1]
        return text.strip()

    def _chat_payload(self, messages: list[dict[str, str]], reasoning_effort: str | None, **kwargs: Any) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": kwargs.pop("model", self.settings.sarvam_chat_model),
            "messages": messages,
            "stream": False,
            "temperature": kwargs.pop("temperature", self.settings.sarvam_chat_temperature),
            "max_tokens": kwargs.pop("max_tokens", self.settings.sarvam_chat_max_tokens),
            **kwargs,
        }
        # Sarvam disables thinking with an explicit null; omit unknown values.
        if reasoning_effort in {"low", "medium", "high", "max"}:
            payload["reasoning_effort"] = reasoning_effort
        elif reasoning_effort in {None, "", "none", "off"}:
            payload["reasoning_effort"] = None
        return payload

    async def _post_chat(self, payload: dict[str, Any]) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=httpx.Timeout(self.settings.sarvam_chat_timeout_seconds, connect=10.0)) as client:
            try:
                response = await client.post(
                    f"{self.settings.sarvam_base_url.rstrip('/')}/v1/chat/completions",
                    headers={**self._headers, "Content-Type": "application/json"},
                    json=payload,
                )
            except httpx.TransportError as error:
                # Timeouts and network failures must reach the offline fallback, not a 500.
                raise ProviderError(f"Sarvam chat unreachable: {type(error).__name__}") from error
            try:
                response.raise_for_status()
            except httpx.HTTPStatusError as error:
                detail = error.response.text[:300]
                raise ProviderError(f"Sarvam chat failed: {error.response.status_code} {detail}") from error
            return response.json()

    async def complete(self, messages: list[dict[str, str]], **kwargs: Any) -> ProviderResponse:
        """Call Sarvam chat live, even in replay mode.

        Replay mode freezes research evidence, not conversation: each question and
        its history are unique, so chat is never served from the request cache.
        Reasoning tokens share the ``max_tokens`` budget, so an answer cut off
        during thinking is retried once with reasoning disabled.
        """

        reasoning_effort = kwargs.pop("reasoning_effort", self.settings.sarvam_reasoning_effort)
        attempts = [reasoning_effort] if reasoning_effort in {None, "", "none", "off"} else [reasoning_effort, None]
        last_reason = "empty"
        for effort in attempts:
            result = await self._post_chat(self._chat_payload(messages, effort, **dict(kwargs)))
            choice = (result.get("choices") or [{}])[0]
            message = choice.get("message") or {}
            content = self._clean_content(message.get("content"))
            if content:
                return ProviderResponse(
                    content=content,
                    metadata={
                        "usage": result.get("usage", {}),
                        "model": result.get("model", self.settings.sarvam_chat_model),
                        "finish_reason": choice.get("finish_reason"),
                        "reasoning_effort": effort,
                    },
                )
            last_reason = str(choice.get("finish_reason") or "empty")
        raise ProviderError(f"Sarvam returned an empty chat response ({last_reason}).")

    async def transcribe(self, audio: bytes, *, filename: str, language: str = "auto") -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=60.0) as client:
            try:
                response = await client.post(
                    f"{self.settings.sarvam_base_url.rstrip('/')}/speech-to-text",
                    headers=self._headers,
                    data={
                        "model": self.settings.sarvam_stt_model,
                        "mode": "transcribe",
                        # Let Saaras identify English, Hindi, or a mixed-language turn.
                        "language_code": language or "auto",
                    },
                    files={"file": (filename, audio, "audio/wav")},
                )
            except httpx.TransportError as error:
                raise ProviderError(f"Sarvam transcription unreachable: {type(error).__name__}") from error
            try:
                response.raise_for_status()
            except httpx.HTTPStatusError as error:
                raise ProviderError(f"Sarvam transcription failed: {error.response.status_code}") from error
            result = response.json()
        text = result.get("transcript") or result.get("text")
        if not text:
            raise ProviderError("Sarvam returned no transcript.")
        return {"text": text, "language": result.get("language_code") or language}

    async def synthesize(self, text: str, *, language: str) -> tuple[bytes, str]:
        language_code = {"en": "en-IN", "hi": "hi-IN"}.get(language, "hi-IN")
        payload: dict[str, Any] = {
            # This is Sarvam's REST TTS schema for Bulbul v4 Flash.
            "text": text[:2500],
            "language_code": language_code,
            "model": self.settings.sarvam_tts_model,
            "output_audio_codec": "wav",
            "speech_sample_rate": 16_000,
        }
        if self.settings.sarvam_tts_speaker:
            payload["speaker"] = self.settings.sarvam_tts_speaker
        async with httpx.AsyncClient(timeout=60.0) as client:
            try:
                response = await client.post(
                    f"{self.settings.sarvam_base_url.rstrip('/')}/text-to-speech",
                    headers={**self._headers, "Content-Type": "application/json"},
                    json=payload,
                )
            except httpx.TransportError as error:
                raise ProviderError(f"Sarvam speech synthesis unreachable: {type(error).__name__}") from error
            try:
                response.raise_for_status()
            except httpx.HTTPStatusError as error:
                raise ProviderError(f"Sarvam speech synthesis failed: {error.response.status_code}") from error
            result = response.json()
        audio_value = (result.get("audios") or result.get("audio") or [None])[0]
        if not audio_value:
            raise ProviderError("Sarvam returned no speech audio.")
        if isinstance(audio_value, str) and audio_value.startswith("data:"):
            mime_type, encoded = audio_value.split(",", 1)
            return base64.b64decode(encoded), mime_type.split(";", 1)[0].removeprefix("data:")
        if isinstance(audio_value, str):
            return base64.b64decode(audio_value), "audio/wav"
        raise ProviderError("Sarvam returned speech in an unsupported format.")
