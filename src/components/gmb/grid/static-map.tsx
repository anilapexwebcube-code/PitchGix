// The result map for the PDF: OpenStreetMap tiles and numbered pins as plain HTML and SVG, no script needed.
import { distanceM, middleOf } from "@/lib/gmb/grid/geo";
import { bizMark, metresPerPixel } from "@/lib/gmb/grid/marker";
import { bandColor, rankText } from "@/lib/gmb/grid/stats";
import type { GridConfig } from "@/lib/gmb/grid/types";

const TILE = 256, W = 800, H = 470;

function worldPx(lat: number, lng: number, z: number) {
  const scale = TILE * 2 ** z, s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale };
}

/** `hd` draws the map from the next zoom level of tiles, so it stays sharp in a PDF or a Word picture. */
export function StaticRankMap({ grid, ranks, hd = false }: { grid: GridConfig; ranks: (number | null | undefined)[]; hd?: boolean }) {
  const all = [...grid.points, ...grid.skipped], mid = middleOf(all);
  const lats = all.map((p) => p.lat), lngs = all.map((p) => p.lng);
  const r = Math.max(9, Math.min(19, Math.round(120 / Math.sqrt(grid.points.length + 4))));
  const tall = Math.max(200, distanceM({ lat: Math.min(...lats), lng: mid.lng }, { lat: Math.max(...lats), lng: mid.lng })), wide = Math.max(200, distanceM({ lat: mid.lat, lng: Math.min(...lngs) }, { lat: mid.lat, lng: Math.max(...lngs) }));
  // the exact zoom that fits every pin; tiles come from the whole level above and are drawn a little smaller
  const metresPerPx = 156543.03 * Math.cos((mid.lat * Math.PI) / 180), room = 2 * r + 24;
  const zf = Math.max(3, Math.min(17, Math.log2(metresPerPx * Math.min((W - room) / wide, (H - room) / tall))));
  const z = Math.min(18, Math.ceil(zf) + (hd ? 1 : 0)), T = TILE * 2 ** (zf - z), n = 2 ** z, c = worldPx(mid.lat, mid.lng, zf), left = c.x - W / 2, top = c.y - H / 2;
  const tiles: { x: number; y: number; px: number; py: number }[] = [];
  for (let tx = Math.floor(left / T); tx <= Math.floor((left + W) / T); tx++) for (let ty = Math.max(0, Math.floor(top / T)); ty <= Math.min(n - 1, Math.floor((top + H) / T)); ty++) {
    tiles.push({ x: ((tx % n) + n) % n, y: ty, px: tx * T - left, py: ty * T - top });
  }
  const at = (p: { lat: number; lng: number }) => { const w = worldPx(p.lat, p.lng, zf); return { x: w.x - left, y: w.y - top }; };
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const home = grid.business.lat != null && grid.business.lng != null ? at({ lat: grid.business.lat, lng: grid.business.lng }) : null;
  const biz = home && bizMark({ lat: grid.business.lat!, lng: grid.business.lng! }, grid.points, grid.spacingM, r * 2, metresPerPixel(mid.lat, zf));
  return (
    <div className="relative w-full break-inside-avoid overflow-hidden rounded-xl border border-line bg-[#eef0f3]" style={{ aspectRatio: `${W} / ${H}` }} role="img" aria-label={`Map of ${grid.points.length} points around ${grid.business.name}, coloured by rank`}>
      {tiles.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element -- map tiles, sized by the grid maths
        <img key={`${t.x}-${t.y}`} src={`https://tile.openstreetmap.org/${z}/${t.x}/${t.y}.png`} alt="" loading="eager" decoding="sync"
          className="absolute max-w-none" style={{ left: pct(t.px, W), top: pct(t.py, H), width: pct(T + 0.5, W), height: pct(T + 0.5, H) }} />
      ))}
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full font-sans" aria-hidden>
        {grid.skipped.map((p, i) => { const d = at(p); return <circle key={i} cx={d.x} cy={d.y} r={r * 0.45} fill="#fff" fillOpacity={0.7} stroke="#64748b" strokeWidth={2} />; })}
        {grid.points.map((p, i) => {
          const d = at(p), rank = ranks[i], col = rank === undefined ? { fill: "#94a3b8", text: "#fff" } : bandColor(rank), label = rank === undefined ? "?" : rankText(rank);
          return (
            <g key={i}>
              <circle cx={d.x} cy={d.y} r={r} fill={col.fill} stroke="#fff" strokeWidth={2} />
              <text x={d.x} y={d.y} textAnchor="middle" dominantBaseline="central" fontSize={Math.round(r * (label.length > 2 ? 0.7 : 0.9))} fontWeight={700} fill={col.text}>{label}</text>
            </g>
          );
        })}
        {home && biz && (
          <g transform={`translate(${home.x + biz.x} ${home.y + biz.y}) scale(${biz.size})`}>
            <path d={biz.mark.shape} fill={biz.mark.fill} stroke="#fff" strokeWidth={2} />
            <path d={biz.mark.shop} transform={biz.mark.shopAt} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )}
      </svg>
      <span className="absolute bottom-1 right-1.5 rounded bg-white/85 px-1 text-[0.5625rem] text-slate-600">© OpenStreetMap contributors</span>
    </div>
  );
}
