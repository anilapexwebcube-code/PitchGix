"use client";
// 3D map for the GMB section: an example 5 x 5 rank grid around a business, with "Use my location".
// MapLibre loads only when the section comes near. Map data: OpenFreeMap / OpenStreetMap (credit in the ⓘ button).
import { useEffect, useRef } from "react";
import type { GeoJSONSource, Map as MlMap, Marker, StyleSpecification } from "maplibre-gl";

const RANKS = [[9, 7, 6, 8, 14], [5, 3, 2, 4, 11], [4, 2, 1, 3, 12], [7, 3, 2, 6, 17], [13, 9, 8, 15, 0]];
const D_LON = 0.0034, D_LAT = 0.0026;
const band = (r: number) => (r === 0 ? "none" : r <= 3 ? "top" : r <= 10 ? "near" : "far");
const isLight = () => !document.documentElement.classList.contains("dark");
const styleUrl = () => (isLight() ? "https://tiles.openfreemap.org/styles/liberty" : "https://tiles.openfreemap.org/styles/dark");

export function GmbMap() {
  const mapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const msgRef = useRef<HTMLParagraphElement>(null);
  const tagRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = mapRef.current!, btn = btnRef.current!, msg = msgRef.current!, tag = tagRef.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let map: MlMap | null = null, disposed = false;
    let center: [number, number] = [-73.9855, 40.758], isYou = false;
    let pinMarkers: Marker[] = [], homeMarker: Marker | null = null;
    let spinning = false, spinRaf = 0, inView = false, userMoved = false;
    const offs: (() => void)[] = [];

    const at = (r: number, c: number): [number, number] => [center[0] + (c - 2) * D_LON, center[1] - (r - 2) * D_LAT];

    function gridGeo() {
      const lines = [];
      for (let i = 0; i < 5; i++) {
        lines.push({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: [at(i, 0), at(i, 4)] } });
        lines.push({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: [at(0, i), at(4, i)] } });
      }
      const p = 2.5, [x, y] = center;
      const ring = [[x - p * D_LON, y + p * D_LAT], [x + p * D_LON, y + p * D_LAT], [x + p * D_LON, y - p * D_LAT], [x - p * D_LON, y - p * D_LAT], [x - p * D_LON, y + p * D_LAT]];
      return {
        lines: { type: "FeatureCollection" as const, features: lines },
        area: { type: "FeatureCollection" as const, features: [{ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [ring] } }] },
      };
    }

    function addLayers() {
      if (!map) return;
      const L = isLight();
      const layers = (map.getStyle() as StyleSpecification).layers || [];
      const labelLayer = layers.find((l) => l.type === "symbol" && l.layout && "text-field" in l.layout);
      const before = labelLayer?.id;
      // Hide shop and transit icons so the rank pins stay readable.
      for (const l of layers) {
        const srcLayer = "source-layer" in l ? l["source-layer"] : undefined;
        if (l.type === "symbol" && (srcLayer === "poi" || srcLayer === "aerodrome_label" || /poi|transit|rail|station/i.test(l.id))) {
          map.setLayoutProperty(l.id, "visibility", "none");
        }
      }
      // The light style ships its own 3D buildings; the dark one needs them added.
      if (!map.getLayer("building-3d") && !map.getLayer("pgx-3d")) {
        map.addLayer({
          id: "pgx-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 13,
          paint: {
            "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 0], 0, "#1b2340", 60, "#262f57", 200, "#353a78"],
            "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 13, 0, 14.2, ["coalesce", ["get", "render_height"], 0]],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.92,
            "fill-extrusion-vertical-gradient": true,
          },
        }, before);
      }
      const g = gridGeo();
      const area = map.getSource("pgx-area") as GeoJSONSource | undefined;
      if (area) { area.setData(g.area); (map.getSource("pgx-grid") as GeoJSONSource).setData(g.lines); return; }
      map.addSource("pgx-area", { type: "geojson", data: g.area });
      map.addSource("pgx-grid", { type: "geojson", data: g.lines });
      map.addLayer({ id: "pgx-area-fill", type: "fill", source: "pgx-area", paint: { "fill-color": L ? "#5b3ff0" : "#7b61ff", "fill-opacity": L ? 0.06 : 0.1 } }, before);
      map.addLayer({ id: "pgx-area-line", type: "line", source: "pgx-area", paint: { "line-color": L ? "#5b3ff0" : "#9b87ff", "line-width": 1.5, "line-opacity": 0.6 } });
      map.addLayer({ id: "pgx-grid-line", type: "line", source: "pgx-grid", paint: { "line-color": L ? "#5b3ff0" : "#a5f3fc", "line-width": 1, "line-opacity": L ? 0.35 : 0.3, "line-dasharray": [2, 3] } });
      try {
        map.setSky(L
          ? { "sky-color": "#cfe3ff", "horizon-color": "#eef3ff", "fog-color": "#f4f6fd", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.25 }
          : { "sky-color": "#070b1c", "horizon-color": "#1b1f4a", "fog-color": "#0a0f24", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.3 });
      } catch { /* sky is decoration only */ }
    }

    function homeEl() {
      const w = document.createElement("div");
      w.className = "home" + (isYou ? " you" : "");
      w.setAttribute("aria-hidden", "true");
      const icon = isYou
        ? '<circle cx="23" cy="20" r="6.5" fill="#fff"/><path d="M12.5 33.5c1.8-5 5.8-7.5 10.5-7.5s8.7 2.5 10.5 7.5" fill="#fff"/>'
        : '<path d="M14 17h18l-1.6-5H15.6z" fill="#fff"/><path d="M15 19v11h16V19" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><rect x="20.5" y="23" width="5" height="7" rx="1" fill="#fff"/>';
      const fill = isYou ? "url(#pgxYou)" : "url(#pgxHome)";
      w.innerHTML =
        '<span class="home-tag"><b>1</b>' + (isYou ? "Your location" : "Your business") + "</span>" +
        '<svg class="home-pin" viewBox="0 0 46 56"><defs>' +
        '<linearGradient id="pgxHome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7b61ff"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>' +
        '<linearGradient id="pgxYou" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b82f6"/><stop offset="1" stop-color="#06b6d4"/></linearGradient></defs>' +
        '<path d="M23 54C23 54 4 34.5 4 21.5A19 19 0 0 1 42 21.5C42 34.5 23 54 23 54Z" fill="' + fill + '" stroke="#fff" stroke-width="2.5"/>' +
        icon + '</svg><span class="home-pulse"></span>';
      return w;
    }

    function placeMarkers(ml: typeof import("maplibre-gl")) {
      if (!map) return;
      pinMarkers.forEach((m) => m.remove());
      pinMarkers = [];
      homeMarker?.remove();
      RANKS.forEach((row, r) => row.forEach((rank, c) => {
        if (r === 2 && c === 2) return;
        const w = document.createElement("div");
        w.className = "pw";
        const d = document.createElement("div");
        d.className = "pin " + band(rank);
        d.style.setProperty("--d", Math.max(Math.abs(r - 2), Math.abs(c - 2)) * 160 + 200 + "ms");
        d.textContent = rank === 0 ? "20+" : String(rank);
        d.setAttribute("aria-hidden", "true");
        w.appendChild(d);
        pinMarkers.push(new ml.Marker({ element: w }).setLngLat(at(r, c)).addTo(map!));
      }));
      homeMarker = new ml.Marker({ element: homeEl(), anchor: "bottom" }).setLngLat(center).addTo(map);
    }

    function spin() {
      if (!spinning || !map) return;
      map.setBearing(map.getBearing() - 0.03);
      spinRaf = requestAnimationFrame(spin);
    }
    function setSpin() {
      const should = !reduce && inView && !userMoved && !document.hidden && !!map && map.loaded();
      if (should && !spinning) { spinning = true; spin(); }
      if (!should && spinning) { spinning = false; cancelAnimationFrame(spinRaf); }
    }

    async function start() {
      const ml = await import("maplibre-gl");
      if (disposed) return;
      const Z = el.clientWidth < 560 ? 13.25 : 14.3;
      map = new ml.Map({
        container: el, style: styleUrl(), center, zoom: Z, pitch: reduce ? 58 : 25, bearing: reduce ? -28 : 0,
        maxPitch: 75, attributionControl: { compact: true }, canvasContextAttributes: { antialias: true },
      });
      map.scrollZoom.disable();
      map.addControl(new ml.NavigationControl({ showCompass: true, visualizePitch: true }), "bottom-right");
      map.on("style.load", addLayers);
      const moved = () => { userMoved = true; setSpin(); };
      for (const ev of ["mousedown", "touchstart", "wheel"] as const) {
        el.addEventListener(ev, moved, { passive: true });
        offs.push(() => el.removeEventListener(ev, moved));
      }
      placeMarkers(ml);
      map.once("idle", () => {
        el.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        if (reduce || !map) return;
        map.easeTo({ pitch: 60, bearing: -28, zoom: Z + 0.1, duration: 2600 });
        map.once("moveend", setSpin);
      });
      const mo = new MutationObserver(() => map?.setStyle(styleUrl()));
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      const io = new IntersectionObserver((e) => { inView = e[0].isIntersecting; setSpin(); });
      io.observe(el);
      document.addEventListener("visibilitychange", setSpin);
      offs.push(() => { mo.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", setSpin); });

      const say = (text: string) => { msg.textContent = text; msg.hidden = !text; };
      const locate = () => {
        if (!map) return;
        if (!("geolocation" in navigator)) { say("This browser cannot share a location."); return; }
        btn.setAttribute("aria-busy", "true");
        say("");
        navigator.geolocation.getCurrentPosition((pos) => {
          btn.removeAttribute("aria-busy");
          if (!map) return;
          center = [pos.coords.longitude, pos.coords.latitude];
          isYou = true;
          userMoved = true; setSpin();
          tag.textContent = "Example scan around you";
          addLayers();
          placeMarkers(ml);
          map.flyTo({ center, zoom: el.clientWidth < 560 ? 13.35 : 14.4, pitch: 60, bearing: -20, duration: reduce ? 0 : 3200, essential: true });
        }, (err) => {
          btn.removeAttribute("aria-busy");
          say(err.code === 1 ? "Location is blocked. Allow it for this site in your browser, then try again." : "Could not find your location. Try again in a moment.");
        }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
      };
      btn.addEventListener("click", locate);
      offs.push(() => btn.removeEventListener("click", locate));
    }

    const near = new IntersectionObserver((entries, obs) => {
      if (entries[0].isIntersecting) { obs.disconnect(); void start(); }
    }, { rootMargin: "400px" });
    near.observe(el);

    return () => {
      disposed = true;
      near.disconnect();
      cancelAnimationFrame(spinRaf);
      offs.forEach((f) => f());
      map?.remove();
      map = null;
    };
  }, []);

  return (
    <div className="map-card">
      <div id="map" ref={mapRef} role="img" aria-label="3D map with an example 5 by 5 grid of Google Maps rank positions around a business" />
      <div className="map-legend" aria-hidden="true">
        <span><i style={{ background: "#10b981" }} />Top 3</span>
        <span><i style={{ background: "#f59e0b" }} />4 to 10</span>
        <span><i style={{ background: "#ef4444" }} />11 to 20</span>
        <span><i style={{ background: "#64748b" }} />Not in top 20</span>
      </div>
      <div className="map-kw"><small ref={tagRef}>Example scan</small>&quot;coffee shop near me&quot;</div>
      <button className="locate-btn" ref={btnRef} type="button">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.5" fill="currentColor" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
        Use my location
      </button>
      <p className="locate-msg" ref={msgRef} role="status" hidden />
    </div>
  );
}
