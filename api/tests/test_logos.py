from __future__ import annotations

import asyncio
from pathlib import Path
from typing import ClassVar, Self
from unittest.mock import patch

import httpx

from app.config import Settings
from app.providers.logos import PNG_SIGNATURE, LogoProvider

PNG = PNG_SIGNATURE + b"fake-image-body"


class FakeClient:
    """Counts upstream requests and answers from a ticker -> (status, body) table."""

    calls: ClassVar[list[str]] = []
    table: ClassVar[dict[str, tuple[int, bytes]]] = {}

    def __init__(self, *args: object, **kwargs: object) -> None:
        del args, kwargs

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *args: object) -> None:
        del args

    async def get(self, url: str) -> httpx.Response:
        self.calls.append(url)
        ticker = url.rsplit("/", 1)[-1].removesuffix(".png")
        status, body = self.table.get(ticker, (404, b"Symbol Image not found"))
        return httpx.Response(status, content=body, request=httpx.Request("GET", url))


def _provider(tmp_path: Path) -> LogoProvider:
    settings = Settings(
        database_url="sqlite:///:memory:",
        logo_cache_dir=tmp_path / "logos",
        logo_source_url="https://logos.example/{ticker}.png",
    )
    return LogoProvider(settings)


def test_logo_is_fetched_once_then_served_from_cache(tmp_path: Path) -> None:
    FakeClient.calls, FakeClient.table = [], {"TSLA": (200, PNG)}
    provider = _provider(tmp_path)
    with patch("app.providers.logos.httpx.AsyncClient", FakeClient):
        first = asyncio.run(provider.get("tsla"))
        second = asyncio.run(provider.get("TSLA"))
    assert first == second == PNG
    assert FakeClient.calls == ["https://logos.example/TSLA.png"]


def test_missing_logo_is_remembered_and_not_requested_again(tmp_path: Path) -> None:
    FakeClient.calls, FakeClient.table = [], {}
    provider = _provider(tmp_path)
    with patch("app.providers.logos.httpx.AsyncClient", FakeClient):
        assert asyncio.run(provider.get("BBBYQ")) is None
        assert asyncio.run(provider.get("BBBYQ")) is None
    assert len(FakeClient.calls) == 1


def test_non_image_responses_and_unsafe_tickers_are_rejected(tmp_path: Path) -> None:
    FakeClient.calls, FakeClient.table = [], {"HTML": (200, b"<html>not a logo</html>")}
    provider = _provider(tmp_path)
    with patch("app.providers.logos.httpx.AsyncClient", FakeClient):
        assert asyncio.run(provider.get("HTML")) is None
        assert asyncio.run(provider.get("../etc/passwd")) is None
    assert FakeClient.calls == ["https://logos.example/HTML.png"]
