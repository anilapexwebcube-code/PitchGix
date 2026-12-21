// Checks a grid scan's settings sent from the browser. Shared by the grid scan and the deep audit.
import { z } from "zod";
import { distanceM } from "./geo";
import { MAX_KEYWORDS, MAX_POINTS, type GridConfig } from "./types";

export const point = z.object({ lat: z.number().min(-85).max(85), lng: z.number().min(-180).max(180) });
export const text = (max: number) => z.string().trim().max(max);
export const Business = z.object({
  name: text(200).min(1, "Pick a business first."), placeId: z.string().regex(/^[A-Za-z0-9_-]{0,300}$/), cid: z.string().regex(/^\d{0,24}$/),
  address: text(400), category: text(120), website: text(1000), mapsUrl: text(2000),
  rating: z.number().min(0).max(5).nullable(), reviews: z.number().int().min(0).nullable(),
  lat: point.shape.lat.nullable(), lng: point.shape.lng.nullable(), country: z.string().regex(/^([A-Za-z]{2})?$/),
  photo: z.string().max(500).regex(/^(https:\/\/[a-z0-9]+\.googleusercontent\.com\/[^\s"'<>]+)?$/).optional(),
});
export const Config = z.object({
  business: Business, lat: point.shape.lat, lng: point.shape.lng,
  unit: z.enum(["mi", "km"]), shape: z.enum(["square", "round", "draw"]),
  size: z.number().int().min(3).max(13), spacingM: z.number().min(50).max(60_000),
  polygon: z.array(point).max(200),
  points: z.array(point).min(1, "The grid has no points to search.").max(MAX_POINTS, `Use at most ${MAX_POINTS} points.`),
  skipped: z.array(point).max(MAX_POINTS * 2),
  keywords: z.array(text(80).min(1)).min(1, "Add at least one keyword.").max(MAX_KEYWORDS, `Use at most ${MAX_KEYWORDS} keywords.`),
}).refine((c) => c.points.every((p) => distanceM(c, p) < 250_000), "Some points are too far from the centre.");
export const tidy = (c: z.infer<typeof Config>): GridConfig => ({ ...c, keywords: [...new Map(c.keywords.map((k) => [k.toLowerCase(), k.replace(/\s+/g, " ")])).values()] });
