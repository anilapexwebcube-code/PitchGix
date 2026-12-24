import { api, imageBody, uuid } from "@/lib/link-building/http";
import { setLinkProof } from "@/lib/link-building/links";

type Ctx = { params: Promise<{ linkId: string }> };

/** Stores a screenshot of a published link. The file is the request body; ?name= is its name. Admins only. */
export const POST = (request: Request, { params }: Ctx) => api(request, async (user) => {
  await setLinkProof(user, uuid((await params).linkId), { name: new URL(request.url).searchParams.get("name") ?? "", data: await imageBody(request) });
}, { admin: true });
export const DELETE = (request: Request, { params }: Ctx) => api(request, async (user) => setLinkProof(user, uuid((await params).linkId), null), { admin: true });
