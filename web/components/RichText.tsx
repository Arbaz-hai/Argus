import { Fragment, type ReactNode } from "react";

interface Props {
  text: string;
  onEvidence?: (id: string) => void;
  className?: string;
}

const INLINE = /(\*\*[^*]+\*\*|\[E-\d{3,}\])/g;

/** Render bold text and clickable [E-###] receipts inside one line. */
function inline(text: string, onEvidence?: (id: string) => void): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    const receipt = part.match(/^\[(E-\d{3,})\]$/);
    if (receipt) {
      return onEvidence
        ? <button key={index} type="button" className="citation inline-citation" onClick={() => onEvidence(receipt[1])}>{receipt[1]}</button>
        : <span key={index} className="citation inline-citation">{receipt[1]}</span>;
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

/**
 * A deliberately small markdown subset (paragraphs, "-" and "1." lists, bold)
 * so assistant answers and narrative text stay readable without an HTML parser.
 */
export default function RichText({ text, onEvidence, className }: Props) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | undefined;
  const flush = () => {
    if (!list) return;
    const items = list.items.map((item, index) => <li key={index}>{inline(item, onEvidence)}</li>);
    blocks.push(list.ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
    list = undefined;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^[-•*]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    flush();
    if (!line) continue;
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    blocks.push(heading ? <h4 key={blocks.length}>{inline(heading[1], onEvidence)}</h4> : <p key={blocks.length}>{inline(line, onEvidence)}</p>);
  }
  flush();
  return <div className={`rich-text ${className ?? ""}`}>{blocks}</div>;
}
