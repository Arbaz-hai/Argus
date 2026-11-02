/**
 * Logos for every company in the dataset: the five researched cases and the
 * knowledge-base comparables. Files live in /public/logos (see CREDITS.md there).
 * Logos only identify a company; they are never evidence.
 */

export interface LogoEntry {
  src: string;
  /** "icon" fills a square tile; "wordmark" sits on a wider white tile. */
  kind: "icon" | "wordmark";
  monogram: string;
  from: string;
  to: string;
  ink?: string;
  /** Tile colour behind the logo when it is drawn for a dark background (default white). */
  tileBg?: string;
  /** Lower-case name fragments used to match comparable cases by name. */
  names: string[];
  cik?: string;
}

const LOGOS: LogoEntry[] = [
  { cik: "1813756", names: ["wework", "we company"], src: "/logos/wework.png", kind: "icon", monogram: "We", from: "#1b1b1f", to: "#3a3a44" },
  { cik: "886158", names: ["bed bath"], src: "/logos/bed-bath-beyond.svg", kind: "wordmark", monogram: "BB", from: "#0b3a75", to: "#1d6fd1" },
  { cik: "1861449", names: ["bird global", "bird rides"], src: "/logos/bird.png", kind: "icon", monogram: "Bd", from: "#0d0d0d", to: "#26c6a2" },
  { cik: "719739", names: ["svb", "silicon valley bank"], src: "/logos/svb.svg", kind: "wordmark", monogram: "SVB", from: "#003e7e", to: "#0a8fd8" },
  { cik: "1690820", names: ["carvana"], src: "/logos/carvana.png", kind: "icon", monogram: "Cv", from: "#00aed9", to: "#ffcf2e", ink: "#05233a" },
  { cik: "1639825", names: ["peloton"], src: "/logos/peloton.png", kind: "icon", monogram: "P", from: "#111", to: "#d6203a" },
  { names: ["sears"], src: "/logos/sears.svg", kind: "wordmark", monogram: "S", from: "#0a3d91", to: "#2a6fd6" },
  { names: ["toys r us", "toys \"r\" us", "toys“r”us"], src: "/logos/toys-r-us.svg", kind: "wordmark", monogram: "TR", from: "#0b4aa2", to: "#f5a623" },
  { names: ["wirecard"], src: "/logos/wirecard.svg", kind: "wordmark", monogram: "W", from: "#0b2e59", to: "#1f6fbf" },
  { names: ["ftx"], src: "/logos/ftx.svg", kind: "wordmark", monogram: "FTX", from: "#0a1630", to: "#5fcade" },
  { names: ["theranos"], src: "/logos/theranos.svg", kind: "wordmark", monogram: "T", from: "#33475b", to: "#7aa0c4" },
  { names: ["luckin"], src: "/logos/luckin-coffee.png", kind: "icon", monogram: "L", from: "#13235a", to: "#2f4fbf" },
  { names: ["zoom"], src: "/logos/zoom.svg", kind: "wordmark", monogram: "Z", from: "#0b5cff", to: "#4a8bff" },
  { names: ["first republic"], src: "/logos/first-republic.svg", kind: "wordmark", monogram: "FR", from: "#0a2342", to: "#2b5b8a", tileBg: "#0a2342" },
];

const PALETTE: Array<[string, string]> = [["#3b2f9e", "#7c5cff"], ["#7a1f3d", "#e0457b"], ["#0f5b4a", "#2fbf8f"], ["#7a4a12", "#f0a43a"]];

/** Find the logo for a company by CIK first, then by name. */
export function findLogo(name: string, cik?: string): LogoEntry | undefined {
  if (cik) {
    const byCik = LOGOS.find((entry) => entry.cik === cik);
    if (byCik) return byCik;
  }
  const normalized = name.toLowerCase().replace(/[’']/g, "'");
  return LOGOS.find((entry) => entry.names.some((fragment) => normalized.includes(fragment)));
}

/** A monogram tile for companies without a saved logo (e.g. a live SEC search result). */
export function fallbackMonogram(name: string, seed = name): Pick<LogoEntry, "monogram" | "from" | "to" | "ink"> {
  const words = name.replace(/[,.]/g, "").split(/\s+/).filter((word) => word && !/^(inc|co|corp|group|holdings|the|plc|ltd)$/i.test(word));
  const monogram = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
  const hash = [...seed].reduce((total, char) => total + char.charCodeAt(0), 0);
  const [from, to] = PALETTE[hash % PALETTE.length];
  return { monogram, from, to, ink: "#ffffff" };
}
