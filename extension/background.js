// Right-click a selection -> "Find a reply in PitchGix": opens the popup with the selected text.
const MENU = "pgx-find";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: MENU, title: "Find a reply in PitchGix", contexts: ["selection"] });
});

function channelFor(url) {
  let host = "";
  try { host = new URL(url).hostname; } catch { /* no url */ }
  if (/(^|\.)whatsapp\.com$/.test(host)) return "whatsapp";
  if (/(^|\.)linkedin\.com$/.test(host)) return "linkedin";
  if (/^mail\.google\.com$|outlook\.(live|office)\.com$|(^|\.)mail\.yahoo\.com$/.test(host)) return "email";
  return "other";
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU || !info.selectionText) return;
  await chrome.storage.session.set({ pending: { text: info.selectionText.slice(0, 20000), channel: channelFor(tab?.url || info.pageUrl || ""), auto: true } });
  try {
    await chrome.action.openPopup();
  } catch {
    // older browsers cannot open the toolbar popup from here: use a small window instead
    await chrome.windows.create({ url: chrome.runtime.getURL("popup.html?window=1"), type: "popup", width: 440, height: 680 });
  }
});

// ---------- Business Profile audit: read a Google Maps listing for a PitchGix page ----------
importScripts("gmb-reader.js");

const PGX_ORIGINS = ["https://pitchgix.vercel.app", "http://localhost:3000"];
const progressPorts = new Map(); // Maps tab id -> the PitchGix page's port

/** The listing link as an English www.google.com/maps address, or null when it is not a Maps link. */
function mapsUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase();
  const cid = u.searchParams.get("cid");
  if (cid && /^\d{1,25}$/.test(cid) && /^(maps\.)?google\.|^www\.google\./.test(host)) {
    return `https://www.google.com/maps?cid=${cid}&hl=en`;
  }
  if (/^(www\.)?google\.[a-z.]+$/.test(host) && u.pathname.startsWith("/maps")) {
    u.hostname = "www.google.com";
    u.searchParams.set("hl", "en");
    return u.toString();
  }
  if (host === "maps.app.goo.gl" || host === "g.page" || (host === "goo.gl" && u.pathname.startsWith("/maps"))) return u.toString();
  return null;
}

/** Waits until the tab shows a single listing (or a list / consent page) and has finished loading. */
function waitForListing(tabId, ms) {
  return new Promise((resolve) => {
    const done = (v) => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(onUpd); resolve(v); };
    const check = (tab) => {
      if (!tab || !tab.url || tab.status !== "complete") return;
      const u = new URL(tab.url);
      if (/^consent\./.test(u.hostname)) return done({ kind: "consent", url: tab.url });
      if (u.hostname === "www.google.com" && u.pathname.startsWith("/maps")) {
        if (u.searchParams.get("hl") !== "en") {
          u.searchParams.set("hl", "en");
          chrome.tabs.update(tabId, { url: u.toString() });
          return;
        }
        done({ kind: "maps", url: tab.url });
      }
    };
    const onUpd = (id, _info, tab) => { if (id === tabId) check(tab); };
    const timer = setTimeout(() => done(null), ms);
    chrome.tabs.onUpdated.addListener(onUpd);
    chrome.tabs.get(tabId).then(check, () => done(null));
  });
}

async function readGoogleListing(raw, maxReviews, onProgress) {
  const url = mapsUrl(raw);
  if (!url) return { ok: false, error: "This is not a Google Maps link. Save the client's Google Maps link (google.com/maps…, maps.app.goo.gl/…) first." };
  onProgress("Opening Google Maps in a small window…");
  const win = await chrome.windows.create({ url, type: "popup", width: 560, height: 900, focused: true });
  const tabId = win.tabs && win.tabs[0] && win.tabs[0].id;
  if (tabId == null) return { ok: false, error: "Chrome did not open the Google Maps window." };
  progressPorts.set(tabId, onProgress);
  try {
    const where = await waitForListing(tabId, 30000);
    if (!where) return { ok: false, error: "Google Maps did not open in 30 seconds. Check your internet and try again." };
    if (where.kind === "consent") return { ok: false, error: "Google asks to accept its cookie notice first. Accept it in the Google Maps window, then click the button again." };
    const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: pgxReadListing, args: [maxReviews] });
    return res && res.result ? res.result : { ok: false, error: "Could not read the Google Maps page." };
  } catch (e) {
    return { ok: false, error: "Could not read the Google Maps page: " + (e && e.message ? e.message : String(e)) };
  } finally {
    progressPorts.delete(tabId);
    chrome.windows.remove(win.id).catch(() => {});
  }
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.type === "gmb-progress" && sender.tab && progressPorts.has(sender.tab.id)) {
    progressPorts.get(sender.tab.id)(String(msg.text || "").slice(0, 200));
  }
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "gmb") return;
  const origin = port.sender && port.sender.origin;
  if (!PGX_ORIGINS.includes(origin)) { port.disconnect(); return; }
  let open = true;
  port.onDisconnect.addListener(() => { open = false; });
  port.onMessage.addListener(async (msg) => {
    if (!msg || msg.type !== "gmb-fetch") return;
    const send = (m) => { if (open) port.postMessage(m); };
    const max = Math.min(Math.max(Number(msg.maxReviews) || 300, 1), 1000);
    const result = await readGoogleListing(String(msg.url || ""), max, (text) => send({ type: "progress", text }));
    send({ type: "result", result });
  });
});
