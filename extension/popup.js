// PitchGix Reply Desk popup. Talks only to the PitchGix address saved in Settings, with the user's own token.
// Everything from the server is shown with textContent (never as HTML).
const $ = (id) => document.getElementById(id);
const DEFAULT_URL = "https://pitchgix.vercel.app";
let cfg = { appUrl: "", token: "" };
let channel = "other";

if (new URLSearchParams(location.search).get("window") === "1") document.body.classList.add("window");

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of kids) if (c) n.append(c);
  return n;
}

function show(view) {
  $("settings").hidden = view !== "settings";
  $("main").hidden = view !== "main";
  $("toSettings").hidden = view === "settings";
}

function setChannel(ch) {
  channel = ["whatsapp", "linkedin", "email", "other"].includes(ch) ? ch : "other";
  for (const b of $("channels").querySelectorAll("button")) b.setAttribute("aria-checked", String(b.dataset.ch === channel));
}

function cleanUrl(raw) {
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  const local = u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  if (u.protocol !== "https:" && !local) return null;
  return u.origin;
}

async function api(path, init = {}) {
  const res = await fetch(cfg.appUrl + path, {
    ...init,
    headers: { "content-type": "application/json", authorization: "Bearer " + cfg.token, ...(init.headers || {}) },
  });
  let body = null;
  try { body = await res.json(); } catch { /* not json */ }
  if (!res.ok) throw new Error((body && body.error) || `PitchGix answered ${res.status}.`);
  return body;
}

async function copy(text, replyId) {
  try {
    await navigator.clipboard.writeText(text);
    flash("Copied. Paste it into the chat.");
    if (replyId) api("/api/ext/used", { method: "POST", body: JSON.stringify({ replyId }) }).catch(() => {});
  } catch {
    flash("Could not copy. Select the text and copy it yourself.", true);
  }
}

function flash(msg, bad) {
  $("error").style.color = bad ? "#b91c1c" : "#047857";
  $("error").textContent = msg;
  setTimeout(() => { if ($("error").textContent === msg) $("error").textContent = ""; }, 2500);
}

function render(r) {
  const out = $("results");
  out.replaceChildren();
  if (r.summary || (r.questions && r.questions.length)) {
    out.append(el("div", { class: "card" },
      el("h3", { text: "What they want" }),
      r.summary ? el("div", { text: r.summary }) : null,
      r.questions && r.questions.length ? el("ul", {}, ...r.questions.map((q) => el("li", { text: q }))) : null));
  }
  if (r.ai && r.answer) {
    const ta = el("textarea", { rows: "7", "aria-label": "Answer" });
    ta.value = r.answer;
    const gaps = [...new Set((r.answer.match(/\[[a-z0-9_]+\?\]/g) || []))];
    out.append(el("div", { class: "card" },
      el("div", { class: "head" }, el("span", { class: "title", text: "Answer" }),
        el("button", { type: "button", class: "small primary", text: "Copy", onclick: () => copy(ta.value) })),
      ta,
      gaps.length ? el("div", { class: "warn", text: `Replace ${gaps.join(", ")} before sending: Team Knowledge has no fact for it.` }) : null,
      r.factsUsed && r.factsUsed.length ? el("div", { class: "muted", text: "Facts used: " + r.factsUsed.join(" · ") }) : null));
  }
  out.append(el("h3", { text: r.ai ? "Best saved replies" : "Saved replies (keyword match, AI is off)" }));
  if (!r.suggestions || !r.suggestions.length) {
    out.append(el("div", { class: "muted", text: "None of your saved replies fits this message." }));
  }
  for (const s of r.suggestions || []) {
    const pct = s.match >= 0 ? el("span", { class: "pct " + (s.match >= 70 ? "hi" : s.match >= 40 ? "mid" : "lo"), text: s.match + "%" }) : null;
    out.append(el("div", { class: "card" },
      el("div", { class: "head" }, pct, el("span", { class: "title", text: s.title }),
        el("button", { type: "button", class: "small", text: "Copy", onclick: () => copy(s.text, s.id) })),
      el("div", { class: "muted", text: s.reason }),
      el("div", { class: "text", text: s.text })));
  }
}

async function ask() {
  const message = $("message").value.trim();
  if (message.length < 3) { $("error").textContent = "Paste or select the client's message first."; return; }
  $("error").textContent = "";
  $("askBtn").disabled = true;
  $("askBtn").textContent = "Finding…";
  $("results").replaceChildren();
  try {
    const r = await api("/api/ext/ask", {
      method: "POST",
      body: JSON.stringify({ message, channel, clientName: $("clientName").value.trim(), instruction: $("instruction").value.trim() }),
    });
    render(r);
  } catch (e) {
    $("error").style.color = "#b91c1c";
    $("error").textContent = e.message || "Could not reach PitchGix.";
  } finally {
    $("askBtn").disabled = false;
    $("askBtn").textContent = "Find the best reply";
  }
}

