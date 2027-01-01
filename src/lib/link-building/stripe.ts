// Stripe's API: its hosted payment page, the saved card, charging that card again, and Stripe's messages (webhooks). Only the server talks to Stripe.
// Amounts are in the smallest unit of the currency (cents, paise). https://docs.stripe.com/api
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { decrypt } from "@/lib/crypto";
import { getSettings } from "@/lib/settings";

const API = "https://api.stripe.com/v1", VERSION = "2024-06-20";
/** `sure`: Stripe said no, so nothing was charged. Otherwise the call may have gone through. `noKey`: the key is missing or wrong, so it works again once an admin repaired that. */
export class PayError extends Error {
  constructor(message: string, readonly sure: boolean, readonly noKey = false) { super(message); this.name = "PayError"; }
}
/** The saved key; null while no payments are taken. */
export async function payKey(): Promise<string | null> {
  const { stripeKeyEnc } = await getSettings();
  return stripeKeyEnc ? decrypt(stripeKeyEnc) : null;
}
export async function needKey(): Promise<string> {
  const key = await payKey();
  if (!key) throw new PayError("Online payments are not set up. An admin connects Stripe on the Credits page.", true, true);
  return key;
}

type Fields = Record<string, string | number | boolean | undefined>;
async function call<T>(key: string, method: "GET" | "POST", path: string, fields: Fields = {}, once?: string): Promise<T> {
  const body = new URLSearchParams(Object.entries(fields).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])));
  let res: Response;
  try {
    res = await fetch(`${API}${path}${method === "GET" && body.size ? `?${body}` : ""}`, {
      method, cache: "no-store", signal: AbortSignal.timeout(20_000), body: method === "POST" ? body : undefined,
      headers: { Authorization: `Bearer ${key}`, "Stripe-Version": VERSION, ...(once && { "Idempotency-Key": once }) },
    });
  } catch (e) {
    console.error("[stripe]", method, path, (e as Error).message);
    throw new PayError("Stripe could not be reached. Try again in a minute.", false);
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: { message?: string; code?: string; type?: string } }) | null;
  if (res.ok && data) return data;
  const said = data?.error;
  console.error("[stripe]", method, path, res.status, said?.code ?? "");
  if (res.status === 401) throw new PayError("Stripe does not accept the key. An admin has to check it on the Credits page.", true, true);
  if (said?.code === "authentication_required") throw new PayError("The bank wants its card holder to confirm this payment, so the saved card could not be charged by itself.", true);
  // a key is never shown, not even the part of it that Stripe repeats
  throw new PayError(said?.message ? `Stripe: ${said.message.replace(/\b[sr]k_(test|live)_\S+/g, "your key")}` : "Stripe did not answer as expected. Try again in a minute.", res.status >= 400 && res.status < 500 && ![408, 409, 429].includes(res.status) && said?.type !== "idempotency_error");
}

type Method = { id: string; card?: { brand?: string; last4?: string; exp_month?: number; exp_year?: number } };
export type Session = {
  id: string; url: string | null; status: "open" | "complete" | "expired"; payment_status: "paid" | "unpaid" | "no_payment_required"; amount_total: number | null; currency: string | null;
  customer: string | null; payment_intent: Intent | null; setup_intent: { payment_method: Method | null } | null;
};
export type Intent = { id: string; metadata?: Record<string, string>; status: "succeeded" | "processing" | "requires_action" | "requires_payment_method" | "requires_confirmation" | "requires_capture" | "canceled"; amount_received: number; currency: string; payment_method: Method | string | null; latest_charge: Charge | string | null };
/** `amount_refunded`: in all, after every refund so far. */
export type Charge = { id: string; receipt_url: string | null; amount_refunded: number; disputed: boolean };
export type Dispute = { status: string; amount: number };

