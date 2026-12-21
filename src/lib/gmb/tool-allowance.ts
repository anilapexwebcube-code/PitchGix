// Per-person and per-network allowances for the AI review response generator's API routes.
import "server-only";
import { clientIp, getCurrentUser } from "@/lib/auth";
import { sign } from "@/lib/crypto";
import { consumeRateLimit, type Limit } from "@/lib/rate-limit";
import type { ToolKey } from "@/lib/tools";
import { ToolRequestError } from "@/lib/gmb/tool-request";

/**
 * Team members with the tool get a per-person allowance; everyone else shares a smaller one per network.
 * Returns the signed-in user's id (for AI usage records) or null.
 */
export async function spendAllowance(o: {
  tool: ToolKey; name: string; member: Limit; visitor: Limit; visitorMessage: string; memberMessage: string;
}): Promise<string | null> {
  const user = await getCurrentUser().catch(() => null);
  if (user && user.tools.includes(o.tool)) {
    if (!(await consumeRateLimit(`${o.name}:user:${user.id}`, o.member))) throw new ToolRequestError(o.memberMessage, 429);
    return user.id;
  }
  const ip = await clientIp();
  if (!ip) throw new ToolRequestError("We couldn’t identify your network address. Please try again later.", 503);
  if (!(await consumeRateLimit(`${o.name}:${sign(ip, `${o.name}-limit`)}`, o.visitor))) throw new ToolRequestError(o.visitorMessage, 429);
  return user?.id ?? null;
}
