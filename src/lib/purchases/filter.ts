// The purchase filters of the Activity page as they stand in its address, and what a payment came to. No server-only
// code: the page, the filter bar in the browser and the tests share it.
import type { IconName } from "@/components/icons";
import type { CreditOrderStatus } from "@/db/schema";

/** Every status has its own word and picture, so none depends on its colour. */
export const PAY = {
  paid: { label: "Paid", tone: "green", icon: "check", about: "The money arrived." },
  pending: { label: "Pending", tone: "amber", icon: "clock", about: "Waiting for the payment, or for the bank to confirm it." },
  part: { label: "Partly refunded", tone: "violet", icon: "undo", about: "A part of the money was paid back." },
  refunded: { label: "Refunded", tone: "violet", icon: "undo", about: "All of the money was paid back." },
  failed: { label: "Failed", tone: "red", icon: "x", about: "The payment did not go through." },
  expired: { label: "Not finished", tone: "gray", icon: "minimise", about: "The payment was started but never made. Nothing was charged." },
} as const satisfies Record<string, { label: string; tone: "gray" | "green" | "amber" | "red" | "violet"; icon: IconName; about: string }>;
export type PayStatus = keyof typeof PAY;
export const PAY_KEYS = Object.keys(PAY) as PayStatus[];

export function payStatus(x: { status: CreditOrderStatus; price: number; refunded: number }): PayStatus {
  if (x.status === "failed" || x.status === "expired") return x.status;
  if (x.status !== "paid") return "pending";
  return x.refunded <= 0 ? "paid" : x.refunded >= x.price ? "refunded" : "part";
}

export const WHEN = { today: "Today", "7d": "Last 7 days", "30d": "Last 30 days", "90d": "Last 90 days", year: "This year", custom: "Pick dates" } as const;
export type When = keyof typeof WHEN;

/** `product`: a kind of credits ("link"), "package" for every monthly package, or "package:Growth" for one. `buyer`: a user's id. */
export type PurchaseFilter = { q: string; buyer: string; product: string; pay: PayStatus | ""; when: When | ""; from: string; to: string; page: number };
export const NO_FILTER: PurchaseFilter = { q: "", buyer: "", product: "", pay: "", when: "", from: "", to: "", page: 1 };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (v: unknown, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** A real day written as YYYY-MM-DD, else nothing. */
const day = (v: unknown) => {
  const s = text(v), d = /^(19|20)\d\d-\d\d-\d\d$/.test(s) ? new Date(`${s}T00:00:00Z`) : null;
  return d && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s) ? s : "";
};

export function readFilter(sp: Record<string, string | string[] | undefined>): PurchaseFilter {
  const pay = text(sp.pay), when = text(sp.when), product = text(sp.product), buyer = text(sp.buyer), custom = when === "custom";
  return {
    q: text(sp.pq), buyer: UUID.test(buyer) ? buyer : "",
    product: ["link", "audit", "grid", "package"].includes(product) || /^package:./.test(product) ? product : "",
    pay: Object.hasOwn(PAY, pay) ? (pay as PayStatus) : "", when: Object.hasOwn(WHEN, when) ? (when as When) : "",
    from: custom ? day(sp.from) : "", to: custom ? day(sp.to) : "",
    page: Math.min(100_000, Math.max(1, Math.trunc(Number(sp.pp)) || 1)),
  };
}

/** The same as parts of an address; what is not set is left out. */
export function filterParams(f: PurchaseFilter): Record<string, string> {
  const all = { pq: f.q, buyer: f.buyer, product: f.product, pay: f.pay, when: f.when, from: f.when === "custom" ? f.from : "", to: f.when === "custom" ? f.to : "", pp: f.page > 1 ? String(f.page) : "" };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
}
export const isFiltered = (f: PurchaseFilter) => Object.keys(filterParams({ ...f, page: 1 })).length > 0;

/** The first and the last day that count, as YYYY-MM-DD; empty = no limit. `today`: the day it is in the workspace time zone. */
export function daysOf(f: Pick<PurchaseFilter, "when" | "from" | "to">, today: string): { from: string; to: string } {
  const back = (n: number) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  switch (f.when) {
    case "today": return { from: today, to: today };
    case "7d": return { from: back(6), to: today };
    case "30d": return { from: back(29), to: today };
    case "90d": return { from: back(89), to: today };
    case "year": return { from: `${today.slice(0, 4)}-01-01`, to: today };
    // the wrong way round is read as it was meant
    case "custom": return f.from && f.to && f.from > f.to ? { from: f.to, to: f.from } : { from: f.from, to: f.to };
    default: return { from: "", to: "" };
  }
}
