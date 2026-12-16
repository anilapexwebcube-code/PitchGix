// The map-visibility grid: OpenStreetMap tiles with one numbered dot per search point.
// Plain server-rendered HTML + SVG (no map library), so it prints and turns into a PDF as is.
import type { GridData } from "@/lib/gmb/types";

const TILE = 256;
const BOX = 600; // the drawing is BOX × BOX "map pixels", scaled to the width it gets

function worldPx(lat: number, lng: number, z: number) {
  const scale = TILE * 2 ** z; // z may be fractional
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale };
}

/** Colour of a dot: the same bands as the legend. */
export function rankColor(pos: number | null, failed?: boolean) {
  if (failed) return { fill: "#94a3b8", text: "#fff" };
  if (pos == null || pos > 20) return { fill: "#dc2626", text: "#fff" };
  if (pos <= 3) return { fill: "#059669", text: "#fff" };
  if (pos <= 10) return { fill: "#ca8a04", text: "#fff" };
  return { fill: "#ea580c", text: "#fff" };
}

export function GridMap({ grid, name }: { grid: GridData; name: string }) {
  // exact zoom so the square of points plus one step around it fills the box; tiles come from
  // the whole zoom level above and are drawn a little smaller
  const extentM = (grid.size + 1) * grid.spacingM;
  const mPerPxAtZ0 = 156543.03 * Math.cos((grid.lat * Math.PI) / 180);
  const zf = Math.max(10, Math.min(17, Math.log2((mPerPxAtZ0 * BOX) / extentM)));
  const z = Math.ceil(zf);
  const k = 2 ** (zf - z); // 0.5 < k ≤ 1
  const c = worldPx(grid.lat, grid.lng, zf);
  const left = c.x - BOX / 2, top = c.y - BOX / 2;
  const T = TILE * k;
  const n = 2 ** z;
  const tiles: { x: number; y: number; px: number; py: number }[] = [];
  for (let tx = Math.floor(left / T); tx <= Math.floor((left + BOX) / T); tx++) {
    for (let ty = Math.floor(top / T); ty <= Math.floor((top + BOX) / T); ty++) {
      if (ty < 0 || ty >= n) continue;
      tiles.push({ x: ((tx % n) + n) % n, y: ty, px: tx * T - left, py: ty * T - top });
    }
  }
  const pct = (v: number) => `${(v / BOX) * 100}%`;
  const dots = grid.points.map((p) => {
    const w = worldPx(p.lat, p.lng, zf);
    return { ...p, x: w.x - left, y: w.y - top };
  });
  const mid = Math.floor((grid.size * grid.size) / 2);
  const r = 21;

  return (
    <figure className="break-inside-avoid">
      <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-line bg-[#eef0f3]" role="img"
        aria-label={`Map of ${grid.size * grid.size} search points around ${name}, coloured by rank`}>
        {tiles.map((t) => (
          // eslint-disable-next-line @next/next/no-img-element -- map tiles, sized by the grid maths
          <img key={`${t.x}-${t.y}`} src={`https://tile.openstreetmap.org/${z}/${t.x}/${t.y}.png`} alt="" loading="eager" decoding="sync"
            className="absolute max-w-none select-none" style={{ left: pct(t.px), top: pct(t.py), width: pct(T + 0.5), height: pct(T + 0.5), filter: "grayscale(0.85) contrast(0.92) brightness(1.04)" }} />
        ))}
        <svg viewBox={`0 0 ${BOX} ${BOX}`} className="absolute inset-0 h-full w-full font-sans" aria-hidden>
          {dots.map((d, i) => {
            const col = rankColor(d.position, d.failed);
            const label = d.failed ? "?" : d.position == null || d.position > 20 ? "20+" : String(d.position);
            return (
              <g key={i}>
                {i === mid && <circle cx={d.x} cy={d.y} r={r + 6} fill="none" stroke="#0f172a" strokeWidth={2.5} strokeDasharray="4 3" />}
                <circle cx={d.x} cy={d.y} r={r} fill={col.fill} stroke="#fff" strokeWidth={2.5} />
                <text x={d.x} y={d.y} textAnchor="middle" dominantBaseline="central" fontSize={label.length > 2 ? 13 : 16} fontWeight={700} fill={col.text}>{label}</text>
              </g>
            );
          })}
        </svg>
        <span className="absolute bottom-1 right-1.5 rounded bg-white/85 px-1 text-[9px] text-slate-600">© OpenStreetMap contributors</span>
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        {([["#059669", "Top 3"], ["#ca8a04", "4–10"], ["#ea580c", "11–20"], ["#dc2626", "Not in top 20"], ["#94a3b8", "Not measured"]] as const).map(([c, l]) => (
          <span key={l} className="inline-flex items-center gap-1.5"><span className="inline-block size-3 rounded-full" style={{ background: c }} />{l}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span className="inline-block size-3 rounded-full border-2 border-dashed border-slate-900" />The business address</span>
      </figcaption>
    </figure>
  );
}
