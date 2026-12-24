import { api, uuid } from "@/lib/link-building/http";
import { campaignImages } from "@/lib/link-building/links";
import { IMAGE_MAX, LinkError, addMedia } from "@/lib/link-building/store";

/** The images of a campaign, for choosing one for a link. */
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) => api(request, async (user) => ({ images: await campaignImages(user, uuid((await params).id)) }));

/** Stores one uploaded image. The file is the request body; ?kind= and ?name= describe it. A user adds a logo or gallery image until the campaign is submitted; the rest is for admins. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) => api(request, async (user) => {
  const q = new URL(request.url).searchParams, kind = q.get("kind");
  if (kind !== "logo" && kind !== "gallery" && kind !== "link") throw new LinkError("Choose logo, gallery or link.", 400);
  if (Number(request.headers.get("content-length") ?? 0) > IMAGE_MAX) throw new LinkError("An image can have up to 5 MB.", 413);
  return addMedia(user, uuid((await params).id), kind, q.get("name") ?? "", Buffer.from(await request.arrayBuffer()));
}, { created: true });
