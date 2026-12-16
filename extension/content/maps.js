// PitchGix on Google Maps: a panel on the right of the map with three tabs for the business that is
// open (Profile, Rank grid, Competitor gap), pins of a rank grid drawn on Google's own map, and a
// position badge on every result of a Maps search. Everything Google shows is read with textContent
// and written with textContent: nothing from a page or from Google is ever turned into HTML.
(() => {
  "use strict";
  if (window.__pgxMaps) return;
  window.__pgxMaps = true;
  const P = globalThis.PGX;
  if (!P) return;

  const MAP_SPAN = 3000; // metres the map shows across in every rank search (the audit uses the same)
  const SIZES = [3, 5, 7, 9, 11, 13, 15];
  const SPACINGS = [500, 1000, 2000, 3000, 5000];
  const MAX_SCANS = 30;

  const state = {
    on: true, delayMs: 1500, open: true, tab: "profile",
    href: "", mode: "other", place: null, detail: null, detailError: "", loadingFor: "",
    claimed: null, quick: null, quickBusy: false, sent: null,
    scan: null, scanning: false, stop: false, history: [], showPins: true,
    gap: null, gapBusy: false, gapError: "",
    search: null, searchKey: "", searchError: "",
  };

  // ---------- small helpers ----------
  function h(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "style") n.style.cssText = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  }
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => ({ ok: false, error: "The PitchGix extension was updated. Refresh this page." }));
  const fmt = (v, d = 0) => (v == null ? "–" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d }));
  const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
  async function copy(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
      if (btn) { const t = btn.textContent; btn.textContent = "Copied"; setTimeout(() => { btn.textContent = t; }, 1200); }
    } catch { /* clipboard blocked */ }
  }
  function download(name, text, type = "text/csv") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + text], { type: `${type};charset=utf-8` }));
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const stamp = () => new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const fileDay = () => new Date().toISOString().slice(0, 10);

  // ---------- the panel (shadow DOM, so Google's styles and ours never mix) ----------
  const host = h("div", { id: "pgx-maps-host" });
  const root = host.attachShadow({ mode: "open" });
  root.append(h("style", { text: CSS() }));
  const layer = h("div", { class: "layer", "aria-hidden": "true" });
  const tip = h("div", { class: "tip", hidden: true });
  const panel = h("section", { class: "panel", "aria-label": "PitchGix" });
  const pill = h("button", { class: "pill", type: "button", hidden: true, onclick: () => { state.open = true; render(); } }, h("b", { text: "PitchGix" }));
  root.append(layer, tip, panel, pill);
  document.documentElement.append(host);

  // ---------- reading the page ----------
  function readClaimed() {
    const main = document.querySelector('div[role="main"]');
    if (!main) return null;
    const txt = main.textContent || "";
    if (/claim this business|own this business\?/i.test(txt)) return false;
    // the details have loaded (address or phone row present) and no claim link is shown
    return main.querySelector('button[data-item-id="address"], button[data-item-id^="phone"], [data-item-id="authority"]') ? true : null;
  }

  async function loadDetail() {
    const p = state.place;
    if (!p || state.loadingFor === p.featureId) return;
    state.loadingFor = p.featureId;
    state.detail = null;
    state.detailError = "";
    render();
    const near = p.lat != null ? { lat: p.lat, lng: p.lng, span: 600 } : null;
    let r = await send({ type: "maps-search", q: p.name, near, gap: 0 });
    let found = r.ok ? r.places.find((x) => x.featureId.toLowerCase() === p.featureId) : null;
    if (!found && r.ok && near) {
      r = await send({ type: "maps-search", q: p.name, near: { ...near, span: MAP_SPAN }, gap: 600 });
      found = r.ok ? r.places.find((x) => x.featureId.toLowerCase() === p.featureId) : null;
    }
    if (state.place !== p) return;
    if (found) state.detail = found;
    else state.detailError = r.ok ? "Google Maps did not return this listing when searched by its name. The rank grid still works." : r.error;
    render();
  }

  // ---------- profile ----------
  function checklist(d) {
    const desc = d.description.length;
    const items = [
      ["Claimed by the owner", state.claimed == null ? null : state.claimed, state.claimed == null ? "Not checked yet" : state.claimed ? "No claim link shown" : "Google shows \"Claim this business\""],
      ["Website link", !!d.website, d.website || "None"],
      ["Phone number", !!d.phone, d.phone || "None"],
      ["Opening hours", d.hoursSet, d.hoursPerWeek != null ? `${d.hoursPerWeek} hours a week` : d.hoursSet ? "Set" : "None"],
      ["Description of 250+ characters", desc >= 250, desc ? `${desc} of 750` : "None"],
      ["More than one category", d.categories.length >= 2, `${d.categories.length} ${d.categories.length === 1 ? "category" : "categories"}`],
      ["Attributes set", d.attributes.some((a) => a.on), `${d.attributes.filter((a) => a.on).length} shown`],
      ["Rating 4.0 or higher", d.rating == null ? null : d.rating >= 4, d.rating != null ? `${d.rating.toFixed(1)} ★` : "No rating"],
      ["At least 10 reviews", d.reviews == null ? null : d.reviews >= 10, `${fmt(d.reviews ?? 0)} reviews`],
      ["Tracking (UTM) on the website link", d.website ? /[?&]utm_source=/i.test(d.website) : null, d.website ? (/[?&]utm_source=/i.test(d.website) ? "Tagged" : "Not tagged") : "No website"],
    ];
    const measured = items.filter((x) => x[1] != null);
    const score = measured.length ? Math.round((measured.filter((x) => x[1]).length / measured.length) * 100) : null;
    return { items, score, fix: measured.filter((x) => !x[1]).length };
  }

  function ring(score) {
    const r = 30, c = 2 * Math.PI * r, v = score ?? 0;
    const col = score == null ? "#94a3b8" : score >= 75 ? "#059669" : score >= 50 ? "#ca8a04" : "#dc2626";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 76 76");
    svg.setAttribute("class", "ring");
    svg.innerHTML = `<circle cx="38" cy="38" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="7"/><circle cx="38" cy="38" r="${r}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(v / 100) * c} ${c}" transform="rotate(-90 38 38)"/>`;
    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("x", "38"); t.setAttribute("y", "43"); t.setAttribute("text-anchor", "middle");
    t.textContent = score == null ? "–" : String(score);
    svg.append(t);
    return svg;
  }

  const mark = (ok) => h("span", { class: `mk ${ok == null ? "na" : ok ? "ok" : "no"}`, text: ok == null ? "–" : ok ? "✓" : "✕" });
  const section = (title, open, ...kids) => h("details", { class: "sec", open: open || null }, h("summary", { text: title }), h("div", { class: "secb" }, ...kids));
  const idRow = (label, value) => (value ? h("div", { class: "idrow" }, h("span", { class: "k", text: label }), h("code", { text: value }),
    h("button", { type: "button", class: "mini", text: "Copy", onclick: (e) => copy(value, e.currentTarget) })) : null);

  function profileView() {
    const p = state.place;
    const d = state.detail;
    if (!d) return h("div", { class: "pad" }, state.detailError ? h("p", { class: "err", text: state.detailError }) : h("p", { class: "muted", text: "Reading this listing from Google Maps…" }));
    const ck = checklist(d);
    const today = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date().getDay()];
    const reviewLink = d.placeId ? `https://search.google.com/local/writereview?placeid=${d.placeId}` : "";
    const on = d.attributes.filter((a) => a.on), off = d.attributes.filter((a) => !a.on);
    return h("div", {},
      h("div", { class: "hero" },
        ring(ck.score),
        h("div", { class: "grow" },
          h("h2", { text: d.name }),
          h("p", { class: "muted", text: d.categories[0] || "No category read" }),
          h("p", {}, d.rating != null ? `${d.rating.toFixed(1)} ★ · ${fmt(d.reviews ?? 0)} reviews` : "No rating yet"),
          h("p", { class: "muted", text: ck.fix ? `${ck.fix} ${ck.fix === 1 ? "item" : "items"} to fix` : "Every basic item is in place" }))),
      h("div", { class: "row pad" },
        h("button", { type: "button", class: "btn primary", onclick: sendToPitchGix }, "Send to PitchGix"),
        h("button", { type: "button", class: "btn", onclick: () => { state.tab = "grid"; render(); } }, "Rank grid"),
        h("button", { type: "button", class: "btn", onclick: () => { state.tab = "gap"; render(); } }, "Competitor gap")),
      state.sent ? h("p", { class: state.sent.ok ? "ok pad" : "err pad" }, state.sent.text, state.sent.url ? h("a", { href: state.sent.url, target: "_blank", rel: "noopener", text: " Open in PitchGix" }) : null) : null,
      quickRankView(),
      section("Checklist", true, h("ul", { class: "ck" }, ck.items.map(([label, ok, note]) => h("li", {}, mark(ok), h("span", { class: "grow" }, label, h("small", { text: note })))))),
      section(`Categories (${d.categories.length})`, false, h("div", { class: "chips" }, d.categories.map((c, i) => h("span", { class: i ? "chip" : "chip main", text: i ? c : `${c} · main` })))),
      section("Hours", false, d.hours.length
        ? h("div", {}, h("table", { class: "tbl" }, d.hours.map((x) => h("tr", { class: x.day === today ? "today" : "" }, h("td", { text: x.day }), h("td", { text: x.text || "–" })))),
          h("p", { class: "muted", text: d.hoursPerWeek != null ? `${d.hoursPerWeek} hours a week` : "" }))
        : h("p", { class: "muted", text: "No opening hours on the listing." })),
      section(`Description (${d.description.length} of 750)`, false, d.description ? h("p", { class: "desc", text: d.description }) : h("p", { class: "muted", text: "No description. Google allows 750 characters." })),
      section(`Attributes (${on.length} shown)`, false,
        d.highlights.length ? h("div", { class: "chips" }, d.highlights.map((x) => h("span", { class: "chip main", text: x }))) : null,
        h("div", { class: "chips" }, on.map((a) => h("span", { class: "chip ok", text: a.label })), off.map((a) => h("span", { class: "chip off", text: a.label }))),
        !d.attributes.length ? h("p", { class: "muted", text: "No attributes read." }) : null),
      section("Location", false,
        h("p", { text: d.address || "No address" }),
        idRow("Lat, long", d.lat != null ? `${d.lat}, ${d.lng}` : "")),
      section("Links and IDs", false,
        idRow("CID", d.cid || p.cid), idRow("Feature ID", d.featureId || p.featureId), idRow("Place ID", d.placeId || p.placeId), idRow("KG ID", p.kgId),
        idRow("Maps link", d.cid ? `https://maps.google.com/?cid=${d.cid}` : ""), idRow("Review link", reviewLink)));
  }

  function quickRankView() {
    const q = state.quick;
    const input = h("input", { type: "text", placeholder: "Search term, e.g. web design", value: q?.keyword || lastKeyword(), "aria-label": "Search term for a quick rank check", maxlength: "120" });
    return h("form", { class: "quick", onsubmit: (e) => { e.preventDefault(); quickRank(input.value); } },
      h("label", { text: "Quick rank at the business pin" }),
      h("div", { class: "row" }, input, h("button", { type: "submit", class: "btn", disabled: state.quickBusy || null, text: state.quickBusy ? "Checking…" : "Check" })),
      q?.error ? h("p", { class: "err", text: q.error }) : null,
      q?.list ? h("div", {},
        h("p", { class: "big", text: q.position ? `#${q.position} of ${q.list.length}` : `Not in the top ${q.list.length}` }),
        h("ol", { class: "mini-list" }, q.list.slice(0, 5).map((x) => h("li", { class: x.featureId.toLowerCase() === state.place?.featureId ? "you" : "", text: `${x.name}${x.rating != null ? ` · ${x.rating.toFixed(1)} ★ (${fmt(x.reviews ?? 0)})` : ""}` }))),
        h("p", { class: "muted", text: `Google Maps, map centred on the pin, about ${MAP_SPAN / 1000} km across, without your Google cookies. ${stamp()}. Google sometimes orders the same search differently from one try to the next: the rank grid shows the steadier picture.` })) : null);
  }

  async function quickRank(keyword) {
    const k = keyword.trim();
    if (!k || !state.place || state.place.lat == null) return;
    state.quickBusy = true;
    state.quick = { keyword: k };
    rememberKeyword(k);
    render();
    const r = await send({ type: "maps-search", q: k, near: { lat: state.place.lat, lng: state.place.lng, span: MAP_SPAN }, gap: 0 });
    state.quickBusy = false;
    state.quick = r.ok
      ? { keyword: k, list: r.places, position: (r.places.findIndex((x) => x.featureId.toLowerCase() === state.place.featureId) + 1) || null }
      : { keyword: k, error: r.error };
    render();
  }

  async function sendToPitchGix() {
    const d = state.detail, p = state.place;
    if (!d) return;
    const keywords = [lastKeyword()].filter(Boolean);
    state.sent = { ok: true, text: "Sending…" };
    render();
    const r = await send({ type: "pgx-api", path: "/api/ext/gmb/clients", method: "POST", body: {
      name: d.name, placeId: d.placeId || p.placeId || "", cid: d.cid || p.cid || "", website: d.website, phone: d.phone,
      address: d.address, city: d.city, keywords,
    } });
    state.sent = r.ok ? { ok: true, text: r.data.created ? "Added to the Business Profile audit clients." : "Already a client in PitchGix.", url: r.data.url } : { ok: false, text: r.error };
    render();
  }

  // ---------- remembered settings ----------
  const kwKey = () => `kw:${state.place?.featureId || ""}`;
  let kwCache = {};
  const lastKeyword = () => kwCache[kwKey()] || kwCache.last || "";
  function rememberKeyword(k) {
    kwCache[kwKey()] = k;
    kwCache.last = k;
    chrome.storage.local.set({ [kwKey()]: k, "kw:last": k });
  }

  // ---------- rank grid ----------
  function gridView() {
    const p = state.place;
    if (!p || p.lat == null) return h("p", { class: "pad muted", text: "Open a business on Google Maps to scan around it." });
    const s = state.scan && state.scan.featureId === p.featureId ? state.scan : null;
    const kw = h("input", { type: "text", value: s?.keyword || lastKeyword(), placeholder: "Search term", "aria-label": "Search term", maxlength: "120", disabled: state.scanning || null });
    const size = h("select", { "aria-label": "Grid size", disabled: state.scanning || null }, SIZES.map((n) => h("option", { value: n, selected: (s?.size ?? 5) === n || null, text: `${n} × ${n}` })));
    const gap = h("select", { "aria-label": "Distance between points", disabled: state.scanning || null }, SPACINGS.map((m) => h("option", { value: m, selected: (s?.spacingM ?? 1000) === m || null, text: `${m / 1000} km apart` })));
    const note = () => {
      const n = Number(size.value), m = Number(gap.value);
      return `${n * n} searches, about ${Math.ceil((n * n * (state.delayMs + 700)) / 60000)} min · covers ${(((n - 1) / 2) * m / 1000).toFixed(1)} km around the pin`;
    };
    const noteEl = h("p", { class: "muted", text: note() });
    size.addEventListener("change", () => { noteEl.textContent = note(); });
    gap.addEventListener("change", () => { noteEl.textContent = note(); });
    const stats = s ? P.gridStats(s) : null;
    const done = s ? s.points.filter((x) => x.position !== undefined || x.failed).length : 0;
    const mine = state.history.filter((x) => x.featureId === p.featureId);
    const prev = s ? mine.find((x) => x.id !== s.id && x.keyword === s.keyword && x.size === s.size && x.spacingM === s.spacingM && x.at < s.at) : null;
    const pst = prev ? P.gridStats(prev) : null;
    const delta = (a, b, lowerIsBetter) => {
      if (a == null || b == null) return null;
      const d = Math.round((a - b) * 10) / 10;
      if (!d) return h("small", { class: "muted", text: " =" });
      const good = lowerIsBetter ? d < 0 : d > 0;
      return h("small", { class: good ? "up" : "down", text: ` ${d > 0 ? "+" : ""}${d}` });
    };
    return h("div", {},
      h("form", { class: "pad grid-form", onsubmit: (e) => { e.preventDefault(); runScan(kw.value, Number(size.value), Number(gap.value)); } },
        kw,
        h("div", { class: "row" }, size, gap),
        noteEl,
        state.scanning
          ? h("button", { type: "button", class: "btn danger wide", onclick: () => { state.stop = true; } }, "Stop the scan")
          : h("button", { type: "submit", class: "btn primary wide" }, "Run the scan")),
      s ? h("div", { class: "pad" },
        h("div", { class: "bar" }, h("i", { style: `width:${(done / s.points.length) * 100}%` })),
        h("p", { class: "muted", text: `"${s.keyword}" · ${s.size}×${s.size}, ${s.spacingM / 1000} km apart · ${done} of ${s.points.length} points${state.scanning ? " · scanning…" : ` · ${new Date(s.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}` }),
        s.error ? h("p", { class: "err", text: s.error }) : null,
        h("div", { class: "stats" },
          stat("Map share", `${fmt(stats.solv, 1)}%`, pst && delta(stats.solv, pst.solv)),
          stat("Avg rank", stats.arp != null ? fmt(stats.arp, 1) : "–", pst && delta(stats.arp, pst.arp, true)),
          stat("All points", stats.atrp != null ? fmt(stats.atrp, 1) : "–", pst && delta(stats.atrp, pst.atrp, true)),
          stat("Top 3", `${stats.top3}/${stats.measured}`, pst && delta(stats.top3, pst.top3)),
          stat("Top 10", `${stats.top10}/${stats.measured}`, pst && delta(stats.top10, pst.top10)),
          stat("Found", `${stats.top20}/${stats.measured}`, pst && delta(stats.top20, pst.top20))),
        prev ? h("p", { class: "muted", text: `Changes against the scan of ${new Date(prev.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} with the same settings.` }) : null,
        h("div", { class: "row wrap" },
          h("button", { type: "button", class: "btn", onclick: fitMap, disabled: state.scanning || null }, "Fit map to grid"),
          h("button", { type: "button", class: "btn", onclick: () => { state.showPins = !state.showPins; drawPins(); render(); } }, state.showPins ? "Hide pins" : "Show pins"),
          h("button", { type: "button", class: "btn", onclick: () => exportScan(s), disabled: state.scanning || null }, "Export CSV"),
          h("button", { type: "button", class: "btn", onclick: () => saveScanToPitchGix(s), disabled: state.scanning || null }, "Save to client's audit")),
        state.gridSave ? h("p", { class: state.gridSave.ok ? "ok" : "err" }, state.gridSave.text, state.gridSave.url ? h("a", { href: state.gridSave.url, target: "_blank", rel: "noopener", text: " Open the report" }) : null) : null,
        state.viewNote ? h("p", { class: "muted", text: state.viewNote }) : null,
        leaderboardView(s)) : null,
      mine.length ? section(`Saved scans (${mine.length})`, false, h("ul", { class: "hist" }, mine.slice(0, 15).map((x) => {
        const st = P.gridStats(x);
        return h("li", {},
          h("button", { type: "button", class: "link", onclick: () => { state.scan = x; drawPins(); render(); } },
            `${new Date(x.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · "${x.keyword}" · ${x.size}×${x.size} · share ${fmt(st.solv, 1)}%`),
          h("button", { type: "button", class: "mini", "aria-label": "Delete this scan", onclick: () => deleteScan(x.id) }, "✕"));
      }))) : null,
      h("p", { class: "pad muted small", text: `Each point is one Google Maps search with the map centred on it (${MAP_SPAN / 1000} km across), sent without your Google cookies, ${state.delayMs / 1000} s apart. Keep this tab open while it runs.` }));
  }
  const stat = (k, v, d) => h("div", { class: "stat" }, h("small", { text: k }), h("b", {}, v, d || null));

  function leaderboardView(s) {
    const rows = P.leaderboard(s).slice(0, 10);
    if (!rows.length) return null;
    return section("Who holds this grid", true, h("table", { class: "tbl lead" },
      h("tr", {}, h("th", { text: "Business" }), h("th", { text: "Share" }), h("th", { text: "Avg" }), h("th", { text: "Found" })),
      rows.map((r) => h("tr", { class: r.id && r.id.toLowerCase() === s.featureId ? "you" : "" },
        h("td", { text: r.name }), h("td", { text: `${fmt(r.solv, 1)}%` }), h("td", { text: fmt(r.arp, 1) }), h("td", { text: `${r.found}` })))));
  }

  async function runScan(keyword, size, spacingM) {
    const p = state.place;
    const k = keyword.trim();
    if (!k || !p || p.lat == null || state.scanning) return;
    rememberKeyword(k);
    const scan = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, featureId: p.featureId, name: state.detail?.name || p.name,
      placeId: state.detail?.placeId || p.placeId || "", cid: state.detail?.cid || p.cid || "",
      keyword: k, size, spacingM, span: MAP_SPAN, lat: p.lat, lng: p.lng, at: new Date().toISOString(),
      points: P.gridPoints(p.lat, p.lng, size, spacingM).map((x) => ({ ...x, position: undefined, all: null })),
    };
    state.scan = scan;
    state.scanning = true;
    state.stop = false;
    state.gridSave = null;
    drawPins();
    render();
    // centre first, then outwards: the most useful points arrive first
    const order = scan.points.map((x, i) => i).sort((a, b) => P.distanceKm(scan, scan.points[a]) - P.distanceKm(scan, scan.points[b]));
    for (const i of order) {
      if (state.stop) break;
      const pt = scan.points[i];
      const jitter = Math.round(Math.random() * 400);
      const r = await send({ type: "maps-search", q: k, near: { lat: pt.lat, lng: pt.lng, span: MAP_SPAN }, gap: state.delayMs + jitter });
      if (r.ok) {
        const idx = r.places.findIndex((x) => x.featureId.toLowerCase() === p.featureId);
        pt.position = idx >= 0 ? idx + 1 : null;
        pt.all = r.places.map((x) => ({ name: x.name, id: x.featureId }));
      } else {
        pt.failed = true;
        pt.position = null;
        if (r.limit) { scan.error = r.error; break; }
      }
      drawPins();
      render();
    }
    if (state.stop) scan.error = "Stopped before the end: points not searched are grey.";
    for (const pt of scan.points) if (pt.position === undefined) { pt.failed = true; pt.position = null; }
    state.scanning = false;
    await saveScan(scan);
    drawPins();
    render();
  }

  async function saveScan(scan) {
    state.history = [scan, ...state.history.filter((x) => x.id !== scan.id)].slice(0, MAX_SCANS);
    try { await chrome.storage.local.set({ scans: state.history }); }
    catch { state.history = state.history.slice(0, 10); await chrome.storage.local.set({ scans: state.history }).catch(() => {}); }
  }
  async function deleteScan(id) {
    state.history = state.history.filter((x) => x.id !== id);
    if (state.scan?.id === id) { state.scan = null; drawPins(); }
    await chrome.storage.local.set({ scans: state.history });
    render();
  }

  function exportScan(s) {
    const lines = [P.csvLine(["Row", "Column", "Latitude", "Longitude", "Your rank", "#1", "#2", "#3"])];
    for (const x of s.points) lines.push(P.csvLine([x.row + 1, x.col + 1, x.lat, x.lng, x.failed ? "not searched" : x.position ?? "20+", ...(x.all || []).slice(0, 3).map((y) => y.name)]));
    lines.push("", P.csvLine(["Business", "Map share %", "Average rank", "Points found"]));
    for (const r of P.leaderboard(s)) lines.push(P.csvLine([r.name, r.solv, r.arp, r.found]));
    download(`Rank grid - ${s.name} - ${s.keyword} - ${fileDay()}.csv`, lines.join("\r\n"));
  }

  async function saveScanToPitchGix(s) {
    state.gridSave = { ok: true, text: "Finding the client in PitchGix…" };
    render();
    const list = await send({ type: "pgx-api", path: "/api/ext/gmb/clients" });
    if (!list.ok) { state.gridSave = { ok: false, text: list.error }; render(); return; }
    const mapsUrl = s.cid ? `https://maps.google.com/?cid=${s.cid}` : "";
    const client = list.data.clients.find((c) => (s.placeId && c.placeId === s.placeId) || (mapsUrl && c.mapsUrl === mapsUrl));
    if (!client) { state.gridSave = { ok: false, text: "This business is not a client in PitchGix yet. Click \"Send to PitchGix\" on the Profile tab, start its audit, then save the scan." }; render(); return; }
    const r = await send({ type: "pgx-api", path: "/api/ext/gmb/grid", method: "POST", body: {
      clientId: client.id, scannedAt: s.at,
      grid: { keyword: s.keyword, size: s.size, spacingM: s.spacingM, span: s.span, lat: s.lat, lng: s.lng,
        points: s.points.map((x) => ({ row: x.row, col: x.col, lat: x.lat, lng: x.lng, position: x.failed ? null : x.position ?? null, failed: x.failed || undefined, top: (x.all || []).slice(0, 3).map((y) => y.name.slice(0, 200)) })) },
    } });
    state.gridSave = r.ok ? { ok: true, text: `Saved to ${client.name}'s latest audit.`, url: r.data.url } : { ok: false, text: r.error };
    render();
  }

  // ---------- pins on Google's map ----------
  function mapBox() {
    let best = null, area = 0;
    for (const c of document.querySelectorAll("canvas")) {
      const r = c.getBoundingClientRect();
      if (r.width * r.height > area) { area = r.width * r.height; best = r; }
    }
    return best;
  }
  function sidePanelRight() {
    const m = document.querySelector('div[role="main"]');
    const r = m && m.getBoundingClientRect();
    return r && r.width > 100 && r.left < 200 ? r.right : 0;
  }
  function drawPins() {
    layer.replaceChildren();
    tip.hidden = true;
    state.viewNote = "";
    const s = state.scan;
    if (!s || !state.showPins || !state.on) return;
    const v = P.viewOf(location.href);
    const box = mapBox();
    if (!v || !box) { state.viewNote = "Switch Google Maps to the plain Map view (not satellite or 3D) to see the pins."; return; }
    const c = P.worldPx(v.lat, v.lng, v.zoom);
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    layer.style.clipPath = `inset(0 0 0 ${sidePanelRight()}px)`;
    const r = Math.max(9, Math.min(15, Math.round(150 / (s.size + 1))));
    const mid = s.points.reduce((b, x, i) => ((x.lat - s.lat) ** 2 + (x.lng - s.lng) ** 2 < (s.points[b].lat - s.lat) ** 2 + (s.points[b].lng - s.lng) ** 2 ? i : b), 0);
    s.points.forEach((pt, i) => {
      const w = P.worldPx(pt.lat, pt.lng, v.zoom);
      const x = cx + (w.x - c.x), y = cy + (w.y - c.y);
      if (x < -40 || y < -40 || x > innerWidth + 40 || y > innerHeight + 40) return;
      const label = P.rankLabel(pt.position, pt.failed);
      const pin = h("button", { type: "button", class: `pin${i === mid ? " mid" : ""}`, "aria-label": `Point ${i + 1}: ${label}`,
        style: `left:${x - r}px;top:${y - r}px;width:${r * 2}px;height:${r * 2}px;background:${P.rankColor(pt.position, pt.failed)};font-size:${label.length > 2 ? r * 0.72 : r * 0.9}px`,
        onclick: (e) => { e.stopPropagation(); showTip(pt, x, y + r); } }, label);
      layer.append(pin);
    });
  }
  function showTip(pt, x, y) {
    tip.replaceChildren(...[
      h("b", { text: pt.failed ? "This point was not searched." : pt.position ? `You are #${pt.position} here.` : "You are not in the top 20 here." }),
      pt.all && pt.all.length ? h("ol", {}, pt.all.slice(0, 5).map((a) => h("li", { class: a.id.toLowerCase() === state.scan.featureId ? "you" : "", text: a.name }))) : null,
      h("small", { text: `${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}` })].filter(Boolean));
    tip.style.left = `${Math.min(Math.max(8, x - 120), innerWidth - 260)}px`;
    tip.style.top = `${Math.min(y + 6, innerHeight - 200)}px`;
    tip.hidden = false;
  }
  document.addEventListener("click", () => { tip.hidden = true; }, true);

  /** Moves the map so the whole grid shows between Google's side panel and ours (Google Maps reloads). */
  function fitMap() {
    const s = state.scan;
    const box = mapBox();
    if (!s || !box) return;
    const left = sidePanelRight() + 30, right = innerWidth - (state.open ? 410 : 30);
    const top = 80, bottom = innerHeight - 40;
    const lats = s.points.map((x) => x.lat), lngs = s.points.map((x) => x.lng);
    const n = Math.max(...lats), so = Math.min(...lats), e = Math.max(...lngs), w = Math.min(...lngs);
    let z = 18;
    // whole zoom levels: Google Maps rounds the zoom of an address it opens
    for (; z > 3; z -= 1) {
      const a = P.worldPx(n, w, z), b = P.worldPx(so, e, z);
      if (b.x - a.x <= right - left - 40 && b.y - a.y <= bottom - top - 40) break;
    }
    const a = P.worldPx(n, w, z), b = P.worldPx(so, e, z);
    const gx = (a.x + b.x) / 2, gy = (a.y + b.y) / 2;
    const vx = (left + right) / 2, vy = (top + bottom) / 2;
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const centre = P.fromWorldPx(gx - (vx - cx), gy - (vy - cy), z);
    const at = `@${centre.lat.toFixed(7)},${centre.lng.toFixed(7)},${z}z`;
    // "!3m1!4b1" tells Google Maps to zoom to the business itself, which would undo the new view
    const url = location.href.replace(/@-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,\d+(?:\.\d+)?[zm]/, at).replace("!3m1!4b1", "");
    if (url !== location.href) location.href = url;
  }

  // hide the pins while the map moves; they come back where they belong once Google updates the address
  let movedAt = 0;
  const moving = (e) => { if (e.target instanceof HTMLCanvasElement) { movedAt = Date.now(); layer.style.opacity = "0"; tip.hidden = true; } };
  window.addEventListener("mousedown", moving, true);
  window.addEventListener("wheel", moving, { capture: true, passive: true });
  window.addEventListener("touchstart", moving, { capture: true, passive: true });
  window.addEventListener("resize", () => drawPins());

  // ---------- competitor gap ----------
  function gapView() {
    const p = state.place;
    if (!p || p.lat == null) return h("p", { class: "pad muted", text: "Open a business on Google Maps first." });
    const g = state.gap && state.gap.featureId === p.featureId ? state.gap : null;
    const kw = h("input", { type: "text", value: g?.keyword || lastKeyword(), placeholder: "Search term", "aria-label": "Search term", maxlength: "120" });
    return h("div", {},
      h("form", { class: "pad row", onsubmit: (e) => { e.preventDefault(); runGap(kw.value); } }, kw, h("button", { type: "submit", class: "btn primary", disabled: state.gapBusy || null, text: state.gapBusy ? "Reading…" : "Compare" })),
      state.gapError ? h("p", { class: "pad err", text: state.gapError }) : null,
      g ? gapResult(g) : h("p", { class: "pad muted", text: "Compares this business with the top 10 Google Maps shows for the search term around it: categories, attributes, description, hours, reviews." }));
  }

  async function runGap(keyword) {
    const p = state.place;
    const k = keyword.trim();
    if (!k || !p || p.lat == null) return;
    rememberKeyword(k);
    state.gapBusy = true;
    state.gapError = "";
    render();
    const r = await send({ type: "maps-search", q: k, near: { lat: p.lat, lng: p.lng, span: MAP_SPAN }, gap: 0 });
    state.gapBusy = false;
    if (!r.ok) { state.gapError = r.error; render(); return; }
    // the full listing (read by name) has the description, which Google leaves out of search lists
    const row = r.places.find((x) => x.featureId.toLowerCase() === p.featureId);
    const full = state.detail && state.detail.featureId.toLowerCase() === p.featureId ? state.detail : null;
    const me = full || row;
    if (!me) { state.gapError = "This listing was not read yet. Wait for the Profile tab to load, then compare again."; render(); return; }
    const pos = r.places.findIndex((x) => x.featureId.toLowerCase() === p.featureId) + 1 || null;
    state.gap = { featureId: p.featureId, keyword: k, me, position: pos, others: r.places.filter((x) => x.featureId.toLowerCase() !== p.featureId).slice(0, 10), at: new Date().toISOString() };
    render();
  }

  function gapData(g) {
    const mine = new Set(g.me.categories.map(norm));
    const catCount = new Map();
    for (const o of g.others) for (const c of new Set(o.categories)) if (!mine.has(norm(c))) catCount.set(c, (catCount.get(c) || 0) + 1);
    const myAttrs = new Set(g.me.attributes.filter((a) => a.on).map((a) => norm(a.label)));
    const attrCount = new Map();
    for (const o of g.others) for (const a of o.attributes) if (a.on && !myAttrs.has(norm(a.label))) attrCount.set(a.label, (attrCount.get(a.label) || 0) + 1);
    const myHi = new Set(g.me.highlights.map(norm));
    const hiCount = new Map();
    for (const o of g.others) for (const x of o.highlights) if (!myHi.has(norm(x))) hiCount.set(x, (hiCount.get(x) || 0) + 1);
    const avg = (f) => { const v = g.others.map(f).filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    const sorted = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]);
    return {
      cats: sorted(catCount), attrs: sorted(attrCount), highlights: sorted(hiCount),
      rows: [
        ["Reviews", g.me.reviews, avg((o) => o.reviews), 0],
        ["Rating", g.me.rating, avg((o) => o.rating), 1],
        ["Categories", g.me.categories.length, avg((o) => o.categories.length), 1],
        ["Attributes shown", g.me.attributes.filter((a) => a.on).length, avg((o) => o.attributes.filter((a) => a.on).length), 1],
        ["Hours open a week", g.me.hoursPerWeek, avg((o) => o.hoursPerWeek), 0],
      ],
      withDesc: g.others.filter((o) => o.description).length,
      descRow: g.others.some((o) => o.description) ? ["Description (characters)", g.me.description.length, avg((o) => o.description.length || null), 0] : null,
    };
  }

  function gapResult(g) {
    const d = gapData(g);
    const n = g.others.length;
    return h("div", { class: "pad" },
      h("p", { class: "muted", text: `"${g.keyword}" around this business: you are ${g.position ? `#${g.position}` : "not in the top 20"}; compared with the top ${n} others. ${new Date(g.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.` }),
      h("table", { class: "tbl" }, h("tr", {}, h("th", { text: "" }), h("th", { text: "You" }), h("th", { text: `Top ${n} avg` })),
        [...d.rows, d.descRow].filter(Boolean).map(([k, you, avg, dg]) => h("tr", { class: you != null && avg != null && you < avg ? "low" : "" }, h("td", { text: k }), h("td", { text: fmt(you, k === "Rating" ? 1 : 0) }), h("td", { text: fmt(avg, dg) })))),
      h("p", { class: "muted", text: d.descRow ? `${d.withDesc} of ${n} have a description.` : `Google Maps leaves descriptions out of search lists, so they are not compared here. Yours: ${g.me.description.length} characters.` }),
      section(`Categories they use that you don't (${d.cats.length})`, true, d.cats.length ? h("ul", { class: "cnt" }, d.cats.map(([c, k]) => h("li", {}, h("span", { text: c }), h("small", { text: `${k} of ${n}` })))) : h("p", { class: "muted", text: "None: you have every category they use." })),
      section(`Attributes they show that you don't (${d.attrs.length})`, false, d.attrs.length ? h("ul", { class: "cnt" }, d.attrs.map(([c, k]) => h("li", {}, h("span", { text: c }), h("small", { text: `${k} of ${n}` })))) : h("p", { class: "muted", text: "None." })),
      d.highlights.length ? section(`Highlights they show (${d.highlights.length})`, false, h("ul", { class: "cnt" }, d.highlights.map(([c, k]) => h("li", {}, h("span", { text: c }), h("small", { text: `${k} of ${n}` }))))) : null,
      section(`The top ${n}`, false, h("ol", { class: "mini-list" }, g.others.map((o) => h("li", { text: `${o.name} · ${o.categories[0] || "–"} · ${o.rating != null ? `${o.rating.toFixed(1)} ★ (${fmt(o.reviews ?? 0)})` : "no rating"}` })))),
      h("div", { class: "row" },
        h("button", { type: "button", class: "btn", onclick: (e) => copy(gapText(g, d), e.currentTarget) }, "Copy as text"),
        h("button", { type: "button", class: "btn", onclick: () => gapCsv(g, d) }, "Export CSV")));
  }
  function gapText(g, d) {
    const n = g.others.length;
    return [
      `Competitor gap: ${g.me.name}, "${g.keyword}" (top ${n} around the business)`,
      ...d.rows.map(([k, you, avg, dg]) => `${k}: you ${fmt(you, k === "Rating" ? 1 : 0)}, average ${fmt(avg, dg)}`),
      "", "Categories they use that you don't:", ...(d.cats.length ? d.cats.map(([c, k]) => `- ${c} (${k} of ${n})`) : ["- none"]),
      "", "Attributes they show that you don't:", ...(d.attrs.length ? d.attrs.map(([c, k]) => `- ${c} (${k} of ${n})`) : ["- none"]),
    ].join("\n");
  }
  function gapCsv(g, d) {
    const lines = [P.csvLine(["Type", "Item", "Competitors using it", `Out of`])];
    for (const [c, k] of d.cats) lines.push(P.csvLine(["Category", c, k, g.others.length]));
    for (const [c, k] of d.attrs) lines.push(P.csvLine(["Attribute", c, k, g.others.length]));
    lines.push("", P.csvLine(["#", "Business", "Categories", "Rating", "Reviews", "Hours a week", "Website", "Phone"]));
    g.others.forEach((o, i) => lines.push(P.csvLine([i + 1, o.name, o.categories.join("; "), o.rating, o.reviews, o.hoursPerWeek, o.website, o.phone])));
    download(`Competitor gap - ${g.me.name} - ${g.keyword} - ${fileDay()}.csv`, lines.join("\r\n"));
  }

  // ---------- search results: badges and summary ----------
  async function loadSearch() {
    const s = P.searchOf(location.href);
    if (!s || !s.view) return;
    const box = mapBox();
    const key = `${s.q}|${s.view.lat.toFixed(3)}|${s.view.lng.toFixed(3)}|${Math.round(s.view.zoom)}`;
    if (key === state.searchKey) return;
    state.searchKey = key;
    const span = P.metersPerPx(s.view.lat, s.view.zoom) * (box ? box.width : innerWidth);
    const r = await send({ type: "maps-search", q: s.q, near: { lat: s.view.lat, lng: s.view.lng, span }, gap: 0 });
    if (state.searchKey !== key) return;
    state.search = r.ok ? { q: s.q, places: r.places, byId: new Map(r.places.map((x) => [x.featureId.toLowerCase(), x])) } : null;
    state.searchError = r.ok ? "" : r.error;
    annotate();
    render();
    fillMissing();
  }

  /**
   * Results in the list that our search did not return (the list Google shows you can differ a little):
   * each is read once more by its own name, near its own pin, a gentle second apart.
   */
  let filling = false;
  async function fillMissing() {
    if (filling || !state.search) return;
    filling = true;
    try {
      const tried = state.search.tried || (state.search.tried = new Set());
      for (let n = 0; n < 30; n++) {
        const s = state.search;
        if (!s || state.mode !== "search" || !state.on) break;
        const next = listedResults().find((r) => !r.ad && r.featureId && r.lat != null && !s.byId.has(r.featureId) && !tried.has(r.featureId));
        if (!next) break;
        tried.add(next.featureId);
        const r = await send({ type: "maps-search", q: next.name, near: { lat: next.lat, lng: next.lng, span: 600 }, gap: 900 });
        if (state.search !== s) break;
        const hit = r.ok ? r.places.find((x) => x.featureId.toLowerCase() === next.featureId) : null;
        if (hit) { s.byId.set(next.featureId, hit); annotate(); if (state.tab === "search") render(); }
        if (r.limit) break;
      }
    } finally {
      filling = false;
    }
  }

  /** The results in the list as Google shows them: position (ads apart), name, feature ID. */
  function listedResults() {
    const feed = document.querySelector('div[role="feed"]');
    if (!feed) return [];
    const out = [];
    let pos = 0;
    for (const a of feed.querySelectorAll("a[href*='/maps/place/']")) {
      const card = a.closest('[role="article"]') || a.parentElement;
      if (!card) continue;
      const ad = /\bSponsored\b/.test((card.textContent || "").slice(0, 300));
      const pl = P.placeOf(a.href);
      out.push({ card, ad, position: ad ? null : ++pos, name: a.getAttribute("aria-label") || "", featureId: pl ? pl.featureId : "", lat: pl?.lat, lng: pl?.lng, placeId: pl?.placeId || "" });
    }
    return out;
  }

  function annotate() {
    if (state.mode !== "search" || !state.on) return;
    for (const r of listedResults()) {
      let b = r.card.querySelector(":scope > .pgx-badge");
      const info = state.search?.byId.get(r.featureId);
      const label = r.ad ? "Ad" : `#${r.position}`;
      const cats = info ? info.categories.slice(0, 3).join(" · ") + (info.categories.length > 3 ? ` +${info.categories.length - 3}` : "") : "";
      const want = `${label}|${cats}`;
      if (b && b.dataset.v === want) continue;
      if (!b) {
        b = document.createElement("div");
        b.className = "pgx-badge";
        b.style.cssText = "position:relative;z-index:2;display:flex;gap:6px;align-items:baseline;margin:2px 16px 8px 24px;font:12px/1.35 system-ui,sans-serif;color:#334155;pointer-events:none";
        r.card.append(b);
      }
      b.dataset.v = want;
      b.replaceChildren(
        h("span", { style: `flex:none;border-radius:999px;padding:1px 7px;font-weight:700;color:#fff;background:${r.ad ? "#64748b" : "#0b5cd5"}`, text: label }),
        h("span", { style: "min-width:0", text: cats }));
    }
  }
  let annotateTimer = 0;
  new MutationObserver(() => {
    if (state.mode !== "search") return;
    clearTimeout(annotateTimer);
    annotateTimer = setTimeout(() => { annotate(); if (state.tab === "search") render(); fillMissing(); }, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });

  function searchView() {
    const rows = listedResults();
    const s = state.search;
    const info = rows.map((r) => ({ ...r, d: s?.byId.get(r.featureId) || null }));
    const organic = info.filter((r) => !r.ad);
    const rated = organic.map((r) => r.d?.rating).filter((x) => x != null);
    const revs = organic.map((r) => r.d?.reviews).filter((x) => x != null);
    const cats = new Map();
    for (const r of organic) for (const c of r.d?.categories || []) cats.set(c, (cats.get(c) || 0) + 1);
    return h("div", { class: "pad" },
      h("p", {}, h("b", { text: `"${P.searchOf(location.href)?.q || ""}"` }), ` · ${organic.length} results in the list${info.length - organic.length ? `, ${info.length - organic.length} ads` : ""}`),
      state.searchError ? h("p", { class: "err", text: state.searchError }) : null,
      h("div", { class: "stats" },
        stat("Avg rating", rated.length ? (rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1) : "–"),
        stat("Avg reviews", revs.length ? fmt(revs.reduce((a, b) => a + b, 0) / revs.length) : "–"),
        stat("Most reviews", revs.length ? fmt(Math.max(...revs)) : "–")),
      cats.size ? section("Categories in these results", true, h("ul", { class: "cnt" }, [...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c, k]) => h("li", {}, h("span", { text: c }), h("small", { text: `${k} of ${organic.length}` }))))) : null,
      h("p", { class: "muted", text: "Positions follow the list as Google shows it to you; ads are not counted. Scroll the list to load more results: each new one gets its position and categories." }),
      h("button", { type: "button", class: "btn", onclick: () => exportSearch(info) }, "Export CSV"));
  }
  function exportSearch(info) {
    const lines = [P.csvLine(["Position", "Name", "Ad", "Categories", "Rating", "Reviews", "Website", "Phone", "Address", "CID", "Place ID", "Latitude", "Longitude"])];
    for (const r of info) {
      const d = r.d;
      lines.push(P.csvLine([r.position ?? "", r.name, r.ad ? "yes" : "", d ? d.categories.join("; ") : "", d?.rating, d?.reviews, d?.website, d?.phone, d?.address,
        d?.cid || (r.featureId ? P.hexToCid(r.featureId.split(":")[1]) : ""), d?.placeId || r.placeId, r.lat ?? d?.lat, r.lng ?? d?.lng]));
    }
    download(`Google Maps results - ${P.searchOf(location.href)?.q || "search"} - ${fileDay()}.csv`, lines.join("\r\n"));
  }

  // ---------- rendering ----------
  function render() {
    host.hidden = !state.on;
    pill.hidden = state.open;
    panel.hidden = !state.open;
    if (!state.on || !state.open) return;
    const tabs = state.mode === "place"
      ? [["profile", "Profile"], ["grid", "Rank grid"], ["gap", "Competitor gap"]]
      : state.mode === "search" ? [["search", "Search results"]] : [];
    if (tabs.length && !tabs.some(([k]) => k === state.tab)) state.tab = tabs[0][0];
    const scrollTop = panel.querySelector(".body")?.scrollTop ?? 0;
    const active = root.activeElement;
    // keep typing in an input that is being edited: render the rest later
    if (active && /^(INPUT|SELECT)$/.test(active.tagName) && panel.contains(active)) { pendingRender = true; return; }
    const body = state.mode === "place" ? (state.tab === "grid" ? gridView() : state.tab === "gap" ? gapView() : profileView())
      : state.mode === "search" ? searchView()
      : h("p", { class: "pad muted", text: "Open a business on Google Maps to see its profile, rank grid and competitor gap, or search (\"web design near me\") to see every result's position and categories." });
    panel.replaceChildren(
      h("header", {},
        h("b", { text: "PitchGix" }), h("span", { class: "muted", text: "Google Maps tools" }),
        h("button", { type: "button", class: "icon", title: "Turn off on Google Maps", "aria-label": "Turn off PitchGix on Google Maps", onclick: () => chrome.storage.local.set({ mapsOn: false }) }, "⏻"),
        h("button", { type: "button", class: "icon", title: "Hide the panel", "aria-label": "Hide the panel", onclick: () => { state.open = false; render(); } }, "–")),
      ...(tabs.length > 1 ? [h("nav", { class: "tabs", role: "tablist" }, tabs.map(([k, label]) => h("button", { type: "button", role: "tab", "aria-selected": String(state.tab === k), onclick: () => { state.tab = k; render(); } }, label)))] : []),
      h("div", { class: "body" }, body));
    const b = panel.querySelector(".body");
    if (b) b.scrollTop = scrollTop;
  }
  let pendingRender = false;
  root.addEventListener("focusout", () => setTimeout(() => { if (pendingRender) { pendingRender = false; render(); } }, 0));

  // ---------- following Google Maps as it changes page ----------
  function onUrl() {
    const href = location.href;
    const changed = href !== state.href;
    state.href = href;
    const pl = P.placeOf(href);
    const mode = pl ? "place" : /\/maps\/search\//.test(href) ? "search" : "other";
    if (mode !== state.mode) { state.mode = mode; state.tab = mode === "search" ? "search" : state.tab === "search" ? "profile" : state.tab; }
    if (pl && (!state.place || pl.featureId !== state.place.featureId)) {
      state.place = pl;
      state.claimed = null;
      state.quick = null;
      state.sent = null;
      state.gridSave = null;
      if (!state.scanning) state.scan = state.history.find((x) => x.featureId === pl.featureId) || null;
      loadDetail();
    } else if (pl && state.place && pl.lat != null) {
      state.place.lat = state.place.lat ?? pl.lat;
      state.place.lng = state.place.lng ?? pl.lng;
    }
    if (mode === "search") loadSearch();
    if (changed) { drawPins(); render(); }
  }

  setInterval(() => {
    if (!state.on) return;
    if (location.href !== state.href) onUrl();
    // the map stopped moving: draw the pins where they belong now
    if (layer.style.opacity === "0" && Date.now() - movedAt > 700) { drawPins(); layer.style.opacity = "1"; }
    if (state.mode === "place" && state.claimed == null) {
      const c = readClaimed();
      if (c != null) { state.claimed = c; if (state.tab === "profile") render(); }
    }
  }, 350);

  chrome.storage.onChanged.addListener((ch) => {
    if (ch.mapsOn) { state.on = ch.mapsOn.newValue !== false; if (!state.on) { layer.replaceChildren(); document.querySelectorAll(".pgx-badge").forEach((b) => b.remove()); } else { state.href = ""; onUrl(); } render(); }
    if (ch.delayMs) { state.delayMs = Number(ch.delayMs.newValue) || 1500; }
  });

  chrome.storage.local.get(null).then((all) => {
    state.on = all.mapsOn !== false;
    state.delayMs = Number(all.delayMs) || 1500;
    state.history = Array.isArray(all.scans) ? all.scans : [];
    kwCache = Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith("kw:")).map(([k, v]) => [k === "kw:last" ? "last" : k, v]));
    onUrl();
    render();
  });

  function CSS() {
    return `
:host { all: initial; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.panel { position: fixed; top: 70px; right: 12px; width: 372px; max-height: calc(100vh - 96px); display: flex; flex-direction: column; z-index: 2147483000;
  font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #fff; border-radius: 14px; box-shadow: 0 10px 32px rgb(15 23 42 / .22), 0 0 0 1px rgb(15 23 42 / .06); overflow: hidden; }
.pill { position: fixed; top: 70px; right: 12px; z-index: 2147483000; border: 0; border-radius: 999px; padding: 8px 14px; background: #0b5cd5; color: #fff; font: 600 13px system-ui, sans-serif; box-shadow: 0 6px 18px rgb(11 92 213 / .35); cursor: pointer; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #0a1730; color: #fff; }
header b { font-size: 14px; } header .muted { color: #9fb3d1; flex: 1; }
.icon { border: 0; background: rgb(255 255 255 / .1); color: #fff; width: 26px; height: 26px; border-radius: 8px; cursor: pointer; font-size: 14px; line-height: 1; }
.icon:hover { background: rgb(255 255 255 / .2); }
.tabs { display: flex; border-bottom: 1px solid #e2e8f0; padding: 0 6px; }
.tabs button { flex: 1; border: 0; background: none; padding: 9px 4px; font: 600 12.5px system-ui, sans-serif; color: #64748b; cursor: pointer; border-bottom: 2px solid transparent; }
.tabs button[aria-selected="true"] { color: #0b5cd5; border-color: #0b5cd5; }
.body { overflow: auto; padding-bottom: 10px; }
.pad { padding: 8px 12px; }
.muted { color: #64748b; } .small { font-size: 11.5px; }
.err { color: #b91c1c; } .ok { color: #047857; }
p { margin: 4px 0; }
h2 { margin: 0; font-size: 16px; line-height: 1.25; }
a { color: #0b5cd5; }
.hero { display: flex; gap: 12px; align-items: center; padding: 12px; }
.ring { width: 76px; height: 76px; flex: none; } .ring text { font: 700 20px system-ui, sans-serif; fill: #0f172a; }
.grow { flex: 1; min-width: 0; }
.row { display: flex; gap: 6px; align-items: center; } .wrap { flex-wrap: wrap; margin-top: 8px; }
.btn { border: 1px solid #cbd5e1; background: #fff; color: #1e293b; border-radius: 8px; padding: 6px 10px; font: 600 12.5px system-ui, sans-serif; cursor: pointer; white-space: nowrap; }
.btn:hover { border-color: #94a3b8; } .btn:disabled { opacity: .55; cursor: default; }
.btn.primary { background: #0b5cd5; border-color: #0b5cd5; color: #fff; } .btn.danger { background: #b91c1c; border-color: #b91c1c; color: #fff; }
.btn.wide { width: 100%; padding: 8px; }
.mini { border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 6px; padding: 1px 7px; font: 11.5px system-ui, sans-serif; cursor: pointer; color: #334155; }
.link { border: 0; background: none; color: #0b5cd5; padding: 0; font: inherit; text-align: left; cursor: pointer; }
input, select { font: 13px system-ui, sans-serif; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 8px; padding: 6px 8px; background: #fff; min-width: 0; }
input { flex: 1; width: 100%; } select { flex: 1; }
input:focus, select:focus, button:focus-visible { outline: 2px solid #0b5cd5; outline-offset: 1px; }
.grid-form { display: grid; gap: 6px; }
.quick { margin: 4px 12px 8px; padding: 10px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc; display: grid; gap: 6px; }
.quick label { font-weight: 600; font-size: 12px; color: #334155; }
.big { font: 700 18px system-ui, sans-serif; }
.mini-list { margin: 4px 0; padding-left: 20px; } .mini-list li { margin: 1px 0; } .you { font-weight: 700; color: #0b5cd5; }
.sec { border-top: 1px solid #eef2f7; } .sec summary { padding: 9px 12px; font-weight: 600; cursor: pointer; list-style-position: inside; }
.secb { padding: 0 12px 10px; }
.ck { list-style: none; margin: 0; padding: 0; } .ck li { display: flex; gap: 8px; align-items: flex-start; padding: 4px 0; border-bottom: 1px solid #f1f5f9; }
.ck small { display: block; color: #64748b; overflow-wrap: anywhere; }
.mk { flex: none; width: 18px; height: 18px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #fff; margin-top: 1px; }
.mk.ok { background: #059669; } .mk.no { background: #dc2626; } .mk.na { background: #cbd5e1; }
.chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 4px 0; }
.chip { border-radius: 999px; padding: 2px 9px; background: #f1f5f9; color: #334155; font-size: 12px; } .chip.main { background: #e8f0fe; color: #0b5cd5; font-weight: 600; }
.chip.ok { background: #ecfdf5; color: #047857; } .chip.off { background: #f8fafc; color: #94a3b8; text-decoration: line-through; }
.tbl { width: 100%; border-collapse: collapse; font-size: 12.5px; } .tbl td, .tbl th { padding: 4px 6px; border-bottom: 1px solid #f1f5f9; text-align: left; }
.tbl th { color: #64748b; font-weight: 600; font-size: 11.5px; } .tbl td + td, .tbl th + th { text-align: right; }
.tbl tr.today td { font-weight: 700; } .tbl tr.you td { font-weight: 700; color: #0b5cd5; } .tbl tr.low td:nth-child(2) { color: #b91c1c; font-weight: 700; }
.lead td:first-child { max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.desc { white-space: pre-line; color: #334155; }
.idrow { display: grid; grid-template-columns: 74px 1fr auto; gap: 6px; align-items: center; padding: 3px 0; }
.idrow .k { color: #64748b; font-size: 12px; } .idrow code { font: 11.5px ui-monospace, Consolas, monospace; overflow-wrap: anywhere; color: #0f172a; }
.bar { height: 6px; border-radius: 99px; background: #e2e8f0; overflow: hidden; margin: 4px 0; } .bar i { display: block; height: 100%; background: #0b5cd5; transition: width .3s; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 8px 0; }
.stat { border: 1px solid #e2e8f0; border-radius: 9px; padding: 6px 8px; } .stat small { display: block; color: #64748b; font-size: 11px; } .stat b { font: 700 15px system-ui, sans-serif; }
.up { color: #047857; font-weight: 700; } .down { color: #b91c1c; font-weight: 700; }
.hist { list-style: none; margin: 0; padding: 0; } .hist li { display: flex; gap: 6px; justify-content: space-between; padding: 3px 0; }
.cnt { list-style: none; margin: 0; padding: 0; } .cnt li { display: flex; justify-content: space-between; gap: 8px; padding: 3px 0; border-bottom: 1px solid #f1f5f9; } .cnt small { color: #64748b; white-space: nowrap; }
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147482000; transition: opacity .15s; }
.pin { position: absolute; pointer-events: auto; border-radius: 50%; border: 2px solid #fff; color: #fff; font-family: system-ui, sans-serif; font-weight: 700; display: flex; align-items: center; justify-content: center;
  box-shadow: 0 1px 4px rgb(0 0 0 / .4); cursor: pointer; padding: 0; line-height: 1; }
.pin.mid { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #0f172a; }
.tip { position: fixed; z-index: 2147483001; width: 250px; background: #fff; color: #0f172a; border-radius: 10px; padding: 10px 12px; font: 12.5px/1.4 system-ui, sans-serif; box-shadow: 0 8px 24px rgb(15 23 42 / .25); }
.tip ol { margin: 6px 0; padding-left: 18px; } .tip small { color: #64748b; }
`;
  }
})();
