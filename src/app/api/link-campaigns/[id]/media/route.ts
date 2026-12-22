import { api, uuid } from "@/lib/link-building/http";
import { IMAGE_MAX, LinkError, addMedia } from "@/lib/link-building/store";

/** Stores one uploaded image. The file is the request body; ?kind= and ?name= describe it. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) => api(request, async () => {
  const q = new URL(request.url).searchParams, kind = q.get("kind");
  if (kind !== "logo" && kind !== "gallery") throw new LinkError("Choose logo or gallery.", 400);
  if (Number(request.headers.get("content-length") ?? 0) > IMAGE_MAX) throw new LinkError("An image can have up to 5 MB.", 413);
  return addMedia(uuid((await params).id), kind, q.get("name") ?? "", Buffer.from(await request.arrayBuffer()));
}, { created: true });
