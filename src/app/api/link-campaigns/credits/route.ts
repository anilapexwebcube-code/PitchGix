import { z } from "zod";
import { api, body } from "@/lib/link-building/http";
import { accountOf } from "@/lib/link-building/credit-accounts";
import { addCredits, getCampaign } from "@/lib/link-building/store";

/** Adds link building credits to the team of a campaign's user, or to the admin's own account. Admins only; no payment is taken. */
export const POST = (request: Request) => api(request, async (user) => {
  const { amount, campaign } = await body(request, z.object({ amount: z.number().int().min(1).max(100_000), campaign: z.uuid().optional() }), 1_000);
  const owner = campaign ? (await getCampaign(user, campaign))?.ownerId ?? null : user.id;
  await addCredits(user, await accountOf(owner), amount, "", "link");
  return { ok: true };
}, { admin: true });
