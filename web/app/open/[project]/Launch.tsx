"use client";
import { useEffect, useState } from "react";

export default function Launch({
  name,
  url,
  project,
}: {
  name: string;
  url: string;
  project: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"checking" | "waiting" | "failed">(
    "checking",
  );
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = Date.now() + 120000;
    async function check() {
      try {
        const res = await fetch("/availability/" + project, {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(14500),
          ]),
        });
        if (res.ok && (await res.json()).ready && !controller.signal.aborted) {
          window.location.replace(url);
          return;
        }
      } catch {
        /* A gateway timeout while the app starts is recoverable. */
      }
      if (controller.signal.aborted) return;
      if (Date.now() >= deadline) {
        setState("failed");
        return;
      }
      setState("waiting");
      timer = setTimeout(check, 4500);
    }
    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [attempt, url, project]);
  return (
    <main style={{ maxWidth: 540, margin: "18vh auto", padding: 28 }}>
      <div className="kicker">Arbaz / Projects</div>
      <h1 style={{ fontSize: 34, lineHeight: 1.15, marginBlock: 20 }}>
        {name}
      </h1>
      <p role="status" style={{ color: "var(--body)", fontSize: 16 }}>
        {state === "failed"
          ? "The app is taking longer than expected. Please try again."
          : state === "waiting"
            ? "Waiting for the app to respond. It can take a minute after a period of inactivity."
            : "Checking availability. The app will open automatically when ready."}
      </p>
      {state === "failed" ? (
        <button
          className="primary"
          onClick={() => {
            setState("checking");
            setAttempt((a) => a + 1);
          }}
        >
          Try again
        </button>
      ) : (
        <progress
          aria-label="Checking service"
          style={{
            width: "100%",
            marginBlock: 22,
            accentColor: "var(--brand)",
          }}
        />
      )}
      <p>
        <a
          style={{ color: "var(--ink)", textDecoration: "underline" }}
          href={url}
        >
          Open directly
        </a>
      </p>
    </main>
  );
}
