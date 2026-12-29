import { readApi, ready } from "./gateway";
import { answerFromReplay, replayRun, runFromFixture, savedCompanies } from "./demo-data";
import { mapEvidence, mapRun, type RunParts } from "./mapping";
import type { AssistantCitation, Company, Evidence, ResearchRun } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000").replace(/\/$/, "");

function isReplay(): boolean {
  return !apiBase || apiBase.includes("localhost:8000") === false && typeof window === "undefined";
}

async function asJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export async function searchCompanies(query: string, onUnavailable?: () => void, signal?: AbortSignal): Promise<Company[]> {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return savedCompanies;
  try {
    await ready();
    const response = await readApi(`${apiBase}/api/companies/search?q=${encodeURIComponent(query)}`, signal);
    const payload = await asJson<Company[] | { items?: Company[]; results?: Company[] }>(response);
    const companies = Array.isArray(payload) ? payload : (payload.results ?? payload.items ?? []);
    // Duplicate IDs would make React reuse stale rows across searches.
    return [...new Map(companies.map((company) => [company.id, company])).values()];
  } catch {
    onUnavailable?.();
    return savedCompanies.filter((company) =>
      [company.legal_name, company.ticker, company.cik].filter(Boolean).join(" ").toLowerCase().includes(normalized),
    );
  }
}

export async function startResearch(company: Company, useReplay = false): Promise<ResearchRun> {
  try {
    await ready();
    const response = await fetch(`${apiBase}/api/research`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company_id: company.id, cik: company.cik, legal_name: company.legal_name, use_replay: useReplay }),
    });
    const result = await asJson<{ run?: ResearchRun; id?: string; run_id?: string }>(response);
    if (result.run) return result.run;
    if (result.id || result.run_id) return pendingRun(result.id ?? result.run_id ?? "pending-run", company, useReplay);
    throw new Error("The research service did not return a run identifier.");
  } catch (error) {
    throw new Error(`Could not start live research: ${error instanceof Error ? error.message : "service unavailable"}`);
  }
}

/** A neutral live shell prevents replay facts from being shown as a new company's data. */
function pendingRun(id: string, company: Company, fixture = false): ResearchRun {
  return {
    ...replayRun,
    id,
    company,
    state: "running",
    replay: false,
    fixture,
    started_at: new Date().toISOString(),
    node_status: [],
    evidence: [],
    events: [],
    metrics: [],
    inflections: [],
    hypotheses: [],
    claims: [],
    outcome: {
      kind: "unknown",
      label: "Outcome not assessed",
      assessed_at: new Date().toISOString(),
      summary: "Research is still collecting and verifying evidence.",
      evidence_ids: [],
    },
    patterns: { archetype: "Not available yet", score: 0, description: "Pattern matching begins after verified hypotheses are available.", similar_cases: [] },
    verification: { checked: 0, supported: 0, removed: 0 },
    profile: undefined,
    narrative: undefined,
    sources: [],
    report: {
      title: `${company.legal_name}: research in progress`,
      summary: "No conclusions are available until the verification stage is complete.",
      limitations: ["Research is still in progress."],
    },
  };
}

async function endpoint<T>(runId: string, suffix: string): Promise<T> {
  const url = `${apiBase}/api/research/${encodeURIComponent(runId)}${suffix}`;
  const response = process.env.NEXT_PUBLIC_ARGUS_BACKEND ? await readApi(url) : await fetch(url, {cache:"no-store"});
  return asJson<T>(response);
}

/** Load every record of a run from the API and map it to the dashboard model. */
export async function loadRun(runId: string, company: Company = replayRun.company, fixture = false): Promise<ResearchRun> {
  if (runId.startsWith("demo-")) {
    const saved = savedCompanies.find((item) => `demo-${item.id}` === runId);
    return { ...((saved && runFromFixture(saved)) || replayRun), id: runId, replay: true };
  }
  try {
    const [status, timeline, financials, outcome, inflections, hypotheses, claims, patterns, report, evidence] = await Promise.all([
      endpoint<RunParts["status"]>(runId, ""),
      endpoint<{ events: any[] }>(runId, "/timeline"),
      endpoint<{ metrics: any[] }>(runId, "/financials"),
      endpoint<{ outcome: any | null }>(runId, "/outcome"),
      endpoint<{ inflections: any[] }>(runId, "/inflections"),
      endpoint<{ hypotheses: any[] }>(runId, "/hypotheses"),
      endpoint<{ claims: any[] }>(runId, "/claims"),
      endpoint<any>(runId, "/patterns"),
      endpoint<{ report: any | null }>(runId, "/report"),
      endpoint<{ evidence: any[] }>(runId, "/evidence").catch(() => ({ evidence: [] })),
    ]);
    const run = mapRun({
      status,
      events: timeline.events ?? [],
      metrics: financials.metrics ?? [],
      outcome: outcome.outcome,
      inflections: inflections.inflections ?? [],
      hypotheses: hypotheses.hypotheses ?? [],
      claims: claims.claims ?? [],
      patterns,
      report: report.report,
      evidence: evidence.evidence ?? [],
    }, company, fixture);
    return run;
  } catch (error) {
    throw new Error(`Could not refresh live research: ${error instanceof Error ? error.message : "service unavailable"}`);
  }
}