async function saveSettings() {
  const msg = $("settingsMsg");
  msg.className = "";
  const appUrl = cleanUrl($("appUrl").value || DEFAULT_URL);
  const token = $("token").value.trim() || cfg.token;
  if (!appUrl) { msg.className = "bad"; msg.textContent = "Use the https:// address of your PitchGix."; return; }
  if (!/^pgx_[A-Za-z0-9_-]{20,80}$/.test(token)) { msg.className = "bad"; msg.textContent = "Paste the token from PitchGix (it starts with pgx_)."; return; }
  // addresses outside the manifest need the user's OK; ask first, while the click still counts as a user gesture
  const known = ["https://pitchgix.vercel.app", "http://localhost:3000"].includes(appUrl);
  if (!known && !(await chrome.permissions.request({ origins: [appUrl + "/*"] }))) {
    msg.className = "bad"; msg.textContent = "The extension needs permission to talk to " + appUrl + "."; return;
  }
  const prev = cfg;
  cfg = { appUrl, token };
  msg.textContent = "Checking…";
  try {
    const me = await api("/api/ext/me");
    await chrome.storage.local.set(cfg);
    $("token").value = "";
    msg.className = "ok";
    msg.textContent = "Connected as " + me.name + ".";
    $("who").textContent = me.name;
    setTimeout(() => show("main"), 700);
  } catch (e) {
    cfg = prev;
    msg.className = "bad";
    msg.textContent = e.message || "Could not reach PitchGix at " + appUrl + ".";
  }
}

async function selectedText() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !/^https?:/.test(tab.url || "")) return { text: "", url: tab ? tab.url : "" };
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => String(getSelection() || "") });
    return { text: (res && res.result) || "", url: tab.url || "" };
  } catch {
    return { text: "", url: "" };
  }
}

function channelFor(url) {
  let host = "";
  try { host = new URL(url).hostname; } catch { /* no url */ }
  if (/(^|\.)whatsapp\.com$/.test(host)) return "whatsapp";
  if (/(^|\.)linkedin\.com$/.test(host)) return "linkedin";
  if (/^mail\.google\.com$|outlook\.(live|office)\.com$|(^|\.)mail\.yahoo\.com$/.test(host)) return "email";
  return "other";
}

async function init() {
  for (const b of $("channels").querySelectorAll("button")) b.addEventListener("click", () => setChannel(b.dataset.ch));
  $("askForm").addEventListener("submit", (e) => { e.preventDefault(); ask(); });
  $("message").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ask(); } });
  $("toSettings").addEventListener("click", () => { $("appUrl").value = cfg.appUrl || DEFAULT_URL; $("settingsMsg").textContent = ""; show("settings"); });
  $("cancelSettings").addEventListener("click", () => { if (cfg.token) show("main"); });
  $("saveSettings").addEventListener("click", saveSettings);
  const maps = await chrome.storage.local.get(["mapsOn", "delayMs"]);
  const showSwitch = (on) => { $("mapsOn").setAttribute("aria-checked", String(on)); $("mapsOn").textContent = on ? "On" : "Off"; };
  showSwitch(maps.mapsOn !== false);
  $("mapsOn").addEventListener("click", async () => {
    const on = $("mapsOn").getAttribute("aria-checked") !== "true";
    showSwitch(on);
    await chrome.storage.local.set({ mapsOn: on });
  });
  $("delay").value = String(maps.delayMs || 1500);
  $("delay").addEventListener("change", () => chrome.storage.local.set({ delayMs: Number($("delay").value) }));

  cfg = { appUrl: "", token: "", ...(await chrome.storage.local.get(["appUrl", "token"])) };
  if (!cfg.appUrl || !cfg.token) {
    $("appUrl").value = cfg.appUrl || DEFAULT_URL;
    show("settings");
    return;
  }
  show("main");
  api("/api/ext/me").then((me) => { $("who").textContent = me.name + (me.ai ? "" : " · AI off"); })
    .catch((e) => { $("error").style.color = "#b91c1c"; $("error").textContent = e.message; });

  const { pending } = await chrome.storage.session.get("pending");
  if (pending && pending.text) {
    await chrome.storage.session.remove("pending");
    $("message").value = pending.text;
    setChannel(pending.channel);
    if (pending.auto) ask();
    return;
  }
  const sel = await selectedText();
  setChannel(channelFor(sel.url));
  if (sel.text.trim()) $("message").value = sel.text.trim().slice(0, 20000);
  $("message").focus();
}

init();
