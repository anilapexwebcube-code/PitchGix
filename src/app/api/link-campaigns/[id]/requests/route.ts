import { z } from "zod";
import { api, body, uuid } from "@/lib/link-building/http";
import { createRequest } from "@/lib/link-building/requests";
import { REQUEST_MAX } from "@/lib/link-building/status";

const Input = z.object({ kind: z.enum(["improvement", "deletion"]), message: z.string().trim().max(REQUEST_MAX) });

/** The campaign's user asks the admins to improve or delete it. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) => api(request, async (user) => {
  const { kind, message } = await body(request, Input, 20_000);
  return createRequest(user, uuid((await params).id), kind, message);
}, { created: true });
