// Stripe reports here that something was paid, or paid back. Only messages signed with the secret from the Credits page are
// read, and what happened is asked from Stripe again. An error makes Stripe send the message once more later.
import { connection } from "next/server";
import { decrypt } from "@/lib/crypto";
import { hook } from "@/lib/link-building/credit-orders";
import { PayError, signedByStripe } from "@/lib/link-building/stripe";
import { getSettings } from "@/lib/settings";

const MAX = 1_000_000;

export async function POST(req: Request) {
  await connection();
  const { stripeHookEnc } = await getSettings();
  if (!stripeHookEnc) return Response.json({ error: "Not set up" }, { status: 404 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return Response.json({ error: "Too large" }, { status: 413 });
  const body = await req.text();
  if (!signedByStripe(body, req.headers.get("stripe-signature") ?? "", decrypt(stripeHookEnc))) return Response.json({ error: "Wrong signature" }, { status: 400 });
  try { await hook(JSON.parse(body)); }
  catch (e) {
    console.error("[stripe] message", (e as Error).message);
    if (!(e instanceof PayError && e.sure && !e.noKey)) return Response.json({ error: "Try again" }, { status: 500 });
  }
  return Response.json({ received: true });
}
