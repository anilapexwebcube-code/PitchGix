import { z } from "zod";
import { api, body, uuid } from "@/lib/link-building/http";
import { removeImage, setImageAlt } from "@/lib/link-building/links";
import { LinkError, readMedia } from "@/lib/link-building/store";

type Props = { params: Promise<{ id: string; mediaId: string }> };

/** An uploaded image. Its content never changes, so the browser may keep it. */
export const GET = (request: Request, { params }: Props) => api(request, async (user) => {
  const { id, mediaId } = await params, m = await readMedia(user, uuid(id), uuid(mediaId));
  if (!m) throw new LinkError("This image no longer exists.", 404);
  return new Response(new Uint8Array(m.data), { headers: { "Content-Type": m.mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
});

/** Saves the alt text. Admins only. */
export const PATCH = (request: Request, { params }: Props) => api(request, async (user) => {
  const { id, mediaId } = await params, { alt } = await body(request, z.object({ alt: z.string().trim().max(300) }), 5_000);
  await setImageAlt(user, uuid(id), uuid(mediaId), alt);
}, { admin: true });

/** Removes an image that was added for links. Admins only. */
export const DELETE = (request: Request, { params }: Props) => api(request, async (user) => {
  const { id, mediaId } = await params;
  await removeImage(user, uuid(id), uuid(mediaId));
}, { admin: true });
