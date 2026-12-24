"use server";
// The full Google listing of a business picked in the campaign wizard. The GMB lookup routes return only its
// name, address and category; the rest comes from the same Google Maps reader the GMB tools use.
import { requireTool } from "@/lib/auth";
import { MapsLimitError, placeDetails, type PlaceDetails } from "@/lib/gmb/places";
import { consumeRateLimit } from "@/lib/rate-limit";

export type ListingResult = { ok: true; place: PlaceDetails } | { ok: false; error: string };

export async function getListing(placeId: string, name: string, address: string): Promise<ListingResult> {
  const user = await requireTool("link_building");
  if (!(await consumeRateLimit(`campaign-lookup:user:${user.id}`, { max: 60, windowMin: 15, lockMin: 15 }))) {
    return { ok: false, error: "You have looked up 60 businesses in 15 minutes. Wait a few minutes for the full details." };
  }
  try {
    return { ok: true, place: await placeDetails(String(placeId).slice(0, 300), String(name).slice(0, 200), String(address).slice(0, 400)) };
  } catch (e) {
    return { ok: false, error: e instanceof MapsLimitError ? "Google Maps is limiting searches right now." : "Google Maps did not return the full details." };
  }
}
