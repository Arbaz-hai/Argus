"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getAssistantStatus, streamAssistantMessage, synthesizeSpeech, transcribeAudio, type AssistantStatus } from "../lib/api";
import type { AssistantMessage, ResearchRun } from "../lib/types";
import { infer } from "../lib/device";
import RichText from "./RichText";

interface Props {
  run: ResearchRun;
  onEvidence: (evidenceId: string) => void;
}

interface RecorderSession {
  stop: () => Promise<Blob>;
  dispose: () => void;
}

const ENGINE_NAMES = { qwen: "Qwen3", sarvam: "Sarvam", offline: "Offline analyst" } as const;

const SUGGESTIONS = [
  "Why did this company fail?",
  "Explain the real reasons behind the collapse",
  "Summarise the key findings",
  "What happened to cash and revenue?",
  "What were the earliest warning signs?",
  "Walk me through the timeline",
  "What lessons does this case teach?",
  "इस कंपनी के डूबने के मुख्य कारण क्या थे?",
];

function welcome(run: ResearchRun): AssistantMessage {
  return {
    id: "welcome",
    role: "assistant",
    content: `Hi, I'm ARGUS. Ask me anything about **${run.company.legal_name}** — why it failed, the numbers, the people, the timeline, or any evidence receipt. I'll walk you through the reasons behind each fact, the way an analyst would, and cite the evidence as I go.`,
    created_at: new Date().toISOString(),
  };
}

function assistantLanguage(language: string | undefined): "auto" | "en" | "hi" {
  if (language?.toLowerCase().startsWith("hi")) return "hi";
  if (language?.toLowerCase().startsWith("en")) return "en";
  return "auto";
}

function mergeBuffers(chunks: Float32Array[]): Float32Array {
  const size = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const result = new Float32Array(size);
  let position = 0;
  for (const chunk of chunks) {
    result.set(chunk, position);
    position += chunk.length;
  }
  return result;
}

function resample(samples: Float32Array, fromRate: number, targetRate = 16000): Float32Array {
  if (fromRate === targetRate) return samples;
  const ratio = fromRate / targetRate;
  const output = new Float32Array(Math.round(samples.length / ratio));
  for (let index = 0; index < output.length; index += 1) {
    const start = Math.floor(index * ratio);
    const end = Math.min(Math.floor((index + 1) * ratio), samples.length);
    let sum = 0;
    for (let source = start; source < end; source += 1) sum += samples[source] ?? 0;
    output[index] = sum / Math.max(1, end - start);
  }
  return output;
}

function wavBlob(samples: Float32Array, sampleRate: number): Blob {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const write = (offset: number, value: string) => [...value].forEach((character, index) => view.setUint8(offset + index, character.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, Math.max(-1, Math.min(1, sample)) * 0x7fff, true));
  return new Blob([bytes], { type: "audio/wav" });
}

async function startWavRecording(): Promise<RecorderSession> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone recording is not supported in this browser.");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const AudioContextConstructor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextConstructor) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error("Web Audio is not supported in this browser.");
  }
  const context = new AudioContextConstructor();
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);
  const quiet = context.createGain();
  quiet.gain.value = 0;
  const chunks: Float32Array[] = [];
  processor.onaudioprocess = (event) => chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)));
  source.connect(processor);
  processor.connect(quiet);
  quiet.connect(context.destination);

  const dispose = () => {
    processor.disconnect();
    source.disconnect();
    quiet.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
  };
  return {
    dispose,
    stop: async () => {
      const raw = mergeBuffers(chunks);
      const normalized = resample(raw, context.sampleRate, 16000);
      dispose();
      if (normalized.length < 1600) throw new Error("I could not hear enough audio. Please try again or type your question.");
      return wavBlob(normalized, 16000);
    },
  };
}

