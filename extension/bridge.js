// Runs on PitchGix pages only. Lets the page ask this extension to read a Google Maps listing,
// and passes progress and the result back. Messages from any other window or origin are ignored.
const VERSION = chrome.runtime.getManifest().version;

function reply(msg) {
  window.postMessage({ source: "pgx-ext", ...msg }, location.origin);
}

window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== location.origin) return;
  const m = e.data;
  if (!m || m.source !== "pgx-page" || typeof m.id !== "string") return;

  if (m.type === "ping") {
    reply({ type: "pong", id: m.id, version: VERSION });
    return;
  }

  if (m.type === "gmb-fetch") {
    let port;
    try {
      port = chrome.runtime.connect({ name: "gmb" });
    } catch {
      reply({ type: "gmb-result", id: m.id, ok: false, error: "The PitchGix extension was updated or reloaded. Refresh this page and try again." });
      return;
    }
    let finished = false;
    port.onMessage.addListener((msg) => {
      if (msg.type === "progress") reply({ type: "gmb-progress", id: m.id, text: msg.text });
      if (msg.type === "result") {
        finished = true;
        reply({ type: "gmb-result", id: m.id, ...msg.result });
        port.disconnect();
      }
    });
    port.onDisconnect.addListener(() => {
      if (!finished) reply({ type: "gmb-result", id: m.id, ok: false, error: "The extension stopped before it finished. Try again." });
    });
    port.postMessage({ type: "gmb-fetch", url: String(m.url || ""), maxReviews: Number(m.maxReviews) || 300, hidden: m.hidden === true });
  }
});
