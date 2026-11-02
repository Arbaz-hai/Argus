"""Contract tests for the raw Sarvam model adapter.

These tests use a local HTTP double: they prove the payload we send to Sarvam
matches the documented model endpoints without requiring a key or real audio.
"""

from __future__ import annotations

import asyncio
import base64
from pathlib import Path
from typing import ClassVar, Self
from unittest.mock import patch

import httpx

from app.config import Settings
from app.providers.base import ProviderError
from app.providers.cache import RequestCache
from app.providers.sarvam import SarvamProvider


class RecordingAsyncClient:
    """Minimal async ``httpx.AsyncClient`` replacement used by adapter tests."""

    calls: ClassVar[list[tuple[str, dict[str, object]]]] = []

    def __init__(self, *args: object, **kwargs: object) -> None:
        del args, kwargs

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *args: object) -> None:
        del args

    async def post(self, url: str, **kwargs: object) -> httpx.Response:
        self.calls.append((url, dict(kwargs)))
        request = httpx.Request("POST", url)
        if url.endswith("/speech-to-text"):
            return httpx.Response(
                200,
                request=request,
                json={"transcript": "नमस्ते WeWork", "language_code": "hi-IN"},
            )
        return httpx.Response(
            200,
            request=request,
            json={"audios": [base64.b64encode(b"RIFFdemo").decode()]},
        )


def _provider(tmp_path: Path) -> SarvamProvider:
    settings = Settings(
        database_url="sqlite:///:memory:",
        demo_mode="live",
        sarvam_api_key="test-key",
        sarvam_stt_model="saaras:v4",
        sarvam_tts_model="bulbul:v4-flash",
        sarvam_tts_speaker=None,
    )
    return SarvamProvider(settings, RequestCache(tmp_path))


def test_sarvam_voice_payloads_use_current_saaras_and_bulbul_contracts(tmp_path: Path) -> None:
    RecordingAsyncClient.calls = []
    provider = _provider(tmp_path)

    with patch("app.providers.sarvam.httpx.AsyncClient", RecordingAsyncClient):
        transcript = asyncio.run(provider.transcribe(b"fake wav", filename="question.wav"))
        audio, media_type = asyncio.run(provider.synthesize("Verified answer [E-001]", language="hi"))

    stt_url, stt_request = RecordingAsyncClient.calls[0]
    assert stt_url.endswith("/speech-to-text")
    assert stt_request["data"] == {
        "model": "saaras:v4",
        "mode": "transcribe",
        "language_code": "auto",
    }
    assert stt_request["files"] == {"file": ("question.wav", b"fake wav", "audio/wav")}
    assert transcript == {"text": "नमस्ते WeWork", "language": "hi-IN"}

    tts_url, tts_request = RecordingAsyncClient.calls[1]
    assert tts_url.endswith("/text-to-speech")
    assert tts_request["json"] == {
        "text": "Verified answer [E-001]",
        "language_code": "hi-IN",
        "model": "bulbul:v4-flash",
        "output_audio_codec": "wav",
        "speech_sample_rate": 16_000,
    }
    assert audio == b"RIFFdemo"
    assert media_type == "audio/wav"


class ChatClient(RecordingAsyncClient):
    """Returns queued chat responses so retry behaviour can be asserted."""

    responses: ClassVar[list[dict[str, object]]] = []

    async def post(self, url: str, **kwargs: object) -> httpx.Response:
        self.calls.append((url, dict(kwargs)))
        return httpx.Response(200, request=httpx.Request("POST", url), json=self.responses.pop(0))


def _chat_provider(tmp_path: Path, mode: str) -> SarvamProvider:
    settings = Settings(database_url="sqlite:///:memory:", demo_mode=mode, sarvam_api_key="test-key")
    return SarvamProvider(settings, RequestCache(tmp_path, mode))


