import { api, body, uuid } from "@/lib/link-building/http";
import { LinkInput, removeLink, saveLink } from "@/lib/link-building/links";

type Props = { params: Promise<{ linkId: string }> };

export const PUT = (request: Request, { params }: Props) => api(request, async (user) => saveLink(user, await body(request, LinkInput, 20_000), { id: uuid((await params).linkId) }));

/** Removes a link that was added by hand. */
export const DELETE = (request: Request, { params }: Props) => api(request, async (user) => removeLink(user, uuid((await params).linkId)));
