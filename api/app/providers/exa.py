"""Exa discovery adapter. It remains optional in replay mode and without credentials."""

from __future__ import annotations

import asyncio
import os
from xml.etree import ElementTree
from typing import Any

import httpx

from ..config import Settings
from .base import DiscoveryProvider, ProviderUnavailable
from .cache import RequestCache


class ExaProvider(DiscoveryProvider):
    def __init__(self, settings: Settings, cache: RequestCache) -> None:
        self.settings = settings
        self.cache = cache

    async def search(self, query: str, *, limit: int = 10) -> list[dict[str, Any]]:
        if not self.settings.exa_api_key and os.getenv("RENDER") and self.cache.mode == "live":
            # Public company queries only. Titles are discovery leads, never full article text.
            params = {"q": query, "hl": "en-US", "gl": "US", "ceid": "US:en"}
            async with httpx.AsyncClient(timeout=8) as client:
                response = await client.get("https://news.google.com/rss/search", params=params)
                response.raise_for_status()
            if len(response.content) > 2_000_000 or b"<!ENTITY" in response.content.upper():
                raise ProviderUnavailable("Unexpected news feed.")
            leads = []
            for item in ElementTree.fromstring(response.content).findall("channel/item"):
                title = (item.findtext("title") or "").strip()
                url = item.findtext("link") or ""
                if not title or not url.startswith("https://news.google.com/") or len(url) > 2000:
                    continue
                leads.append({
                    "title": title[:300], "url": url,
                    "author": (item.findtext("source") or "Google News")[:120],
                    "text": "Headline only, unverified, via Google News (" +
                            (item.findtext("pubDate") or "undated") + "): " + title[:400],
                })
                if len(leads) >= limit:
                    break
            if not leads:
                raise ProviderUnavailable("No supplementary reporting found.")
            return leads
        if not self.settings.exa_api_key:
            raise ProviderUnavailable("Exa is not configured. Add EXA_API_KEY to enable live discovery.")

        payload = {"query": query, "numResults": limit, "contents": {"text": True}}

        async def fetch() -> dict[str, Any]:
            for attempt in range(3):
                try:
                    async with httpx.AsyncClient(timeout=30.0) as client:
                        response = await client.post(
                            "https://api.exa.ai/search",
                            headers={"x-api-key": self.settings.exa_api_key},
                            json=payload,
                        )
                    response.raise_for_status()
                    return response.json()
                except httpx.HTTPStatusError as error:
                    raise ProviderUnavailable(f"Exa request failed: {error.response.status_code}") from error
                except httpx.RequestError as error:
                    if attempt == 2:
                        raise ProviderUnavailable("Exa could not be reached after three attempts.") from error
                    await asyncio.sleep(0.25 * (attempt + 1))
            raise ProviderUnavailable("Exa did not return a response.")

        result = await self.cache.get_or_fetch("exa", payload, fetch)
        return list(result.get("results", []))