def test_sarvam_chat_calls_live_even_in_replay_mode(tmp_path: Path) -> None:
    ChatClient.calls = []
    ChatClient.responses = [{"choices": [{"message": {"content": "Answer [E-001]"}, "finish_reason": "stop"}], "model": "sarvam-105b"}]
    provider = _chat_provider(tmp_path, "replay")

    with patch("app.providers.sarvam.httpx.AsyncClient", ChatClient):
        result = asyncio.run(provider.complete([{"role": "user", "content": "hi"}]))

    url, request = ChatClient.calls[0]
    assert url.endswith("/v1/chat/completions")
    assert request["headers"]["api-subscription-key"] == "test-key"
    assert request["headers"]["Authorization"] == "Bearer test-key"
    assert request["json"]["model"] == "sarvam-105b"
    assert request["json"]["reasoning_effort"] is None
    assert request["json"]["max_tokens"] >= 1024
    assert result.content == "Answer [E-001]"


def test_sarvam_chat_retries_without_reasoning_when_thinking_exhausts_tokens(tmp_path: Path) -> None:
    ChatClient.calls = []
    ChatClient.responses = [
        {"choices": [{"message": {"content": None, "reasoning_content": "long thoughts"}, "finish_reason": "length"}]},
        {"choices": [{"message": {"content": "<think>hidden</think>Final answer"}, "finish_reason": "stop"}]},
    ]
    provider = _chat_provider(tmp_path, "live")

    with patch("app.providers.sarvam.httpx.AsyncClient", ChatClient):
        result = asyncio.run(provider.complete([{"role": "user", "content": "hi"}], reasoning_effort="low"))

    assert len(ChatClient.calls) == 2
    assert ChatClient.calls[0][1]["json"]["reasoning_effort"] == "low"
    assert ChatClient.calls[1][1]["json"]["reasoning_effort"] is None
    assert result.content == "Final answer"


class TimeoutClient(RecordingAsyncClient):
    async def post(self, url: str, **kwargs: object) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=httpx.Request("POST", url))


def test_sarvam_chat_timeout_becomes_a_provider_error(tmp_path: Path) -> None:
    """A timeout must trigger the offline fallback instead of an HTTP 500."""

    provider = _chat_provider(tmp_path, "live")
    with patch("app.providers.sarvam.httpx.AsyncClient", TimeoutClient):
        try:
            asyncio.run(provider.complete([{"role": "user", "content": "hi"}]))
        except ProviderError as error:
            assert "unreachable" in str(error)
        else:
            raise AssertionError("expected ProviderError")


def test_qwen_uses_openai_compatible_request_and_strips_thinking(tmp_path: Path) -> None:
    from app.providers.qwen import QwenProvider

    ChatClient.calls = []
    ChatClient.responses = [{"choices": [{"message": {"content": "<think>plan</think>Because leases outlasted members."}}], "model": "qwen-3-235b"}]
    settings = Settings(database_url="sqlite:///:memory:", qwen_api_key="qwen-key", qwen_base_url="https://api.example.com/v1", qwen_model="qwen3-test")
    with patch("app.providers.qwen.httpx.AsyncClient", ChatClient):
        result = asyncio.run(QwenProvider(settings).complete([{"role": "user", "content": "why?"}]))

    url, request = ChatClient.calls[0]
    assert url == "https://api.example.com/v1/chat/completions"
    assert request["headers"]["Authorization"] == "Bearer qwen-key"
    assert request["json"]["model"] == "qwen3-test"
    assert result.content == "Because leases outlasted members."


def test_qwen_caps_reasoning_and_retries_when_thinking_exhausts_tokens(tmp_path: Path) -> None:
    from app.providers.qwen import QwenProvider

    ChatClient.calls = []
    ChatClient.responses = [
        {"choices": [{"message": {"content": "", "reasoning": "very long thoughts"}, "finish_reason": "length"}]},
        {"choices": [{"message": {"content": "Answer without thinking."}, "finish_reason": "stop"}]},
    ]
    settings = Settings(database_url="sqlite:///:memory:", qwen_api_key="qwen-key", qwen_base_url="https://api.example.com/v1")
    with patch("app.providers.qwen.httpx.AsyncClient", ChatClient):
        result = asyncio.run(QwenProvider(settings).complete([{"role": "user", "content": "why?"}]))

    assert [call[1]["json"]["reasoning_effort"] for call in ChatClient.calls] == ["low", "none"]
    assert result.content == "Answer without thinking."
