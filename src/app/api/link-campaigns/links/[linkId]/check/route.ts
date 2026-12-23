import { api, uuid } from "@/lib/link-building/http";
import { checkLink } from "@/lib/link-building/links";
import { LinkError } from "@/lib/link-building/store";
import { consumeRateLimit } from "@/lib/rate-limit";

/** Opens the published page and records whether it links to the target. Admins only. */
export const POST = (request: Request, { params }: { params: Promise<{ linkId: string }> }) => api(request, async (user) => {
  const id = uuid((await params).linkId);
  if (!(await consumeRateLimit(`link-check:${user.id}`, { max: 200, windowMin: 10, lockMin: 5 }))) throw new LinkError("That is a lot of checks at once. Wait 5 minutes, then go on.", 429);
  return checkLink(user, id);
}, { admin: true });