export default function AssistantPanel({ run, onEvidence }: Props) {
  const [messages, setMessages] = useState<AssistantMessage[]>(() => [welcome(run)]);
  const [status, setStatus] = useState<AssistantStatus>();
  const [device, setDevice] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const activeRun = useRef(run.id);
  const [draft, setDraft] = useState("");
  const [conversationId, setConversationId] = useState<string>();
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<string>();
  type Recognition = {
    lang: string; start(): void; stop(): void; abort(): void;
    onresult(event: {results: ArrayLike<ArrayLike<{transcript:string}>>}): void;
    onerror(): void; onend(): void;
  };
  const speechRef = useRef<Recognition | null>(null);
  const recorderRef = useRef<RecorderSession | null>(null);
  const stopTimer = useRef<number | undefined>(undefined);
  const listRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const playRequest = useRef(0);
  const [playback, setPlayback] = useState<{ id: string; state: "loading" | "playing" }>();
  const ready = ["completed", "completed_with_limits"].includes(run.state);

  // A conversation belongs to one run only. Switching companies starts a new
  // conversation and must release the microphone immediately.
  useEffect(() => {
    activeRun.current = run.id;
    setDecoding(false);
    setRecording(false);
    setMessages([welcome(run)]);
    setConversationId(undefined);
    setVoiceMessage(undefined);
    return () => {
      window.clearTimeout(stopTimer.current);
      const speech = speechRef.current;
      speechRef.current = null;
      speech?.abort();
      recorderRef.current?.dispose();
      recorderRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.id]);

  useEffect(() => {
    setStatus(undefined);
    if (!ready) return;
    void getAssistantStatus(run.id).then(setStatus).catch(() => setStatus({ engine: "offline", model: "offline-analyst", voice: false }));
  }, [run.id, ready]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const send = useCallback(async (rawText: string, language: "auto" | "en" | "hi" = "auto") => {
    const text = rawText.trim();
    if (!text || sending || decoding) return;
    const userMessage: AssistantMessage = { id: `user-${Date.now()}`, role: "user", content: text, created_at: new Date().toISOString() };
    const pendingId = `assistant-pending-${Date.now()}`;
    setMessages((current) => [...current, userMessage, { id: pendingId, role: "assistant", content: "", created_at: new Date().toISOString() }]);
    setDraft("");
    setSending(true);
    setVoiceMessage(undefined);
    try {
      if (device) {
        const records = run.evidence.filter(e => e.quote || e.text);
        const words = text.toLowerCase().match(/[a-z]{4,}/g) ?? [];
        const score = (e: typeof records[number]) => words.filter(w =>
          (e.title + " " + (e.quote || e.text)).toLowerCase().includes(w)).length;
        const candidates = records.sort((a,b) => score(b)-score(a)).slice(0,64);
        if (!candidates.length) throw new Error("No evidence is available yet.");
        const passages = candidates.map(e => (e.title + " " + (e.quote || e.text)).slice(0,460));
        setVoiceMessage("MiniLM is ranking source passages on this device…");
        const ranked = await infer<{index:number; score:number}[]>({query:text, passages});
        if (activeRun.current !== run.id) return;
        setVoiceMessage(undefined);
        const matches = ranked.filter(hit => hit.score > 0.2).map(hit => candidates[hit.index]);
        const content = matches.length ? "Closest source passages\n\n" + matches.map(e =>
          "[" + e.id + "] " + (e.quote || e.text || "").slice(0,460)).join("\n\n")
          : "No close source match. Try a different phrase or switch to the report analyst.";
        setMessages(current => current.map(m => m.id === pendingId ? {...m,
          id: "device-" + pendingId, content, citations:matches.map(e => ({evidence_id:e.id})),
          notice:"MiniLM ranked up to 64 excerpts. Check the original sources for context."
        } : m));
        return;
      }
      await streamAssistantMessage(run.id, text, conversationId, {
        onDelta: (delta) => setMessages((current) => current.map((message) => message.id === pendingId ? { ...message, content: `${message.content}${delta}` } : message)),
        onFinal: ({ messageId, citations, language: replyLanguage, conversationId: returnedConversationId, engine, model, notice }) => {
          setMessages((current) => current.map((message) => message.id === pendingId ? { ...message, id: messageId, citations, language: replyLanguage, engine, model, notice } : message));
          setConversationId(returnedConversationId ?? `conversation-${run.id}`);
        },
      }, language);
    } catch (error) {
      setVoiceMessage(undefined);
      setMessages((current) => current.map((message) => message.id === pendingId ? {
        ...message,
        content: `I could not reach the research assistant. You can still inspect the evidence directly. (${error instanceof Error ? error.message : "Unknown error"})`,
      } : message));
    } finally {
      setSending(false);
    }
  }, [conversationId, run.id, run.evidence, sending, device, decoding]);

  const stopRecording = useCallback(async () => {
    const session = recorderRef.current;
    if (!session) return;
    window.clearTimeout(stopTimer.current);
    recorderRef.current = null;
    setRecording(false);
    try {
      const audio = await session.stop();
      setVoiceMessage("Transcribing your question…");
      if (device) {
        setDecoding(true);
        const pcm = new Int16Array(await audio.arrayBuffer(),44);
        if (!pcm.some(n => Math.abs(n) > 120)) throw new Error("No speech detected. Check microphone access.");
        const transcript = await infer<string>({samples:Float32Array.from(pcm,n => n / 32768)});
        if (activeRun.current !== run.id) return;
        setDraft(transcript);
        setVoiceMessage("Review the transcript and press Ask.");
        return;
      }
      const result = await transcribeAudio(run.id, audio);
      setVoiceMessage(`Heard: ${result.text}`);
      await send(result.text, assistantLanguage(result.language));
    } catch (error) {
      if (activeRun.current === run.id) setVoiceMessage(error instanceof Error ? error.message : "Please type your question.");
    } finally {
      if (activeRun.current === run.id) setDecoding(false);
    }
  }, [run.id, send, device]);

  const toggleRecording = async () => {
    if (recorderRef.current) {
      await stopRecording();
      return;
    }
    if (!device && !status?.voice) {
      if (speechRef.current) { speechRef.current.stop(); return; }
      const browser = window as Window & {SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition};
      const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
      if (!Speech) { setVoiceMessage("This browser does not support dictation. Type your question instead."); return; }
      stopPlayback();
      try {
        const speech = new Speech();
        speech.lang = navigator.language || "en-IN";
        speechRef.current = speech;
        speech.onresult = event => {
          if (speechRef.current !== speech) return;
          setDraft(event.results[0][0].transcript);
          setVoiceMessage("Review the transcript and press Ask.");
        };
        speech.onerror = () => {
          if (speechRef.current === speech) setVoiceMessage("Dictation unavailable. Check microphone permission or type your question.");
        };
        speech.onend = () => {
          if (speechRef.current !== speech) return;
          speechRef.current = null;
          window.clearTimeout(stopTimer.current);
          setRecording(false);
        };
        speech.start();
        setRecording(true);
        setVoiceMessage("Listening with browser dictation. Tap again to stop.");
        stopTimer.current = window.setTimeout(() => speech.stop(), 30000);
      } catch {
        speechRef.current = null;
        setRecording(false);
        setVoiceMessage("Could not start dictation. Check microphone access.");
      }
      return;
    }
    stopPlayback();
    try {
      recorderRef.current = await startWavRecording();
      setRecording(true);
      setVoiceMessage("Recording — tap again to stop. The maximum recording length is 30 seconds.");
      stopTimer.current = window.setTimeout(() => void stopRecording(), 30_000);
    } catch (error) {
      setVoiceMessage(error instanceof Error ? error.message : "Microphone access was unavailable.");
    }
  };

  /** Stop whatever reply is playing (or still loading) and release its audio. */
  const stopPlayback = useCallback(() => {
    playRequest.current += 1;
    window.speechSynthesis?.cancel();
    const player = playerRef.current;
    if (player) {
      player.pause();
      URL.revokeObjectURL(player.src);
      playerRef.current = null;
    }
    setPlayback(undefined);
  }, []);

  useEffect(() => stopPlayback, [run.id, stopPlayback]);

  // Only one reply plays at a time: Listen on another message stops the current one,
  // and the playing message's button becomes Stop.
  const play = async (message: AssistantMessage) => {
    if (playback?.id === message.id) {
      stopPlayback();
      return;
    }
    stopPlayback();
    if (device || !status?.voice) {
      if (!window.speechSynthesis) { setVoiceMessage("Speech playback is unavailable in this browser."); return; }
      const token = playRequest.current;
      const utterance = new SpeechSynthesisUtterance(message.content);
      utterance.lang = message.language === "hi" ? "hi-IN" : "en-IN";
      utterance.onend = () => { if (token === playRequest.current) setPlayback(undefined); };
      utterance.onerror = () => {
        if (token !== playRequest.current) return;
        setPlayback(undefined);
        setVoiceMessage("Could not play the reply. Check your browser's speech settings.");
      };
      setPlayback({ id: message.id, state: "playing" });
      window.speechSynthesis.speak(utterance);
      return;
    }
    const request = playRequest.current;
    setPlayback({ id: message.id, state: "loading" });
    try {
      const audio = await synthesizeSpeech(run.id, message.id);
      if (request !== playRequest.current) return; // Stopped or replaced while loading.
      const player = new Audio(URL.createObjectURL(audio));
      playerRef.current = player;
      player.onended = () => { if (playerRef.current === player) stopPlayback(); };
      await player.play();
      setPlayback({ id: message.id, state: "playing" });
      setVoiceMessage(undefined);
    } catch (error) {
      if (request !== playRequest.current) return;
      stopPlayback();
      setVoiceMessage(error instanceof Error ? error.message : "Speech synthesis failed. The text answer is still available.");
    }
  };

  const engineLabel = device ? "MiniLM · On device" : status ? `${ENGINE_NAMES[status.engine]}${status.engine === "offline" ? "" : ` · ${status.model}`}` : ready ? "Connecting…" : "Waiting for run";
  const asked = messages.some((message) => message.role === "user");

  return (
    <section className="assistant-panel" aria-label="Evidence assistant">
      <div className="assistant-heading">
        <div>
          <p className="eyebrow">ARGUS research assistant</p>
          <h2>Ask anything about {run.company.legal_name}</h2>
        </div>
        <span className={`engine-badge ${status?.engine ?? "pending"}`} title={device ? "Semantic search over evidence on this device" : status && status.engine !== "offline" ? `Answers are generated by ${ENGINE_NAMES[status.engine]} and checked against this run's receipts.` : "Answers are assembled from the run's verified records."}>{engineLabel}</span>
      </div>
      <label className="assistant-note" style={{display:"block",cursor:"pointer"}}>
        <input type="checkbox" checked={device} disabled={sending || recording || decoding}
          onChange={e => {setDevice(e.target.checked); setVoiceMessage(undefined);}} /> On-device AI · English evidence search and Whisper dictation
      </label>
      {device ? <p className="assistant-note">Models download from Hugging Face on first use. Audio and queries stay in this browser. Each search is independent.</p> : <p className="assistant-note">English, Hindi and Hinglish are supported. Follow-up questions keep the conversation&apos;s context. Facts carry clickable evidence receipts; the assistant cannot change the report.</p>}

      <div className="message-list" aria-live="polite" ref={listRef}>
        {messages.map((message) => (
          <article key={message.id} className={`message ${message.role}`}>
            <div className="message-role">{message.role === "assistant" ? <><img src="/argus-mark.webp" alt="" />ARGUS</> : "You"}</div>
            {message.content ? <RichText text={message.content} onEvidence={onEvidence} /> : <p><span className="typing">Thinking</span></p>}
            {message.role === "assistant" && message.content && !message.id.startsWith("welcome") && !message.id.startsWith("assistant-pending") && (
              <div className="message-actions">
                {!!message.citations?.length && <span className="message-sources">Sources</span>}
                {message.citations?.map((citation) => (
                  <button key={citation.evidence_id} type="button" className="citation" onClick={() => onEvidence(citation.evidence_id)}>
                    {citation.evidence_id}
                  </button>
                ))}
                <button
                  type="button"
                  className={`text-button listen-button ${playback?.id === message.id ? playback.state : ""}`}
                  onClick={() => void play(message)}
                  aria-pressed={playback?.id === message.id}
                >
                  {playback?.id === message.id ? (playback.state === "loading" ? "■ Loading… (stop)" : "■ Stop") : "▶ Listen"}
                </button>
                {message.engine && <span className="message-engine">{message.engine === "offline" ? ENGINE_NAMES.offline : `${ENGINE_NAMES[message.engine]} · ${message.model ?? ""}`}</span>}
              </div>
            )}
            {message.notice && messages.find((item) => item.notice === message.notice)?.id === message.id && <p className="message-notice">{message.notice}</p>}
          </article>
        ))}
      </div>

      {!sending && <div className="suggestions" aria-label="Suggested questions">
        {(asked ? SUGGESTIONS.slice(2, 6) : SUGGESTIONS).map((suggestion) => <button key={suggestion} type="button" onClick={() => void send(suggestion)}>{suggestion}</button>)}
      </div>}
      {voiceMessage && <p className="voice-status" role="status">{voiceMessage}</p>}
      <form className="assistant-compose" onSubmit={(event) => { event.preventDefault(); void send(draft); }}>
        <label className="sr-only" htmlFor="assistant-question">Ask a question about this run</label>
        <textarea
          id="assistant-question"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(draft); } }}
          placeholder="Ask a question — why did it fail, what happened to cash, who was CEO…"
          rows={2}
          disabled={sending}
        />
        <div className="compose-actions">
          <button type="button" className={`voice-button ${recording ? "recording" : ""}`} onClick={() => void toggleRecording()} aria-pressed={recording} disabled={sending || decoding}>
            {recording ? (device || !status?.voice ? "Stop" : "Stop & send") : "Voice question"}
          </button>
          <button className="primary-button" type="submit" disabled={!draft.trim() || sending || decoding}>{sending ? "Thinking…" : "Ask"}</button>
        </div>
      </form>
    </section>
  );
}
