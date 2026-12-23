import "server-only";
// Adds a business picked from Google's suggestions, or finds the one that is already in the user's list.
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { audit } from "@/lib/auth";
import type { Viewer } from "@/lib/scope";
import { listingIds, listingIndex } from "./business-match";
import { placeDetails } from "./places";

export const isPickedPlace = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{10,300}$/.test(id);

export async function addBusiness(u: Viewer, placeId: string, name: string, address: string): Promise<{ id: string; already: boolean }> {
  if (!isPickedPlace(placeId)) throw new Error("Pick the business from the list.");
  const p = await placeDetails(placeId, name, address);
  const mine = await db.select({ id: t.gmbClients.id, name: t.gmbClients.name, placeId: t.gmbClients.placeId, mapsUrl: t.gmbClients.mapsUrl }).from(t.gmbClients).where(eq(t.gmbClients.createdBy, u.id)).limit(5000);
  const hit = listingIndex(mine.map((c) => ({ ...c, ids: listingIds(c) })))(listingIds({ name: p.name, placeId: p.placeId || placeId, mapsUrl: p.mapsUrl, cid: p.cid }));
  if (hit && (hit.ids.placeId || hit.ids.cid)) return { id: hit.id, already: true };
  const [row] = await db.insert(t.gmbClients).values({ name: p.name.slice(0, 200), placeId: p.placeId || placeId, mapsUrl: p.mapsUrl, website: p.website, phone: p.phone, address: p.address, createdBy: u.id }).returning({ id: t.gmbClients.id });
  await audit(u.id, "gmb.client.create", { id: row.id });
  return { id: row.id, already: false };
}
