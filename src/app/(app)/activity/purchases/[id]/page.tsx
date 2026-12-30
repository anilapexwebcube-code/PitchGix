// Admins only: one purchase, opened from its card on the Activity page, and everything about who made it: their profile,
// what they have now, every purchase, how they pay, and what happened with their payments.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { active, HOUSE } from "@/lib/link-building/credit-accounts";
import { orderName } from "@/lib/link-building/credit-orders";
import { KIND, UNIT } from "@/lib/link-building/credit-labels";
import { UNIT_KEYS, countOf } from "@/lib/link-building/credit-plan";
import { formatMoney } from "@/lib/price";
import { PAY, payStatus } from "@/lib/purchases/filter";
import { HISTORY_PAGE, purchaseDetail, type PayEvent } from "@/lib/purchases/list";
import { getSettings } from "@/lib/settings";
import { loadUser } from "@/lib/users/list";
import { Icon, type IconName } from "@/components/icons";
import { Initials } from "@/components/owner";
import { PageLinks } from "@/components/page-links";
import { Badge, Card, LinkButton, Notice, PanelSkeleton, Skeleton, Table, Td, Th, cx } from "@/components/ui";
import { PackageBadge } from "../../../credits/package-badge";
import { KIND_NOTE, PayBadge, moneyOf, productIcon } from "../../purchase-parts";

export const metadata = { title: "Purchase" };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const num = (n: number) => n.toLocaleString("en");

/** Label and value lines in two columns. */
const Lines = ({ rows }: { rows: [label: string, value: ReactNode][] }) => (
  <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
    {rows.filter(([, v]) => v !== null && v !== "" && v !== false).map(([label, value]) => (
      <div key={label} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 text-sm">
        <dt className="shrink-0 text-slate-500">{label}</dt><dd className="min-w-0 text-right font-medium text-slate-900 [overflow-wrap:anywhere]">{value}</dd>
      </div>
    ))}
  </dl>
);

const EVENT: Record<PayEvent["what"], { icon: IconName; tone: string }> = {
  paid: { icon: "check", tone: "bg-emerald-50 text-emerald-700" }, pending: { icon: "clock", tone: "bg-amber-50 text-amber-800" }, failed: { icon: "x", tone: "bg-red-50 text-red-700" }, expired: { icon: "minimise", tone: "bg-slate-100 text-slate-600" },
  refund: { icon: "undo", tone: "bg-violet-50 text-violet-700" }, card: { icon: "dollar", tone: "bg-sky-50 text-sky-700" }, card_off: { icon: "trash", tone: "bg-slate-100 text-slate-600" }, package: { icon: "layers", tone: "bg-brand-50 text-brand-700" },
};

