"use client";
// The result map: one numbered pin per point, coloured by rank. Click a pin to see the top 20 there.
import { useCallback, useEffect, useRef } from "react";
import type { GridConfig, ScanBiz } from "@/lib/gmb/grid/types";
import { bandColor, rankText } from "@/lib/gmb/grid/stats";
import { MapButton } from "./parts";
import { pin, pinSize, toggleFullscreen, useLeaflet } from "./leaflet";

export function RankMap({ grid, ranks, changes, rivals, selected, onSelect, label, className, children }: {
  grid: GridConfig;
  /** per point: rank, null = not in the top 20, undefined = not measured */
  ranks: (number | null | undefined)[];
  /** per point: places won or lost since the scan it is compared with */
  changes?: (number | null)[];
  /** businesses to mark on the map, with their rank at the selected point */
  rivals?: { biz: ScanBiz; rank: number }[];
  selected?: number | null;
  onSelect?: (i: number | null) => void;
  label: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null);
  const m = useLeaflet(box, { lat: grid.lat, lng: grid.lng, zoom: 12 });
  const select = useRef(onSelect);
  useEffect(() => { select.current = onSelect; });

  const fit = useCallback(() => {
    if (m) m.map.fitBounds(m.L.latLngBounds([...grid.points, ...grid.skipped].map((p) => [p.lat, p.lng] as [number, number])), { paddingTopLeft: [64, 44], paddingBottomRight: [44, 44], maxZoom: 15 });
  }, [m, grid]);
  useEffect(() => { fit(); }, [fit]);

  useEffect(() => {
    if (!m) return;
    const { L } = m, g = L.layerGroup().addTo(m.map);
    const b = grid.business;
    if (b.lat != null && b.lng != null) {
      L.marker([b.lat, b.lng], { icon: pin(L, { size: 20, fill: "#dc2626", label: "★", square: true }), title: b.name, interactive: false, keyboard: false, zIndexOffset: -800 }).addTo(g);
    }
    for (const p of grid.skipped) L.marker([p.lat, p.lng], { icon: pin(L, { size: 14, fill: "rgb(255 255 255/.7)", border: "2px solid #64748b" }), title: "Skipped: on water or in a large park", interactive: false, keyboard: false }).addTo(g);
    // smaller on a small map, so that the pins do not cover each other
    const size = Math.max(18, Math.min(pinSize(grid.points.length), Math.round(m.map.getSize().y / 11)));
    grid.points.forEach((p, i) => {
      const r = ranks[i], c = r === undefined ? { fill: "#94a3b8", text: "#fff" } : bandColor(r);
      const d = changes?.[i];
      const text = r === undefined ? "?" : rankText(r);
      const note = d ? `${d > 0 ? "▲" : "▼"}${Math.abs(d)}` : "";
      const marker = L.marker([p.lat, p.lng], {
        icon: pin(L, { size, fill: c.fill, color: c.text, label: text, ring: i === selected ? "#006cd9" : undefined }), zIndexOffset: i === selected ? 900 : 0,
        title: `Point ${i + 1}: ${r === undefined ? "not measured" : r == null ? "not in the top 20" : `#${r}`}${note ? ` (${note})` : ""}`,
      }).addTo(g);
      marker.on("click", () => select.current?.(i));
      if (note) marker.bindTooltip(note, { permanent: true, direction: "bottom", offset: [0, size / 2 - 4], className: d! > 0 ? "pgx-rank-up" : "pgx-rank-down" });
    });
    for (const { biz, rank } of rivals ?? []) {
      if (biz.lat == null || biz.lng == null) continue;
      L.marker([biz.lat, biz.lng], { icon: pin(L, { size: 20, fill: "#1d4ed8", label: String(rank) }), title: `#${rank} ${biz.name}`, interactive: false, keyboard: false, zIndexOffset: -400 }).addTo(g);
    }
    return () => { g.remove(); };
  }, [m, grid, ranks, changes, rivals, selected]);

  return (
    <div ref={frame} className={`relative overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-[#eef0f3] ${className ?? ""}`}>
      <div ref={box} className="absolute inset-0 z-0" role="application" aria-label={label} />
      <div className="absolute left-3 top-[84px] z-10 flex flex-col gap-2">
        <MapButton icon="target" label="Fit the grid" onClick={fit} />
        <MapButton icon="expand" label="Full screen" onClick={() => toggleFullscreen(frame.current)} />
      </div>
      {children}
    </div>
  );
}