export interface AssistantStatus {
  engine: "qwen" | "sarvam" | "offline";
  model: string;
  voice: boolean;
}

export async function getAssistantStatus(runId: string): Promise<AssistantStatus> {
  if (runId.startsWith("demo-")) return { engine: "offline", model: "offline-analyst", voice: false };
  return endpoint<AssistantStatus>(runId, "/assistant/status");
}

export async function getEvidence(runId: string, evidenceId: string): Promise<Evidence> {
  const response = await fetch(
    `${apiBase}/api/research/evidence/${encodeURIComponent(evidenceId)}?run_id=${encodeURIComponent(runId)}`,
    { cache: "no-store" },
  );
  return mapEvidence(await asJson<any>(response));
}

export function researchWebSocketUrl(runId: string): string | null {
  if (runId.startsWith("demo-")) return null;
  try {
    const url = new URL(process.env.NEXT_PUBLIC_ARGUS_BACKEND || apiBase || window.location.origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = `/ws/research/${encodeURIComponent(runId)}`;
    return url.toString();
  } catch {
    return null;
  }
}

export interface AssistantStreamHandlers {
  onDelta: (text: string) => void;
  onFinal: (result: {
    messageId: string;
    citations: AssistantCitation[];
    language?: string;
    conversationId?: string;
    engine?: "qwen" | "sarvam" | "offline";
    model?: string;
    notice?: string;
  }) => void;
}

/**
 * Reads both the documented SSE contract and a JSON fallback. The replay path is
 * deliberately local so the interface stays useful before credentials exist.
 */
export async function streamAssistantMessage(
  runId: string,
  text: string,
  conversationId: string | undefined,
  handlers: AssistantStreamHandlers,
  language: "auto" | "en" | "hi" = "auto",
): Promise<void> {
  if (runId.startsWith("demo-")) {
    const company = savedCompanies.find((saved) => `demo-${saved.id}` === runId);
    const answer = answerFromReplay(text, (company && runFromFixture(company)) || replayRun);
    for (const word of answer.content.split(/(\s+)/)) {
      handlers.onDelta(word);
      await new Promise((resolve) => window.setTimeout(resolve, 12));
    }
    handlers.onFinal({ messageId: `demo-message-${Date.now()}`, citations: answer.citations ?? [], language: answer.language, engine: "offline", model: "offline-analyst" });
    return;
  }

  const response = await fetch(`${apiBase}/api/research/${encodeURIComponent(runId)}/assistant/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ conversation_id: conversationId, text, language }),
  });
  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Assistant is unavailable (${response.status}${detail ? `: ${detail.slice(0, 160)}` : ""})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const messages = buffer.split("\n\n");
    buffer = messages.pop() ?? "";
    for (const message of messages) {
      const dataLine = message.split("\n").find((line) => line.startsWith("data:"));
      const eventLine = message.split("\n").find((line) => line.startsWith("event:"));
      if (!dataLine) continue;
      const valueText = dataLine.replace(/^data:\s?/, "");
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(valueText) as Record<string, unknown>;
      } catch {
        payload = { text: valueText };
      }
      const event = eventLine?.replace(/^event:\s?/, "") ?? "assistant.text.delta";
      if (event.includes("delta")) handlers.onDelta(String(payload.text ?? payload.delta ?? ""));
      if (event.includes("final")) {
        handlers.onFinal({
          messageId: String(payload.message_id ?? payload.id ?? `message-${Date.now()}`),
          citations: Array.isArray(payload.citations)
            ? (payload.citations as Array<AssistantCitation | string>).map((citation) =>
              typeof citation === "string" ? { evidence_id: citation } : citation,
            )
            : [],
          language: payload.language as string | undefined,
          conversationId: payload.conversation_id as string | undefined,
          ...(payload.engine ? { engine: payload.engine as "qwen" | "sarvam" | "offline" } : {}),
          ...(payload.model ? { model: String(payload.model) } : {}),
          ...(payload.notice ? { notice: String(payload.notice) } : {}),
        });
      }
      if (event === "error") throw new Error(String(payload.message ?? "Assistant request failed"));
    }
    if (done) break;
  }
}

export async function transcribeAudio(runId: string, audio: Blob): Promise<{ text: string; language?: string }> {
  const form = new FormData();
  form.append("file", audio, "question.wav");
  const response = await fetch(`${apiBase}/api/research/${encodeURIComponent(runId)}/assistant/transcriptions`, {
    method: "POST",
    body: form,
  });
  return asJson<{ text: string; language?: string }>(response);
}

export async function synthesizeSpeech(runId: string, messageId: string): Promise<Blob> {
  const response = await fetch(`${apiBase}/api/research/${encodeURIComponent(runId)}/assistant/speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message_id: messageId }),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => undefined) as { detail?: { message?: string } } | undefined;
    throw new Error(detail?.detail?.message ?? `Speech is unavailable (${response.status})`);
  }
  return response.blob();
}

export { apiBase, isReplay };
