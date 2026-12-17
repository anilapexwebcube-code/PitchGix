import "server-only";
// Which points are on water or in a large park: read from OpenFreeMap's vector tiles (OpenStreetMap data,
// no key). Only tile numbers are sent, never the business.
import { VectorTile, classifyRings, type VectorTileFeature } from "@mapbox/vector-tile";
import PbfReader from "pbf";
import type { LatLng } from "./types";

const PLANET = "https://tiles.openfreemap.org/planet";
const MAX_TILES = 16;
/** a park smaller than this keeps its points (people search from small parks) */
const LARGE_PARK_M2 = 80_000;
const GREEN = new Set(["park", "forest", "wood", "golf_course", "nature_reserve"]);

type Pt = { x: number; y: number };
type Shapes = { extent: number; polygons: Pt[][][] };

let template: { url: string; at: number } | null = null;
const cache = new Map<string, Promise<Shapes>>();

async function tileUrl(): Promise<string> {
  if (template && Date.now() - template.at < 6 * 3600_000) return template.url;
  const r = await fetch(PLANET, { signal: AbortSignal.timeout(6000), cache: "no-store" });
  const j = (await r.json()) as { tiles?: string[] };
  const url = j.tiles?.[0];
  if (!r.ok || !url?.startsWith("https://tiles.openfreemap.org/")) throw new Error("no tiles");
  template = { url, at: Date.now() };
  return url;
}

const ringArea = (r: Pt[]) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j].x - r[i].x) * (r[i].y + r[j].y); return Math.abs(s) / 2; };
const inRing = (p: Pt, r: Pt[]) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if (r[i].y > p.y !== r[j].y > p.y && p.x < ((r[j].x - r[i].x) * (p.y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) inside = !inside;
  }
  return inside;
};

async function readTile(url: string, z: number, y: number): Promise<Shapes> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!res.ok) throw new Error(`tile ${res.status}`);
  const tile = new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer())));
  const polygons: Pt[][][] = [];
  let extent = 4096;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z))) * 180) / Math.PI;
  const add = (layer: string, keep: (p: Record<string, unknown>) => boolean, minM2: number) => {
    const l = tile.layers[layer];
    if (!l) return;
    extent = l.extent;
    const metre = (40_075_016 * Math.cos((lat * Math.PI) / 180)) / 2 ** z / l.extent;
    for (let i = 0; i < l.length; i++) {
      const f: VectorTileFeature = l.feature(i);
      if (f.type !== 3 || !keep(f.properties)) continue;
      for (const poly of classifyRings(f.loadGeometry())) if (ringArea(poly[0]) * metre ** 2 >= minM2) polygons.push(poly);
    }
  };
  add("water", (p) => p.class !== "swimming_pool", 0);
  add("landcover", (p) => GREEN.has(String(p.subclass)), LARGE_PARK_M2);
  return { extent, polygons };
}

/** For each point: true = on water or in a large park. Null when the map data could not be read. */
export async function onWaterOrPark(points: LatLng[]): Promise<boolean[] | null> {
  if (!points.length) return [];
  const at = (p: LatLng, z: number) => {
    const n = 2 ** z, s = Math.sin((p.lat * Math.PI) / 180);
    return { x: ((p.lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
  };
  let z = 13, keys: string[] = [];
  for (; z >= 9; z--) {
    keys = [...new Set(points.map((p) => { const t = at(p, z); return `${Math.floor(t.x)}/${Math.floor(t.y)}`; }))];
    if (keys.length <= MAX_TILES) break;
  }
  if (keys.length > MAX_TILES) return null;
  try {
    const url = await tileUrl();
    const tiles = new Map(await Promise.all(keys.map(async (k) => {
      const id = `${z}/${k}`, [x, y] = k.split("/");
      let t = cache.get(id);
      if (!t) {
        t = readTile(url.replace("{z}", String(z)).replace("{x}", x).replace("{y}", y), z, Number(y));
        cache.set(id, t);
        t.catch(() => cache.delete(id));
        if (cache.size > 60) cache.delete(cache.keys().next().value!);
      }
      return [k, await t] as const;
    })));
    return points.map((p) => {
      const t = at(p, z), kx = Math.floor(t.x), ky = Math.floor(t.y), shapes = tiles.get(`${kx}/${ky}`)!;
      const q = { x: (t.x - kx) * shapes.extent, y: (t.y - ky) * shapes.extent };
      return shapes.polygons.some(([outer, ...holes]) => inRing(q, outer) && !holes.some((h) => inRing(q, h)));
    });
  } catch {
    return null;
  }
}
