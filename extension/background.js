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

/**
 * Reads a listing in its own Google Maps window. `hidden`: the window opens minimized, so the person
 * keeps working on the PitchGix page; if Maps shows no reviews there (some pages wait until they are
 * on screen), it reads once more in a small window that does not take the focus.
 */
async function readGoogleListing(raw, maxReviews, onProgress, hidden) {
  const url = mapsUrl(raw);
  if (!url) return { ok: false, error: "This is not a Google Maps link. Save the client's Google Maps link (google.com/maps…, maps.app.goo.gl/…) first." };
  if (!hidden) return readInWindow(url, maxReviews, onProgress, { type: "popup", width: 560, height: 900, focused: true });
  onProgress("Reading Google Maps in the background…");
  const first = await readInWindow(url, maxReviews, onProgress, { type: "popup", state: "minimized", focused: false });
  const unread = first && first.ok && first.place && first.place.reviews > 0 && !(first.reviews && first.reviews.list.length);
  if (!unread) return first;
  onProgress("Google Maps needs a visible window for the reviews. Opening a small one…");
  return readInWindow(url, maxReviews, onProgress, { type: "popup", width: 480, height: 720, focused: false });
}

async function readInWindow(url, maxReviews, onProgress, options) {
  const win = await chrome.windows.create({ url, ...options });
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
    const result = await readGoogleListing(String(msg.url || ""), max, (text) => send({ type: "progress", text }), msg.hidden === true);
    send({ type: "result", result });
  });
});

// ---------- Google Maps tools: searches for the Maps panel, and calls to PitchGix ----------
importScripts("lib/maps-data.js");

const DEFAULT_APP = "https://pitchgix.vercel.app";
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
let lastGoogle = 0;
let googleQueue = Promise.resolve();

/**
 * One Google Maps search, sent without the user's Google cookies (results are not personalised).
 * Searches run one at a time, at least `gap` ms apart, so a grid scan stays gentle on Google.
 */
function mapsSearch(q, near, gap) {
  const run = googleQueue.then(async () => {
    const wait = lastGoogle + gap - Date.now();
    if (wait > 0) await sleepMs(wait);
    try {
      for (let attempt = 0; ; attempt++) {
        let res;
        try {
          res = await fetch(PGX.searchUrl(q, near), { credentials: "omit", cache: "no-store", headers: { "Accept-Language": "en-IN,en;q=0.9" } });
        } catch {
          if (attempt < 1) { await sleepMs(1500); continue; }
          return { ok: false, error: "Google Maps did not answer. Check the internet connection." };
        }
        if (res.status === 429) {
          if (attempt < 1) { await sleepMs(5000); continue; }
          return { ok: false, limit: true, error: "Google is limiting searches from this browser for now. Wait a few minutes, or make the pause between searches longer in Settings." };
        }
        if (!res.ok) return { ok: false, error: `Google Maps search failed (HTTP ${res.status}).` };
        return { ok: true, places: PGX.parseSearch(await res.text()) };
      }
    } catch (e) {
      return { ok: false, error: (e && e.message) || "Google Maps search failed." };
    } finally {
      lastGoogle = Date.now();
    }
  });
  googleQueue = run.catch(() => {});
  return run;
}

/** A call to the user's PitchGix with their token (from the extension's Settings). */
async function pitchgix(path, method, body) {
  const { appUrl, token } = await chrome.storage.local.get(["appUrl", "token"]);
  if (!token) return { ok: false, status: 401, error: "Connect the extension to PitchGix first: click the extension icon, then Settings." };
  let res;
  try {
    res = await fetch((appUrl || DEFAULT_APP) + path, {
      method: method || "GET",
      headers: { "content-type": "application/json", authorization: "Bearer " + token },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    return { ok: false, status: 0, error: "Could not reach PitchGix at " + (appUrl || DEFAULT_APP) + "." };
  }
  let data = null;
  try { data = await res.json(); } catch { /* not json */ }
  if (!res.ok) return { ok: false, status: res.status, error: (data && data.error) || `PitchGix answered ${res.status}.` };
  return { ok: true, status: res.status, data };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg.type !== "string") return;
  if (msg.type === "maps-search") {
    const near = msg.near && Number.isFinite(msg.near.lat) && Number.isFinite(msg.near.lng)
      ? { lat: msg.near.lat, lng: msg.near.lng, span: Math.min(Math.max(Number(msg.near.span) || 3000, 200), 100000) } : null;
    const gap = Math.min(Math.max(Number(msg.gap) || 0, 0), 30000);
    mapsSearch(String(msg.q || ""), near, gap).then(reply);
    return true;
  }
  if (msg.type === "pgx-api") {
    const path = String(msg.path || "");
    if (!/^\/api\/ext\/[a-z0-9/_-]+$/.test(path)) { reply({ ok: false, error: "Bad request." }); return; }
    pitchgix(path, msg.method === "POST" ? "POST" : "GET", msg.body).then(reply);
    return true;
  }
  if (msg.type === "open-tab" && typeof msg.url === "string") {
    chrome.storage.local.get("appUrl").then(({ appUrl }) => {
      const base = appUrl || DEFAULT_APP;
      if (msg.url.startsWith(base + "/")) chrome.tabs.create({ url: msg.url });
    });
    return;
  }
});

// The toolbar badge shows OFF while the Google Maps tools are switched off.
async function showMapsSwitch() {
  const { mapsOn } = await chrome.storage.local.get("mapsOn");
  await chrome.action.setBadgeText({ text: mapsOn === false ? "OFF" : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#64748b" });
}
chrome.storage.onChanged.addListener((ch) => { if (ch.mapsOn) showMapsSwitch(); });
chrome.runtime.onStartup.addListener(showMapsSwitch);
chrome.runtime.onInstalled.addListener(showMapsSwitch);
