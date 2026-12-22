import { api, uuid } from "@/lib/link-building/http";
import { LinkError, readMedia } from "@/lib/link-building/store";

/** An uploaded image. Its content never changes, so the browser may keep it. */
export const GET = (request: Request, { params }: { params: Promise<{ id: string; mediaId: string }> }) => api(request, async () => {
  const { id, mediaId } = await params, m = await readMedia(uuid(id), uuid(mediaId));
  if (!m) throw new LinkError("This image no longer exists.", 404);
  return new Response(new Uint8Array(m.data), { headers: { "Content-Type": m.mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
});
