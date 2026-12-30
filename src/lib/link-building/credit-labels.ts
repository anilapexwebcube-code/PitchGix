// How transactions are named, on the Credits page and in its CSV file.
import type { LinkCreditKind } from "@/db/schema";
import type { CreditUnit } from "./credit-plan";

export const KIND: Record<LinkCreditKind, { label: string; tone: "green" | "blue" | "amber" | "gray" | "violet" }> = {
  topup: { label: "Added", tone: "green" }, purchase: { label: "Purchase", tone: "green" }, bonus: { label: "Bonus", tone: "violet" }, auto: { label: "Automatic top-up", tone: "green" }, removal: { label: "Removed", tone: "amber" },
  usage: { label: "Used", tone: "blue" }, refund: { label: "Returned", tone: "violet" }, monthly: { label: "Monthly", tone: "green" }, expired: { label: "Month ended", tone: "gray" }, reversal: { label: "Refunded", tone: "amber" },
};
export const UNIT: Record<CreditUnit, string> = { link: "Link building", audit: "Audit", grid: "Grid" };
