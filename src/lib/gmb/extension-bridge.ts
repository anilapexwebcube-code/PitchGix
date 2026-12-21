// Talks to the PitchGix browser extension from a PitchGix page (browser only). The extension's
// bridge.js answers only same-origin messages on PitchGix pages, and reads Google Maps in the
// person's own Chrome, the way they would: no API key, nothing sent to Google by this server.
import type { ExtResult } from "@/lib/gmb/extension";

type Message = Record<string, unknown>;

const newId = () => Math.random().toString(36).slice(2);

function listen(id: string, onMessage: (message: Message) => void) {
  const handler = (event: MessageEvent) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const message = event.data as Message | null;
    if (message && message.source === "pgx-ext" && message.id === id) onMessage(message);
  };
  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}

/** The installed extension's version, or null when it doesn't answer within `waitMs`. */
export function pingExtension(waitMs = 1_200): Promise<string | null> {
  return new Promise((resolve) => {
    const id = newId();
    const timer = setTimeout(() => { stop(); resolve(null); }, waitMs);
    const stop = listen(id, (message) => {
      if (message.type !== "pong") return;
      clearTimeout(timer);
      stop();
      resolve(String(message.version || "1"));
    });
    window.postMessage({ source: "pgx-page", type: "ping", id }, location.origin);
  });
}

/**
 * Reads the listing's details and reviews (newest first) in a Google Maps window of its own.
 * `hidden`: the window opens minimized (extension 2.0.1 and later; older ones show it).
 */
export function readListingWithExtension(mapsUrl: string, maxReviews: number, onProgress: (text: string) => void,
  { hidden = false, waitMs = 240_000 }: { hidden?: boolean; waitMs?: number } = {}): Promise<ExtResult> {
  return new Promise((resolve) => {
    const id = newId();
    const timer = setTimeout(() => {
      stop();
      resolve({ ok: false, error: "The extension took too long to read Google Maps. Try again." });
    }, waitMs);
    const stop = listen(id, (message) => {
      if (message.type === "gmb-progress" && typeof message.text === "string") onProgress(message.text.slice(0, 200));
      if (message.type !== "gmb-result") return;
      clearTimeout(timer);
      stop();
      resolve(message.ok === true
        ? (message as unknown as ExtResult)
        : { ok: false, error: typeof message.error === "string" ? message.error : "The extension couldn’t read Google Maps." });
    });
    window.postMessage({ source: "pgx-page", type: "gmb-fetch", id, url: mapsUrl, maxReviews, hidden }, location.origin);
  });
}
