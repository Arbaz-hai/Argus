import { useEffect, useState } from "react";
import { apiBase } from "../lib/api";
import { fallbackMonogram, findLogo } from "../lib/logos";

interface Props {
  name: string;
  cik?: string;
  /** Lets companies outside the bundled set (e.g. a live SEC search) load a logo from the API. */
  ticker?: string;
  /** Tile height in pixels; wordmarks get a wider tile. */
  size?: number;
  className?: string;
}

/**
 * A company's logo: the bundled file when one exists, otherwise the API's
 * ticker lookup, otherwise a coloured monogram tile.
 */
export default function CompanyLogo({ name, cik, ticker, size = 40, className = "" }: Props) {
  const logo = findLogo(name, cik);
  const remoteSrc = !logo && ticker && /^[A-Za-z0-9.\-]{1,10}$/.test(ticker) ? `${apiBase}/api/companies/logo/${encodeURIComponent(ticker.toUpperCase())}` : undefined;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [name, cik, ticker]);
  const radius = Math.max(6, size * 0.24);

  if (logo && !failed) {
    const width = logo.kind === "wordmark" ? Math.round(size * 2) : size;
    return <span className={`company-logo has-logo ${logo.kind} ${className}`} style={{ width, height: size, borderRadius: radius, ...(logo.tileBg ? { background: logo.tileBg } : {}) }}>
      <img src={logo.src} alt={`${name} logo`} onError={() => setFailed(true)} />
    </span>;
  }
  if (remoteSrc && !failed) {
    return <span className={`company-logo has-logo remote ${className}`} style={{ width: size, height: size, borderRadius: radius }}>
      <img src={remoteSrc} alt={`${name} logo`} loading="lazy" onError={() => setFailed(true)} />
    </span>;
  }
  const tile = logo ?? fallbackMonogram(name, cik ?? name);
  return <span
    className={`company-logo monogram ${className}`}
    style={{ width: size, height: size, borderRadius: radius, background: `linear-gradient(135deg, ${tile.from}, ${tile.to})`, color: tile.ink ?? "#fff", fontSize: size * (tile.monogram.length > 2 ? 0.26 : 0.36) }}
    aria-hidden
  >{tile.monogram}</span>;
}
