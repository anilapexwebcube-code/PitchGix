import { z } from "zod";
import { api, body, uuid } from "@/lib/link-building/http";
import { LinkInput, removeLink, saveLink, setLinkLost } from "@/lib/link-building/links";

type Props = { params: Promise<{ linkId: string }> };

/** Changes a link. Admins only. */
export const PUT = (request: Request, { params }: Props) => api(request, async (user) => saveLink(user, await body(request, LinkInput, 20_000), { id: uuid((await params).linkId) }), { admin: true });

/** Marks a published link as lost, or as live again. Admins only. */
export const PATCH = (request: Request, { params }: Props) => api(request, async (user) => setLinkLost(user, uuid((await params).linkId), (await body(request, z.object({ lost: z.boolean() }), 1_000)).lost), { admin: true });

/** Removes a link that was added by hand. Admins only. */
export const DELETE = (request: Request, { params }: Props) => api(request, async (user) => removeLink(user, uuid((await params).linkId)), { admin: true });
