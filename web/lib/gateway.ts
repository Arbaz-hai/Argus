// Only GETs are safe to repeat. A failed POST may already have created a run.
const transient = new Set([502, 503, 504]);
export async function readApi(url: string, signal?: AbortSignal) {
  const deadline = Date.now() + 70000;
  for (const delay of [0, 900, 2000, 4000, 6500, 9000, 12000, 15000]) {
    if (Date.now() + delay >= deadline) break;
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(Math.max(1, Math.min(12000, deadline - Date.now())));
    try {
      const result = await fetch(url, {
        cache: "no-store",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (!transient.has(result.status)) return result;
      void result.body?.cancel().catch(() => {});
    } catch (error) {
      signal?.throwIfAborted();
      if (!timeout.aborted && !(error instanceof TypeError)) throw error;
    }
  }
  throw new Error("The research service is still starting. Please try again.");
}

let pending: Promise<void> | undefined;
let lastReady = 0;
export function ready() {
  if (!process.env.NEXT_PUBLIC_ARGUS_BACKEND || Date.now() - lastReady < 30000) return Promise.resolve();
  if (!pending) {
    pending = readApi("/api/health").then(async response => {
      if (!response.ok || (await response.json()).status !== "ok") throw new Error("Research API unavailable.");
      lastReady = Date.now();
    }).finally(() => { pending = undefined; });
  }
  return pending;
}
