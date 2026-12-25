import { z } from "zod";
import { api, body } from "@/lib/link-building/http";
import { decideRequest } from "@/lib/link-building/requests";
import { REQUEST_MAX } from "@/lib/link-building/status";

const Input = z.object({ decision: z.enum(["approve", "reject", "complete"]), reply: z.string().trim().max(REQUEST_MAX).default("") });

/** Approves or rejects a request, or completes an approved improvement. Approving a deletion deletes the campaign. Admins only. */
export const PATCH = (request: Request, { params }: { params: Promise<{ requestId: string }> }) => api(request, async (user) => {
  const { decision, reply } = await body(request, Input, 20_000);
  return decideRequest(user, (await params).requestId, decision, reply);
}, { admin: true });
