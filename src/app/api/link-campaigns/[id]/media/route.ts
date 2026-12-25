import { api, imageBody, uuid } from "@/lib/link-building/http";
import { campaignImages } from "@/lib/link-building/links";
import { LinkError, addMedia } from "@/lib/link-building/store";

/** The images of a campaign, for choosing one for a link. */
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) => api(request, async (user) => ({ images: await campaignImages(user, uuid((await params).id)) }));

/** Stores one uploaded image. The file is the request body; ?kind= and ?name= describe it. A user adds a logo or gallery image while they may edit the campaign; the rest is for admins. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) => api(request, async (user) => {
  const q = new URL(request.url).searchParams, kind = q.get("kind");
  if (kind !== "logo" && kind !== "gallery" && kind !== "link") throw new LinkError("Choose logo, gallery or link.", 400);
  return addMedia(user, uuid((await params).id), kind, q.get("name") ?? "", await imageBody(request));
}, { created: true });
