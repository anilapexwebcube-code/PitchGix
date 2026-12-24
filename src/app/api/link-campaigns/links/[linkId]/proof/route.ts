import { api, uuid } from "@/lib/link-building/http";
import { setLinkProof } from "@/lib/link-building/links";
import { IMAGE_MAX, LinkError } from "@/lib/link-building/store";

type Ctx = { params: Promise<{ linkId: string }> };

/** Stores a screenshot of a published link. The file is the request body; ?name= is its name. Admins only. */
export const POST = (request: Request, { params }: Ctx) => api(request, async (user) => {
  if (Number(request.headers.get("content-length") ?? 0) > IMAGE_MAX) throw new LinkError("An image can have up to 5 MB.", 413);
  await setLinkProof(user, uuid((await params).linkId), { name: new URL(request.url).searchParams.get("name") ?? "", data: Buffer.from(await request.arrayBuffer()) });
}, { admin: true });
export const DELETE = (request: Request, { params }: Ctx) => api(request, async (user) => setLinkProof(user, uuid((await params).linkId), null), { admin: true });