/** Throws when Stripe does not accept the key, or the key may not make payment pages. */
export const checkKey = (key: string) => call(key, "GET", "/checkout/sessions", { limit: 1 });
type Page = { order: string; success: string; cancel: string };
const pageOf = (x: Page): Fields => ({ success_url: x.success, cancel_url: x.cancel, client_reference_id: x.order, "metadata[order]": x.order });
/** Stripe's page where an amount is paid. Stripe emails the receipt. `customer`: the card is kept for them, to renew a package; the page then closes after an hour, as its price can change. */
export const payPage = (key: string, x: Page & { amount: number; currency: string; name: string; email: string; customer?: string }) => call<Session>(key, "POST", "/checkout/sessions", {
  ...pageOf(x), mode: "payment", "line_items[0][quantity]": 1, "line_items[0][price_data][currency]": x.currency.toLowerCase(),
  "line_items[0][price_data][unit_amount]": x.amount, "line_items[0][price_data][product_data][name]": x.name, "payment_intent_data[description]": x.name, "payment_intent_data[receipt_email]": x.email, "payment_intent_data[metadata][order]": x.order,
  ...(x.customer ? { customer: x.customer, "payment_method_types[0]": "card", "payment_intent_data[setup_future_usage]": "off_session", expires_at: Math.floor(Date.now() / 1000) + 3600 } : { customer_email: x.email }),
}, x.order);
/** Stripe's page where a card is saved for later. Nothing is charged. */
export const cardPage = (key: string, x: Page & { customer: string }) => call<Session>(key, "POST", "/checkout/sessions", { ...pageOf(x), mode: "setup", customer: x.customer, "payment_method_types[0]": "card" }, x.order);
export const getSession = (key: string, id: string) => call<Session>(key, "GET", `/checkout/sessions/${encodeURIComponent(id)}`, { "expand[0]": "setup_intent.payment_method", "expand[1]": "payment_intent.payment_method", "expand[2]": "payment_intent.latest_charge" });
/** Closes a payment page, so nobody can still pay there. Fails when it was paid or closed already. */
export const closePage = (key: string, id: string) => call<Session>(key, "POST", `/checkout/sessions/${encodeURIComponent(id)}/expire`);
export const newCustomer = (key: string, x: { name: string; email: string }) => call<{ id: string }>(key, "POST", "/customers", { name: x.name, email: x.email });
export const getMethod = (key: string, id: string) => call<Method>(key, "GET", `/payment_methods/${encodeURIComponent(id)}`);
export const dropMethod = (key: string, id: string) => call(key, "POST", `/payment_methods/${encodeURIComponent(id)}/detach`);
/** Charges a saved card. `order` makes it happen once: the same call again gives the first answer. */
export const chargeCard = (key: string, x: { order: string; amount: number; currency: string; customer: string; method: string; name: string; email?: string }) => call<Intent>(key, "POST", "/payment_intents", {
  amount: x.amount, currency: x.currency.toLowerCase(), customer: x.customer, payment_method: x.method, off_session: true, confirm: true, description: x.name, "metadata[order]": x.order, "payment_method_types[0]": "card", receipt_email: x.email, "expand[0]": "latest_charge",
}, x.order);
export const getIntent = (key: string, id: string) => call<Intent>(key, "GET", `/payment_intents/${encodeURIComponent(id)}`, { "expand[0]": "latest_charge" });
/** The charge of a saved card that was made for an order, when the call that made it got no answer. */
export const findIntent = async (key: string, customer: string, order: string, from: Date) => (await call<{ data: Intent[] }>(key, "GET", "/payment_intents", { customer, limit: 100, "created[gte]": Math.floor(from.getTime() / 1000) - 3600, "expand[0]": "data.latest_charge" })).data.find((x) => x.metadata?.order === order);
/** The disputes about a payment. */
export const getDisputes = async (key: string, intent: string) => (await call<{ data: Dispute[] }>(key, "GET", "/disputes", { payment_intent: intent, limit: 10 })).data;

/** Is this message signed by Stripe with this secret, and not older than five minutes? */
export function signedByStripe(body: string, header: string, secret: string, now = Date.now()): boolean {
  const parts = header.split(",").map((x) => x.split("=")), at = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (!/^\d+$/.test(at) || Math.abs(now / 1000 - Number(at)) > 300) return false;
  const want = createHmac("sha256", secret).update(`${at}.${body}`).digest();
  return parts.some(([k, v]) => k === "v1" && /^[0-9a-f]{64}$/.test(v ?? "") && timingSafeEqual(Buffer.from(v, "hex"), want));
}
