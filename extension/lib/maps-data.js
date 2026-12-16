// Google Maps data for the PitchGix extension: reading Google's search answer, map maths and grid
// numbers. Loaded by the background worker (importScripts) and by the Google Maps content script.
// The answer format is Google's own and undocumented: every field is read defensively.
(function (root) {
  "use strict";

  /** Safe nested read: at(x, 4, 7) is x[4][7], or undefined when any step is missing. */
  function at(x, ...path) {
    let cur = x;
    for (const i of path) {
      if (!Array.isArray(cur)) return undefined;
      cur = cur[i];
    }
    return cur;
  }
  const text = (v) => (typeof v === "string" ? v.trim() : "");
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const list = (v) => (Array.isArray(v) ? v : []);

  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  /** Minutes open in one day from Google's intervals ([text, [[open h, m], [close h, m]]] each). */
  function dayMinutes(intervals) {
    let total = 0;
    for (const iv of intervals) {
      const label = text(at(iv, 0));
      if (/open 24 hours/i.test(label)) return 1440;
      if (/^closed$/i.test(label)) continue;
      const open = at(iv, 1, 0), close = at(iv, 1, 1);
      if (!Array.isArray(open) || !Array.isArray(close) || typeof open[0] !== "number" || typeof close[0] !== "number") return null;
      const o = open[0] * 60 + (num(open[1]) ?? 0);
      let c = close[0] * 60 + (num(close[1]) ?? 0);
      if (c <= o) c += 1440;
      total += c - o;
    }
    return Math.min(total, 1440);
  }

  function readHours(info) {
    const out = [];
    for (const r of list(at(info, 203, 0))) {
      const day = text(at(r, 0));
      if (!DAYS.includes(day)) continue;
      const intervals = list(at(r, 3));
      out.push({ day, text: intervals.map((iv) => text(at(iv, 0))).filter(Boolean).join(", ").replace(/ /g, " "), minutes: dayMinutes(intervals) });
    }
    return out.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day));
  }

  function readAttributes(info) {
    const out = [];
    for (const g of list(at(info, 100, 1))) {
      const group = text(at(g, 1));
      for (const it of list(at(g, 2))) {
        const label = text(at(it, 1));
        const v = at(it, 2, 1, 0, 0);
        if (label && (v === 0 || v === 1)) out.push({ group, label, on: v === 1 });
      }
    }
    return out;
  }

  function hexToCid(hex) {
    try { return /^0x[0-9a-f]+$/i.test(hex) ? BigInt(hex).toString() : ""; } catch { return ""; }
  }

  /** One listing from a search result row. */
  function toPlace(info) {
    const name = text(at(info, 11));
    if (!name) return null;
    const featureId = text(at(info, 10));
    const placeId = text(at(info, 78));
    const cid = hexToCid(featureId.split(":")[1] || "");
    const cats = list(at(info, 13)).filter((c) => typeof c === "string");
    const website = text(at(info, 7, 0));
    const hours = readHours(info);
    const week = hours.length === 7 && hours.every((h) => h.minutes != null) ? Math.round(hours.reduce((s, h) => s + h.minutes, 0) / 60) : null;
    return {
      name,
      featureId,
      placeId,
      cid,
      address: text(at(info, 39)) || text(at(info, 18)),
      city: text(at(info, 183, 1, 3)),
      phone: text(at(info, 178, 0, 0)),
      website: /^https?:\/\//i.test(website) ? website : "",
      categories: cats,
      rating: num(at(info, 4, 7)),
      reviews: num(at(info, 4, 8)),
      hoursSet: Array.isArray(at(info, 203)),
      hours,
      hoursPerWeek: week,
      description: text(at(info, 154, 0, 0)).slice(0, 1000),
      attributes: readAttributes(info),
      highlights: [...new Set(list(at(info, 196, 1)).map((h) => text(at(h, 1, 0))).filter(Boolean))],
      lat: num(at(info, 9, 2)),
      lng: num(at(info, 9, 3)),
    };
  }

  /** Google Maps search address; `near` centres the map on a point, `span` = metres the map shows across. */
  function searchUrl(q, near) {
    let url = `https://www.google.com/search?tbm=map&hl=en&gl=in&q=${encodeURIComponent(String(q).trim().slice(0, 200))}`;
    if (near) url += `&pb=!4m8!1m3!1d${Math.round(near.span)}!2d${near.lng.toFixed(7)}!3d${near.lat.toFixed(7)}!3m2!1i1024!2i768!4f13.1!7i20!10b1`;
    return url;
  }

  /** The listings in a search answer, in Google's order (at most 20). */
  function parseSearch(raw) {
    let data;
    try { data = JSON.parse(raw.slice(raw.indexOf("\n") + 1).replace(/\/\*""\*\/\s*$/, "")); }
    catch { throw new Error("Google Maps answered in a form this extension cannot read."); }
    const seen = new Set();
    const out = [];
    for (const row of list(at(data, 0, 1))) {
      const p = toPlace(at(row, 14));
      if (!p) continue;
      const key = p.featureId || p.placeId || `${p.name}|${p.address}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(p);
    }
    return out.slice(0, 20);
  }

  // ---------- map maths (Web Mercator, 256 px tiles) ----------
  const TILE = 256;
  function worldPx(lat, lng, z) {
    const scale = TILE * 2 ** z;
    const s = Math.sin((lat * Math.PI) / 180);
    return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale };
  }
  function fromWorldPx(x, y, z) {
    const scale = TILE * 2 ** z;
    const lng = (x / scale) * 360 - 180;
    const n = Math.PI - (2 * Math.PI * y) / scale;
    return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lng };
  }
  const metersPerPx = (lat, z) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;

  /** Centre and zoom of the map from a Google Maps address ("/@26.80,75.85,14z"), or null (satellite "m" views too). */
  function viewOf(href) {
    const m = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)z/.exec(href);
    return m ? { lat: +m[1], lng: +m[2], zoom: +m[3] } : null;
  }

  /** The business a /maps/place/ address points at: name, feature ID, pin, Knowledge Graph ID, place ID. */
  function placeOf(href) {
    let u;
    try { u = new URL(href); } catch { return null; }
    const m = /\/maps\/place\/([^/]+)/.exec(u.pathname);
    if (!m) return null;
    const data = decodeURIComponent(u.pathname + u.search);
    const fid = /!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i.exec(data);
    const pin = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(data);
    const kg = /!16s(\/g\/[A-Za-z0-9_]+|\/m\/[A-Za-z0-9_]+)/.exec(data);
    const pid = /!19s(ChIJ[A-Za-z0-9_-]+)/.exec(data);
    let name = m[1];
    try { name = decodeURIComponent(name.replace(/\+/g, " ")); } catch { /* keep */ }
    if (!fid) return null;
    return {
      name, featureId: fid[1].toLowerCase(), cid: hexToCid(fid[1].split(":")[1]),
      lat: pin ? +pin[1] : null, lng: pin ? +pin[2] : null, kgId: kg ? kg[1] : "", placeId: pid ? pid[1] : "",
    };
  }

  /** What a Maps search address searches: the words and the map view. */
  function searchOf(href) {
    let u;
    try { u = new URL(href); } catch { return null; }
    const m = /\/maps\/search\/([^/]+)/.exec(u.pathname);
    if (!m) return null;
    let q = m[1];
    try { q = decodeURIComponent(q.replace(/\+/g, " ")); } catch { /* keep */ }
    return { q, view: viewOf(href) };
  }

  // ---------- grid ----------
  /** size × size points, spacingM apart, centred on lat/lng (row 0 = north). */
  function gridPoints(lat, lng, size, spacingM) {
    const half = (size - 1) / 2;
    const dLat = spacingM / 111320;
    const dLng = spacingM / (111320 * Math.cos((lat * Math.PI) / 180));
    const out = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        out.push({ row, col, lat: +(lat + (half - row) * dLat).toFixed(7), lng: +(lng + (col - half) * dLng).toFixed(7) });
      }
    }
    return out;
  }

  /** Points for one result: #1 = 1, #10 = 0.55, #20 = 0.05, not in the top 20 = 0. */
  const pointValue = (pos) => (pos != null && pos <= 20 ? (21 - pos) / 20 : 0);

  function distanceKm(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /** Map share (0–100), average rank where found, average rank with absences as 21, top-3/10/20 counts. */
  function gridStats(scan) {
    const done = scan.points.filter((p) => !p.failed && p.position !== undefined);
    const found = done.filter((p) => p.position != null);
    const n = done.length || 1;
    const top3pts = done.filter((p) => p.position != null && p.position <= 3);
    let reach = null;
    if (top3pts.length) reach = Math.round(Math.max(...top3pts.map((p) => distanceKm(scan, p))) * 10) / 10;
    return {
      measured: done.length,
      solv: Math.round((done.reduce((s, p) => s + pointValue(p.position), 0) / n) * 1000) / 10,
      arp: found.length ? Math.round((found.reduce((s, p) => s + p.position, 0) / found.length) * 10) / 10 : null,
      atrp: done.length ? Math.round((done.reduce((s, p) => s + (p.position ?? 21), 0) / n) * 10) / 10 : null,
      top3: top3pts.length,
      top10: done.filter((p) => p.position != null && p.position <= 10).length,
      top20: found.length,
      best: found.length ? Math.min(...found.map((p) => p.position)) : null,
      top3ReachKm: reach,
    };
  }

  /** Every business seen across the grid: points found, average rank, map share. */
  function leaderboard(scan) {
    const done = scan.points.filter((p) => !p.failed && Array.isArray(p.all));
    const by = new Map();
    for (const p of done) {
      p.all.forEach((r, i) => {
        const key = r.id || r.name;
        const e = by.get(key) || { name: r.name, id: r.id, ranks: [] };
        e.ranks.push(i + 1);
        by.set(key, e);
      });
    }
    const n = done.length || 1;
    return [...by.values()].map((e) => ({
      name: e.name, id: e.id, found: e.ranks.length,
      arp: Math.round((e.ranks.reduce((s, x) => s + x, 0) / e.ranks.length) * 10) / 10,
      solv: Math.round((e.ranks.reduce((s, x) => s + pointValue(x), 0) / n) * 1000) / 10,
    })).sort((a, b) => b.solv - a.solv);
  }

  /** Colour of a grid pin: green top 3, yellow 4–10, orange 11–20, red not in the top 20, grey not measured. */
  function rankColor(pos, failed) {
    if (failed || pos === undefined) return "#94a3b8";
    if (pos == null || pos > 20) return "#dc2626";
    if (pos <= 3) return "#059669";
    if (pos <= 10) return "#ca8a04";
    return "#ea580c";
  }
  const rankLabel = (pos, failed) => (failed ? "?" : pos === undefined ? "…" : pos == null || pos > 20 ? "20+" : String(pos));

  /** A CSV line with every value quoted. */
  const csvLine = (cells) => cells.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",");

  root.PGX = {
    at, DAYS, toPlace, searchUrl, parseSearch, hexToCid, worldPx, fromWorldPx, metersPerPx, viewOf, placeOf, searchOf,
    gridPoints, pointValue, distanceKm, gridStats, leaderboard, rankColor, rankLabel, csvLine,
  };
})(globalThis);
