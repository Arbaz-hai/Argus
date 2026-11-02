"""Company logos by ticker, fetched once and cached on disk.

Logos only identify a company in the interface; they never enter research
evidence. Each ticker is requested from the upstream source at most once: hits
are stored as PNG files and misses as empty markers, so repeat views are local.
"""

from __future__ import annotations

import re
from pathlib import Path

import httpx

from ..config import Settings

TICKER_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9.\-]{0,9}$")
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
MAX_LOGO_BYTES = 512_000


class LogoProvider:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.cache_dir = Path(settings.logo_cache_dir)

    @staticmethod
    def normalize(ticker: str) -> str | None:
        value = ticker.strip().upper()
        return value if TICKER_PATTERN.fullmatch(value) else None

    def _paths(self, ticker: str) -> tuple[Path, Path]:
        safe = ticker.replace(".", "_")
        return self.cache_dir / f"{safe}.png", self.cache_dir / f"{safe}.miss"

    async def get(self, ticker: str) -> bytes | None:
        """Return PNG bytes for the ticker's logo, or None when no logo exists."""

        normalized = self.normalize(ticker)
        if not normalized:
            return None
        hit, miss = self._paths(normalized)
        if hit.exists():
            return hit.read_bytes()
        if miss.exists():
            return None
        url = self.settings.logo_source_url.format(ticker=normalized)
        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
                response = await client.get(url)
        except httpx.HTTPError:
            # A network problem is not a confirmed miss; try again next time.
            return None
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        body = response.content
        if response.status_code != 200 or not body.startswith(PNG_SIGNATURE) or len(body) > MAX_LOGO_BYTES:
            miss.touch()
            return None
        hit.write_bytes(body)
        return body
