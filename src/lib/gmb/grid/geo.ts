// Where the points of a grid go. Pure, client-safe.
import { MAX_POINTS, type GridShape, type LatLng, type Unit } from "./types";

export const METRES: Record<Unit, number> = { mi: 1609.344, km: 1000 };
const M_PER_DEG = 111_320;
const cos = (lat: number) => Math.max(0.01, Math.cos((lat * Math.PI) / 180));
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** The point this many metres east and north of `c`. */
export const offset = (c: LatLng, east: number, north: number): LatLng => ({
  lat: round6(c.lat + north / M_PER_DEG), lng: round6(c.lng + east / (M_PER_DEG * cos(c.lat))),
});
/** Metres east and north of `c`. */
export const toMetres = (c: LatLng, p: LatLng) => ({ east: (p.lng - c.lng) * M_PER_DEG * cos(c.lat), north: (p.lat - c.lat) * M_PER_DEG });
export const distanceM = (a: LatLng, b: LatLng) => { const d = toMetres(a, b); return Math.hypot(d.east, d.north); };

function squarePoints(c: LatLng, size: number, step: number): LatLng[] {
  const half = (size - 1) / 2;
  const out: LatLng[] = [];
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) out.push(offset(c, (col - half) * step, (half - row) * step));
  return out;
}

/** Rings of evenly spaced points: 1 + 6 + 12 + … so every neighbour is one step away. */
function roundPoints(c: LatLng, size: number, step: number): LatLng[] {
  const r = (size - 1) / 2;
  const out: LatLng[] = [];
  for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    if (Math.abs(a + b) > r) continue;
    out.push(offset(c, b * step * (Math.sqrt(3) / 2), (a + b / 2) * step));
  }
  return out.sort((p, q) => q.lat - p.lat || p.lng - q.lng);
}

export function insidePolygon(p: LatLng, poly: LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.lat > p.lat !== b.lat > p.lat && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

export function middleOf(points: LatLng[]): LatLng {
  const lats = points.map((p) => p.lat), lngs = points.map((p) => p.lng);
  return { lat: round6((Math.min(...lats) + Math.max(...lats)) / 2), lng: round6((Math.min(...lngs) + Math.max(...lngs)) / 2) };
}

/** A drawn area filled with points `step` apart. Stops just past the limit, so a huge area cannot hang the page. */
function areaPoints(poly: LatLng[], step: number): LatLng[] {
  if (poly.length < 3) return [];
  const c = middleOf(poly);
  const m = poly.map((p) => toMetres(c, p));
  const nx = Math.floor(Math.max(...m.map((p) => Math.abs(p.east))) / step), ny = Math.floor(Math.max(...m.map((p) => Math.abs(p.north))) / step);
  if (nx * ny > 40_000) return Array.from({ length: MAX_POINTS + 1 }, () => c);
  const out: LatLng[] = [];
  for (let y = ny; y >= -ny; y--) for (let x = -nx; x <= nx; x++) {
    const p = offset(c, x * step, y * step);
    if (insidePolygon(p, poly)) out.push(p);
    if (out.length > MAX_POINTS) return out;
  }
  return out.length ? out : [c];
}

export function makePoints(o: { shape: GridShape; centre: LatLng; size: number; spacingM: number; polygon: LatLng[] }): LatLng[] {
  if (o.shape === "draw") return areaPoints(o.polygon, o.spacingM);
  return o.shape === "round" ? roundPoints(o.centre, o.size, o.spacingM) : squarePoints(o.centre, o.size, o.spacingM);
}

/** Points in a full grid of this size. */
export const dotsIn = (shape: GridShape, size: number) => { const r = (size - 1) / 2; return shape === "round" ? 1 + 3 * r * (r + 1) : size * size; };

/** Ground covered, in km². */
export function areaKm2(g: { shape: GridShape; size: number; spacingM: number; polygon: LatLng[] }): number {
  const half = ((g.size - 1) / 2) * g.spacingM;
  if (g.shape === "square") return (2 * half) ** 2 / 1e6;
  if (g.shape === "round") return (Math.PI * half ** 2) / 1e6;
  if (g.polygon.length < 3) return 0;
  const c = middleOf(g.polygon), m = g.polygon.map((p) => toMetres(c, p));
  let s = 0;
  for (let i = 0, j = m.length - 1; i < m.length; j = i++) s += m[j].east * m[i].north - m[i].east * m[j].north;
  return Math.abs(s) / 2 / 1e6;
}

const trim = (n: number) => String(Math.round(n * 100) / 100);
export const inUnit = (m: number, unit: Unit) => `${trim(m / METRES[unit])} ${unit}`;

/** "5 × 5 round · 0.5 mi", "Drawn area · 24 points · 1 km" */
export const gridLabel = (g: { shape: GridShape; size: number; spacingM: number; unit: Unit; points: unknown[] }) =>
  g.shape === "draw" ? `Drawn area · ${g.points.length} points · ${inUnit(g.spacingM, g.unit)}` : `${g.size} × ${g.size} ${g.shape} · ${inUnit(g.spacingM, g.unit)}`;
