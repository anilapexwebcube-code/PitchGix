import { z } from "zod";
import { api, body, uuid } from "@/lib/link-building/http";
import { setLinkPosted } from "@/lib/link-building/store";
import { parseUrl } from "@/app/(app)/campaigns/new/wizard-data";

const Body = z.object({ posted: z.boolean(), url: z.string().trim().max(2_000).refine((u) => !u || !!parseUrl(u), "Enter a full link, starting with https://").default("") });

/** Marks a planned link as posted, with the address of the post, or sets it back. Admins only. */
export const PATCH = (request: Request, { params }: { params: Promise<{ id: string; linkId: string }> }) => api(request, async (user) => {
  const { id, linkId } = await params, { posted, url } = await body(request, Body, 5_000);
  await setLinkPosted(user, uuid(id), uuid(linkId), posted, url || null);
}, { admin: true });
