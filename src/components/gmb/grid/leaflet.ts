"use client";
// One Leaflet map in a box: OpenStreetMap streets, on a page that scrolls the wheel zooms only after a click.
import { useEffect, useState, type RefObject } from "react";
import "leaflet/dist/leaflet.css";
import type { DivIcon, Map as LMap, Marker } from "leaflet";
import { bizMark, metresPerPixel } from "@/lib/gmb/grid/marker";
import type { LatLng } from "@/lib/gmb/grid/types";

export type Leaflet = typeof import("leaflet");
export type MapState = { L: Leaflet; map: LMap };

export function useLeaflet(box: RefObject<HTMLDivElement | null>, start: { lat: number; lng: number; zoom: number }, zoomAt: "topleft" | "bottomright" = "topleft"): MapState | null {
  const [state, setState] = useState<MapState | null>(null);
  const [first] = useState(start);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false, map: LMap | null = null, watch: ResizeObserver | null = null;
    void import("leaflet").then((m) => {
      if (gone) return;
      const L = (m.default ?? m) as Leaflet;
      map = L.map(el, { scrollWheelZoom: false, zoomSnap: 0.25, doubleClickZoom: false, zoomControl: false }).setView([first.lat, first.lng], first.zoom);
      L.control.zoom({ position: zoomAt }).addTo(map);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      }).addTo(map);
      map.on("click focus", () => map?.scrollWheelZoom.enable());
      // nothing to scroll when the page fits the screen: the wheel can zoom at once
      map.on("mouseover", () => { if (document.documentElement.scrollHeight <= innerHeight + 2) map?.scrollWheelZoom.enable(); });
      map.on("mouseout", () => map?.scrollWheelZoom.disable());
      watch = new ResizeObserver(() => map?.invalidateSize());
      watch.observe(el);
      setState({ L, map });
    });
    return () => { gone = true; watch?.disconnect(); map?.remove(); setState(null); };
  }, [box, first, zoomAt]);
  return state;
}

/** Marks the business on the map, and keeps the mark clear of the numbers when the map is zoomed. Returns the clean-up. */
export function markBusiness({ L, map }: MapState, b: { lat: number | null; lng: number | null } | null, points: LatLng[], spacingM: number, pinPx: number): () => void {
  if (b?.lat == null || b.lng == null) return () => {};
  const at = { lat: b.lat, lng: b.lng };
  let on: Marker | null = null;
  const draw = () => {
    const { mark: m, size, x, y } = bizMark(at, points, spacingM, pinPx, metresPerPixel(at.lat, map.getZoom())), w = m.w * size, h = m.h * size;
    on?.remove();
    on = L.marker([at.lat, at.lng], {
      interactive: false, keyboard: false, zIndexOffset: 500,
      icon: L.divIcon({
        className: "", iconSize: [w, h], iconAnchor: [-x, -y],
        html: `<svg width="${w}" height="${h}" viewBox="0 0 ${m.w} ${m.h}" style="display:block;overflow:visible;filter:drop-shadow(0 2px 4px rgb(30 27 75/.45))"><path d="${m.shape}" fill="${m.fill}" stroke="#fff" stroke-width="2"/><path d="${m.shop}" transform="${m.shopAt}" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
      }),
    }).addTo(map);
  };
  draw();
  map.on("zoomend", draw);
  return () => { map.off("zoomend", draw); on?.remove(); };
}

/** A round pin with a short label. */
export function pin(L: Leaflet, o: { size: number; fill: string; color?: string; label?: string; border?: string; ring?: string; opacity?: number }): DivIcon {
  const s = o.size, font = Math.round(s * ((o.label?.length ?? 0) > 2 ? 0.34 : 0.42));
  return L.divIcon({
    className: "", iconSize: [s, s], iconAnchor: [s / 2, s / 2],
    html: `<div style="width:${s}px;height:${s}px;border-radius:50%;background:${o.fill};color:${o.color ?? "#fff"};border:${o.border ?? "2.5px solid #fff"};opacity:${o.opacity ?? 1};box-shadow:${o.ring ? `0 0 0 3px ${o.ring},` : ""}0 2px 6px rgb(15 23 42/.4);display:flex;align-items:center;justify-content:center;font:700 ${font}px/1 var(--font-geist-sans),system-ui,sans-serif">${o.label ?? ""}</div>`,
  });
}

/** Pin width in pixels: smaller as the grid gets denser. */
export const pinSize = (points: number) => Math.max(20, Math.min(38, Math.round(230 / Math.sqrt(points + 4))));

export function toggleFullscreen(el: HTMLElement | null) {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void el?.requestFullscreen?.();
}