async function Detail({ params, searchParams }: Props) {
  const me = await requireAdmin(), { id } = await params, sp = await searchParams;
  const [x, settings] = await Promise.all([purchaseDetail(me, id, Math.trunc(Number(sp.hp)) || 1), getSettings()]);
  if (!x) notFound();
  const { order, account, left } = x, user = x.buyer ? await loadUser(me, x.buyer) : null, tz = settings.timezone || "UTC";
  const date = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: tz });
  const time = (d: Date | string) => new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz });
  const spent = moneyOf(x.money, "paid"), back = moneyOf(x.money, "refunded"), status = PAY[payStatus(order)], self = order.kind === "auto" || order.kind === "renew";
  const pack = account?.package ?? null, running = !!account && active(account), card = account?.card ?? null;
  const has = pack && UNIT_KEYS.filter((u) => pack[u]).map((u) => countOf(pack[u], u)).join(", ");
  const tiles: [label: string, value: string, note: string][] = [
    ["Spent in all", spent.main, spent.more || "After refunds"], ["Purchases", num(x.all.n), `${num(x.all.done)} paid`],
    ["Paid back", back.main, back.more || "In all"], ["Customer since", x.all.first ? date(x.all.first) : "-", x.all.last ? `Last paid ${date(x.all.last)}` : "Nothing paid yet"],
  ];
  return (
    <div className="space-y-6">
      <section aria-label="Customer" className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
        <div className="flex flex-wrap items-start gap-4 p-5">
          <Initials name={x.name} size={56} />
          <div className="min-w-0 flex-1 basis-60">
            <h1 className="break-words text-2xl font-bold leading-tight tracking-[-0.02em] text-slate-900">{x.name}</h1>
            {user ? <>
              <p className="break-all text-sm text-slate-600">{user.email}</p>
              <p className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge tone={user.role === "admin" ? "violet" : "gray"}>{user.role === "admin" ? "Admin" : "Member"}</Badge>
                <Badge tone={user.active ? "green" : "amber"}>{user.active ? "Active" : "Disabled"}</Badge>
                {user.team && <Badge tone="blue">{user.team}</Badge>}
              </p>
              <p className="mt-2 text-xs text-slate-500">Joined {date(user.created_at)}. {user.last_active_at ? `Last active ${date(user.last_active_at)}.` : "Never signed in."}</p>
            </> : <p className="mt-1 text-sm text-slate-600">{order.accountId === HOUSE ? "Paid for the workspace's own credits." : "This user was removed. Their purchases are kept."}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {user && <LinkButton href={`/users/${user.id}`} variant="secondary"><Icon name="user" size={16} />Everything they have</LinkButton>}
            {account && <LinkButton href={`/credits?account=${account.id}`} variant="secondary"><Icon name="dollar" size={16} />Their credits</LinkButton>}
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t border-line lg:grid-cols-4">
          {tiles.map(([label, value, note], i) => (
            <div key={label} className={cx("min-w-0 border-line px-5 py-3.5", i % 2 === 1 && "border-l", i === 2 && "lg:border-l", i > 1 && "border-t lg:border-t-0")}>
              <dt className="text-xs font-medium text-slate-500">{label}</dt>
              <dd><span className="block truncate text-lg font-semibold tracking-[-0.01em] tabular-nums text-slate-900">{value}</span><span className="block truncate text-xs text-slate-500">{note}</span></dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Card title="Transaction details" actions={<PayBadge order={order} />}>
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={productIcon(order)} size={18} /></span>
              <p className="min-w-0 flex-1 basis-40"><span className="block break-words text-base font-semibold text-slate-900">{orderName(order)}</span><span className="block text-xs text-slate-500">{status.about}</span></p>
              <p className="font-mono text-2xl font-semibold tracking-[-0.02em] tabular-nums text-slate-900">{formatMoney(order.price, order.currency)}</p>
            </div>
            <Lines rows={[
              ["Started", time(order.createdAt)], ["Paid", order.paidAt ? time(order.paidAt) : null],
              ["Type", KIND_NOTE[order.kind] ?? "Bought once"], ["Method", order.status === "failed" || order.status === "expired" ? null : self ? "Saved card, charged automatically" : "Stripe's payment page"],
              ["Promo code", order.promo], ["Paid back", order.refunded > 0 ? formatMoney(order.refunded, order.currency) : null],
              ["Kept", order.refunded > 0 ? formatMoney(order.price - order.refunded, order.currency) : null],
              ["Stripe payment", order.stripePayment && <span className="font-mono text-xs">{order.stripePayment}</span>],
              ["Receipt", order.receipt.startsWith("https://") && <a href={order.receipt} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">Open at Stripe<Icon name="external" size={13} /></a>],
            ]} />
            {order.error && <div className="mt-4"><Notice tone="red">{order.error}</Notice></div>}
            {x.given.length > 0 && (
              <div className="mt-4">
                <h3 className="mb-1 text-xs font-semibold text-slate-700">Credits from this purchase</h3>
                <ul className="divide-y divide-line">{x.given.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"><Badge tone={KIND[c.kind].tone}>{KIND[c.kind].label}</Badge><span className="min-w-0 flex-1 text-slate-600">{UNIT[c.unit]}</span><span className={cx("font-semibold tabular-nums", c.amount > 0 ? "text-emerald-700" : "text-red-700")}>{c.amount > 0 ? "+" : ""}{num(c.amount)}</span><span className="text-xs tabular-nums text-slate-500">{date(c.createdAt)}</span></li>
                ))}</ul>
              </div>
            )}
          </Card>

          <section id="history" className="scroll-mt-20">
            <Card title="Purchase history" description={`${num(x.all.n)} ${x.all.n === 1 ? "purchase" : "purchases"}, newest first`} padded={false}>
              <Table>
                <thead><tr><Th className="pl-5">Product</Th><Th className="hidden sm:table-cell">Date</Th><Th className="hidden sm:table-cell">Status</Th><Th className="pr-5 text-right">Amount</Th></tr></thead>
                <tbody>
                  {x.history.map(({ order: r, at }) => (
                    <tr key={r.id} aria-current={r.id === order.id ? "true" : undefined} className={r.id === order.id ? "bg-[var(--pgx-selected)]" : "hover:bg-surface-2"}>
                      <Td className="pl-5"><Link href={`/activity/purchases/${r.id}`} className="font-medium text-slate-900 hover:text-brand-700">{orderName(r)}</Link><span className="block text-xs text-slate-500">{r.id === order.id ? "This purchase" : KIND_NOTE[r.kind] ?? "Bought once"}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs tabular-nums text-slate-600 sm:hidden"><PayBadge order={r} />{time(at)}</span></Td>
                      <Td className="hidden whitespace-nowrap text-xs sm:table-cell tabular-nums text-slate-600">{time(at)}</Td>
                      <Td className="hidden sm:table-cell"><PayBadge order={r} /></Td>
                      <Td className="whitespace-nowrap pr-5 text-right font-semibold tabular-nums">{formatMoney(r.price, r.currency)}{r.refunded > 0 && <span className="block text-xs font-normal text-slate-500">{formatMoney(r.refunded, r.currency)} paid back</span>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <PageLinks page={x.page} per={HISTORY_PAGE} n={x.all.n} shown={x.history.length} href={(p) => `/activity/purchases/${order.id}${p > 1 ? `?hp=${p}` : ""}#history`} />
            </Card>
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Current purchases" description="What they have right now">
            {pack && account ? (
              <div className="rounded-xl border border-[var(--pgx-card-border)] p-3.5">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">{pack.name} package <PackageBadge x={account} /></p>
                <p className="mt-1 text-xs leading-5 text-slate-600">{has ? `${has} each month.` : ""}{account.paidUntil && ` ${!running ? "Was paid until" : account.renews ? "Next payment on" : "Ends on"} ${date(account.paidUntil)}.`}{account.next && ` Then the ${account.next.name} package.`}</p>
              </div>
            ) : <p className="text-sm text-slate-600">No monthly package.</p>}
            {left && (
              <ul className="mt-3 divide-y divide-line">
                {UNIT_KEYS.map((u) => (
                  <li key={u} className="flex items-center gap-2.5 py-2 text-sm">
                    <Icon name={productIcon({ detail: null, unit: u })} size={15} className="shrink-0 text-slate-500" /><span className="min-w-0 flex-1 text-slate-700">{UNIT[u]} credits left</span>
                    <span className="font-semibold tabular-nums text-slate-900">{left[u].left === null ? "No limit" : num(left[u].left!)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Payment methods" description="Cards are kept by Stripe, not in PitchGix">
            {card ? (
              <div className="flex items-center gap-3 rounded-xl border border-[var(--pgx-card-border)] p-3.5">
                <span className="grid h-8 w-12 shrink-0 place-items-center rounded-md border border-line bg-[var(--pgx-surface-2)] text-slate-600"><Icon name="dollar" size={16} /></span>
                <p className="min-w-0 flex-1 text-sm"><span className="block font-semibold text-slate-900">{card.network} ending {card.last4}</span><span className="block text-xs text-slate-500">{card.expires ? `Valid until ${card.expires}` : "Saved card"}</span></p>
                <Badge tone="green">Saved</Badge>
              </div>
            ) : <p className="text-sm text-slate-600">No card is saved. Purchases are paid on Stripe&apos;s page.</p>}
            {account && <p className="mt-3 flex items-center justify-between gap-3 text-sm text-slate-700"><span>Automatic top-up{account.auto.on && <span className="block text-xs text-slate-500">Buys {num(account.auto.add)} below {num(account.auto.below)} link building credits</span>}</span><Badge tone={account.auto.on ? "green" : "gray"} dot>{account.auto.on ? "On" : "Off"}</Badge></p>}
          </Card>

          <Card title="Payment activity" description="The latest payments, refunds, cards and package changes" padded={false}>
            <ol className="divide-y divide-line">
              {x.events.map((e) => (
                <li key={e.key} className="flex items-start gap-3 px-5 py-3">
                  <span aria-hidden className={cx("grid size-7 shrink-0 place-items-center rounded-full", EVENT[e.what].tone)}><Icon name={EVENT[e.what].icon} size={13} strokeWidth={2.4} /></span>
                  <span className="min-w-0 flex-1 text-[0.8125rem] leading-5">
                    {e.href ? <Link href={e.href} className="font-semibold text-slate-900 hover:text-brand-700">{e.title}</Link> : <span className="font-semibold text-slate-900">{e.title}</span>}
                    {e.note && <span className="block break-words text-xs text-slate-600">{e.note}</span>}
                    <time dateTime={e.at.toISOString()} className="block text-xs tabular-nums text-slate-500">{time(e.at)}</time>
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
      <p className="text-xs text-slate-500">Times are in the workspace time zone ({tz}).</p>
    </div>
  );
}

export default function Page({ params, searchParams }: PageProps<"/activity/purchases/[id]">) {
  return (
    <>
      <Link href="/activity" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-700"><Icon name="arrowLeft" size={15} />Activity</Link>
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-52" /><PanelSkeleton rows={8} /></div>}><Detail params={params} searchParams={searchParams} /></Suspense>
    </>
  );
}
