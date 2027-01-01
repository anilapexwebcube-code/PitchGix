// Shared by the purchase cards on the Activity page and the page behind each card.
import type { IconName } from "@/components/icons";
import { Icon } from "@/components/icons";
import { Badge } from "@/components/ui";
import type { CreditOrder } from "@/lib/link-building/credit-orders";
import { formatMoney } from "@/lib/price";
import { PAY, payStatus } from "@/lib/purchases/filter";
import type { Money } from "@/lib/purchases/list";

export function PayBadge({ order }: { order: Pick<CreditOrder, "status" | "price" | "refunded"> }) {
  const x = PAY[payStatus(order)];
  return <Badge tone={x.tone} title={x.about}><Icon name={x.icon} size={12} strokeWidth={2.4} />{x.label}</Badge>;
}

export const productIcon = (x: Pick<CreditOrder, "detail" | "unit">): IconName => (x.detail ? "layers" : ({ link: "link", audit: "audit", grid: "grid" } as const)[x.unit]);
/** How it came about, when the buyer did not just buy credits. */
export const KIND_NOTE: Partial<Record<CreditOrder["kind"], string>> = { auto: "Automatic top-up", renew: "Renewed", package: "Monthly package" };

/** The biggest currency first, the others behind it. */
export function moneyOf(list: Money[], key: "paid" | "refunded"): { main: string; more: string } {
  const some = list.filter((x) => x[key] > 0).sort((x, y) => y[key] - x[key]).map((x) => formatMoney(x[key], x.currency));
  return { main: some[0] ?? formatMoney(0, list[0]?.currency ?? "USD"), more: some.slice(1).join(" · ") };
}
