import { z } from "zod";
import { api, body } from "@/lib/link-building/http";
import { addCredits } from "@/lib/link-building/store";

/** Adds credits for the whole team. Admins only; no payment is taken. */
export const POST = (request: Request) => api(request, async (user) => {
  const { amount } = await body(request, z.object({ amount: z.number().int().min(1).max(100_000) }), 1_000);
  return { balance: await addCredits(user, amount) };
}, { admin: true });
