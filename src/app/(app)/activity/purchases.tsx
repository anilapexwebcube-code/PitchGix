// The newest purchases on the Activity page: numbers, search and filters, and a card for each that opens its details.
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { filterParams, isFiltered, readFilter, type PurchaseFilter } from "@/lib/purchases/filter";
import { PURCHASES_PAGE, listPurchases, purchaseChoices } from "@/lib/purchases/list";
import { formatMoney } from "@/lib/price";
import { getSettings } from "@/lib/settings";
import { Initials } from "@/components/owner";
import { Icon, type IconName } from "@/components/icons";
import { PageLinks } from "@/components/page-links";
import { Card, EmptyState, cx } from "@/components/ui";
import { ScrollToPart } from "../credits/get-credits";
import { PurchaseFilters } from "./purchase-filters";
import { KIND_NOTE, PayBadge, moneyOf, productIcon } from "./purchase-parts";

type Row = Awaited<ReturnType<typeof listPurchases>>["rows"][number];
const num = (n: number) => n.toLocaleString("en"), some = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;

function PurchaseCard({ x, tz }: { x: Row; tz: string }) {
  const { order } = x, note = KIND_NOTE[order.kind];
  return (
    <Link href={`/activity/purchases/${order.id}`} className="pgx-lift group flex h-full min-w-0 flex-col rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
      <span className="flex items-center gap-3">
        <Initials name={x.name} size={38} />
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{x.name}</span><span className="block truncate text-xs text-slate-500">{x.email || "No email kept"}</span></span>
        <PayBadge order={order} />
      </span>
      <span className="mt-3 flex flex-1 items-center gap-2.5 rounded-xl border border-line bg-[var(--pgx-surface-2)] px-3 py-2">
        <Icon name={productIcon(order)} size={16} className="shrink-0 text-brand-600" />
        <span className="min-w-0"><span className="line-clamp-2 break-words text-[0.8125rem] font-medium leading-5 text-slate-800">{x.product}</span>{note && <span className="block text-xs text-slate-500">{note}</span>}</span>
      </span>
      <span className="mt-3 flex items-end justify-between gap-3">
        <time dateTime={x.at.toISOString()} className="inline-flex items-center gap-1.5 text-xs tabular-nums text-slate-500"><Icon name="calendar" size={13} />{x.at.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz })}</time>
        <span className="inline-flex items-center gap-1.5"><span className={cx("font-mono text-lg font-semibold leading-none tracking-[-0.02em] tabular-nums", order.status === "paid" ? "text-slate-900" : "text-slate-500")}>{formatMoney(order.price, order.currency)}</span><Icon name="chevronRight" size={16} className="text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-brand-600" /></span>
      </span>
    </Link>
  );
}

export async function Purchases({ searchParams, keep }: { searchParams: Promise<Record<string, string | string[] | undefined>>; keep: (sp: Record<string, string | string[] | undefined>) => Record<string, string> }) {
  const me = await requireAdmin(), sp = await searchParams, f = readFilter(sp), others = keep(sp), tz = (await getSettings()).timezone || "UTC";
  const [list, choices] = await Promise.all([listPurchases(me, f, tz), purchaseChoices(me)]);
  const href = (change: Partial<PurchaseFilter>) => { const s = new URLSearchParams({ ...others, ...filterParams({ ...f, page: 1, ...change }) }); return s.size ? `/activity?${s}` : "/activity"; };
  const received = moneyOf(list.money, "paid"), back = moneyOf(list.money, "refunded"), filtered = isFiltered(f);
  const tiles: { label: string; value: string; note: string; icon: IconName; tone: string; pay?: PurchaseFilter["pay"] }[] = [
    { label: "Received", value: received.main, note: received.more || "After refunds", icon: "dollar", tone: "bg-emerald-50 text-emerald-700" },
    { label: "Paid purchases", value: num(list.done), note: `From ${some(list.buyers, "customer", "customers")}`, icon: "check", tone: "bg-brand-50 text-brand-700" },
    { label: "Pending", value: num(list.pending), note: "Waiting for the money", icon: "clock", tone: "bg-amber-50 text-amber-800", pay: "pending" },
    { label: "Failed", value: num(list.failed), note: "Did not go through", icon: "alert", tone: "bg-red-50 text-red-700", pay: "failed" },
    { label: "Paid back", value: back.main, note: back.more || some(list.refunds, "refund", "refunds"), icon: "undo", tone: "bg-violet-50 text-violet-700" },
  ];
  const tile = "flex min-w-0 items-center gap-3 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-3.5 shadow-[var(--pgx-card-shadow)]";
  return (
    <section aria-labelledby="purchases" className="space-y-4">
      <div className="@container">
        <div className="grid grid-cols-2 gap-3 @min-[48rem]:grid-cols-3 @min-[62rem]:grid-cols-5">
          {tiles.map((x, i) => {
            const body = <><span className={cx("hidden size-9 shrink-0 place-items-center rounded-xl @min-[26rem]:grid", x.tone)}><Icon name={x.icon} size={17} /></span><span className="min-w-0"><span className="block text-xs font-medium text-slate-500">{x.label}</span><span className="block truncate font-mono text-xl font-semibold leading-tight tracking-[-0.02em] tabular-nums text-slate-900">{x.value}</span><span className="block truncate text-xs text-slate-500">{x.note}</span></span></>;
            const wide = cx(i === 0 && "col-span-2 @min-[62rem]:col-span-1", tile);
            return x.pay ? <Link key={x.label} href={href({ pay: x.pay })} scroll={false} title={`Show only ${x.label.toLowerCase()} payments`} className={cx("pgx-lift", wide)}>{body}</Link> : <div key={x.label} className={wide}>{body}</div>;
          })}
        </div>
      </div>
      <Card padded={false}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pt-3.5 sm:px-5">
          <h2 id="purchases" className="text-[0.9375rem] font-semibold text-slate-900">Recently purchased</h2>
          <p className="text-xs text-slate-500">{some(list.n, "purchase", "purchases")}{filtered && ", with these filters"}</p>
        </div>
        <div className="@container">
          <PurchaseFilters filter={f} keep={others} buyers={choices.buyers} packages={choices.packages}>
            {list.rows.length ? (
              <ul className="grid grid-cols-1 gap-3 p-4 sm:p-5 @min-[40rem]:grid-cols-2 @min-[60rem]:grid-cols-3">
                {list.rows.map((x) => <li key={x.order.id} className="min-w-0"><PurchaseCard x={x} tz={tz} /></li>)}
              </ul>
            ) : <EmptyState title={filtered ? "No purchase matches" : "No purchases yet"} description={filtered ? "Change or clear a filter to see more." : "Credits and packages that users pay for show here."} />}
            <PageLinks page={list.page} per={PURCHASES_PAGE} n={list.n} shown={list.rows.length} href={(page) => href({ page })} />
          </PurchaseFilters>
        </div>
      </Card>
      {/* these cards can arrive after the log below and push it down */}
      <ScrollToPart />
    </section>
  );
}
