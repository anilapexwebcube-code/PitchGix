"use client";
// The grid as a live map on screen: OpenStreetMap streets you can zoom and drag, one numbered pin
// per search point, and the top 3 businesses at a point when it is clicked.
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { GridData } from "@/lib/gmb/types";
import { centreIndex, dotRadius, rankColor, rankLabel } from "@/lib/gmb/visibility";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function LiveGridMap({ grid, name }: { grid: GridData; name: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let map: import("leaflet").Map | null = null;
    (async () => {
      const L = (await import("leaflet")).default;
      if (gone) return;
      map = L.map(el, { scrollWheelZoom: false, zoomSnap: 0.25, attributionControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      }).addTo(map);
      // the wheel zooms the map only after the map was clicked, so the page still scrolls
      map.on("click focus", () => map?.scrollWheelZoom.enable());
      map.on("mouseout", () => map?.scrollWheelZoom.disable());

      const r = Math.round(dotRadius(grid.size) * 0.9);
      const mid = centreIndex(grid);
      grid.points.forEach((p, i) => {
        const col = rankColor(p.position, p.failed);
        const label = rankLabel(p.position, p.failed);
        const ring = i === mid ? `box-shadow:0 0 0 3px #fff,0 0 0 5px #0f172a;` : "box-shadow:0 1px 4px rgb(0 0 0/.35);";
        const icon = L.divIcon({
          className: "",
          iconSize: [r * 2, r * 2],
          iconAnchor: [r, r],
          html: `<div style="width:${r * 2}px;height:${r * 2}px;border-radius:50%;background:${col.fill};color:${col.text};border:2px solid #fff;${ring}display:flex;align-items:center;justify-content:center;font:700 ${Math.round(r * (label.length > 2 ? 0.62 : 0.78))}px/1 var(--font-geist-sans),system-ui,sans-serif">${label}</div>`,
        });
        const where = p.failed ? "This point could not be searched." : p.position == null ? `${esc(name)} is not in the top 20 here.` : `${esc(name)} is #${p.position} here.`;
        const top = p.top.length ? `<ol style="margin:6px 0 0;padding-left:18px">${p.top.slice(0, 3).map((t) => `<li>${esc(t)}</li>`).join("")}</ol>` : "";
        L.marker([p.lat, p.lng], { icon, keyboard: true, title: `Point ${i + 1}: ${label}` })
          .bindPopup(`<div style="font:13px/1.4 system-ui,sans-serif;min-width:180px"><b>${where}</b>${top ? `<div style="margin-top:6px;color:#475569">Top 3 at this point:</div>${top}` : ""}</div>`)
          .addTo(map!);
      });
      const bounds = L.latLngBounds(grid.points.map((p) => [p.lat, p.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [r + 12, r + 12] });
    })();
    return () => { gone = true; map?.remove(); };
  }, [grid, name]);

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-line bg-[#eef0f3]">
      <div ref={box} className="absolute inset-0 z-0" role="application" aria-label={`Map of ${grid.points.length} search points around ${name}, coloured by rank`} />
    </div>
  );
}
