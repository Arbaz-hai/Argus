"""SEC EDGAR adapter with descriptive User-Agent and replay support."""

from __future__ import annotations

from typing import Any

import httpx

from ..config import Settings
from .base import DiscoveryProvider, ProviderError
from .cache import RequestCache

DEMO_COMPANIES: tuple[dict[str, str], ...] = (
    {"legal_name": "WeWork Inc.", "cik": "1533523", "ticker": "WE"},
    {"legal_name": "Bed Bath & Beyond Inc.", "cik": "886158", "ticker": "BBBY"},
    {"legal_name": "Bird Global, Inc.", "cik": "1577967", "ticker": "BRDS"},
    {"legal_name": "Carvana Co.", "cik": "1690820", "ticker": "CVNA"},
    {"legal_name": "Peloton Interactive, Inc.", "cik": "1639825", "ticker": "PTON"},
)


class SecProvider(DiscoveryProvider):
    def __init__(self, settings: Settings, cache: RequestCache) -> None:
        self.settings = settings
        self.cache = cache

    @property
    def headers(self) -> dict[str, str]:
        return {"User-Agent": self.settings.sec_user_agent, "Accept-Encoding": "gzip, deflate"}

    async def _get_json(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        async def fetch() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=30.0, headers=self.headers) as client:
                response = await client.get(f"{self.settings.sec_base_url.rstrip('/')}{path}")
                try:
                    response.raise_for_status()
                except httpx.HTTPStatusError as error:
                    raise ProviderError(f"SEC request failed: {error.response.status_code}") from error
                return response.json()

        return await self.cache.get_or_fetch("sec", {"path": path, **payload}, fetch)

    async def search(self, query: str, *, limit: int = 10) -> list[dict[str, Any]]:
        normalized = query.casefold().strip()
        return [
            company
            for company in DEMO_COMPANIES
            if normalized in company["legal_name"].casefold()
            or normalized in company["ticker"].casefold()
            or normalized in company["cik"]
        ][:limit]

    async def submissions(self, cik: str) -> dict[str, Any]:
        return await self._get_json(f"/submissions/CIK{int(cik):010d}.json", {"cik": cik})

    async def company_facts(self, cik: str) -> dict[str, Any]:
        return await self._get_json(f"/api/xbrl/companyfacts/CIK{int(cik):010d}.json", {"cik": cik})
