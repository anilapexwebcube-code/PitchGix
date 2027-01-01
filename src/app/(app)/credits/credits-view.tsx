// What the Credits page shows: the package and the balances of one user, getting more, requests, use and every transaction.
// Everyone sees only their own. An admin can open the page of any user, to add credits or give a package.
import type { ReactNode } from "react";
import Link from "next/link";
import { after } from "next/server";
import { requireAnyTool } from "@/lib/auth";
import type { LinkCreditAskStatus } from "@/db/schema";
import { HOUSE, active, balances, isStaff, type Account, type Left } from "@/lib/link-building/credit-accounts";
import { CREDIT_TOOLS, MAX_ORDER, UNIT_KEYS, countOf, hasPrices, publicPlan, quote, unitsFor, type CreditPlan, type CreditUnit } from "@/lib/link-building/credit-plan";
import { autoOrders, checkOpenOrders, listOrders, orderName, type CreditOrder } from "@/lib/link-building/credit-orders";
import { KIND, UNIT } from "@/lib/link-building/credit-labels";
import { CREDITS_PATH, PER_PAGE, accountName, dailyUse, historyOf, holderOf, listAsks, listTransactions, pickAccount, readShow, useByCampaign as campaignUse, type Ask, type Show } from "@/lib/link-building/credits";
import { unsent } from "@/lib/link-building/status";
import { campaignNeeds } from "@/lib/link-building/store";
import { REMOVED_USER, userNames } from "@/lib/owners";
import { formatMoney } from "@/lib/price";
import { isUuid } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { DailyBars } from "@/components/bar-chart";
import { InlineAction } from "@/components/forms";
import { Icon, type IconName } from "@/components/icons";
import { UserName } from "@/components/owner";
import { PageLinks } from "@/components/page-links";
import { Badge, Card, EmptyState, LinkButton, Notice, Stat, Table, Td, Th, buttonClass } from "@/components/ui";
import { LinkCampaignRefresh } from "../link-building/link-campaign-refresh";
import { approveRequest, cancelRequest, endFreePackage, removeSavedCard, runTopUp, stopPackage, stopTopUp } from "./actions";
import { PackageBadge } from "./package-badge";
import { AddCard, AutoTopUpForm, BuyMissing, ChangeCredits, Decline, GetCredits, GivePackage, PaidNotice, ScrollToPart } from "./get-credits";

export type Search = Promise<Record<string, string | string[] | undefined>>;
const num = (n: number) => n.toLocaleString("en"), signed = (n: number) => `${n > 0 ? "+" : ""}${num(n)}`;
const ANSWER: Record<LinkCreditAskStatus, { label: string; tone: "green" | "red" | "amber" | "gray" }> = {
  pending: { label: "Waiting", tone: "amber" }, approved: { label: "Approved", tone: "green" }, declined: { label: "Declined", tone: "red" }, cancelled: { label: "Cancelled", tone: "gray" },
};

/** Requests: an admin answers everyone's, a user follows or cancels their own. */
function Requests({ admin, waiting, answered, names, day }: { admin: boolean; waiting: Ask[]; answered: Ask[]; names: Map<string, string>; day: (d: Date) => string }) {
  if (!waiting.length && !answered.length) return null;
  const price = (r: Ask) => (r.price === null ? "" : ` · ${formatMoney(r.price, r.currency)}`);
  return (
    <Card title={admin ? "Credit requests" : "Your requests"} description={waiting.length ? `${waiting.length} waiting for ${admin ? "your answer" : "an admin"}` : "None waiting"} padded={false}>
      <ul className="divide-y divide-line">
        {[...waiting, ...answered].map((r) => {
          const name = names.get(r.userId) ?? REMOVED_USER, s = ANSWER[r.status];
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-60">
                <div className="text-slate-700"><b className="font-semibold tabular-nums text-slate-900">{countOf(r.amount, r.unit)}</b>{price(r)}{admin && <> · <UserName id={r.userId} name={name} className="font-medium text-slate-900" /></>}</div>
                {r.note && <p className="mt-0.5 break-words text-slate-600">{r.note}</p>}
                {r.reason && <p className="mt-0.5 break-words text-red-700">Reason: {r.reason}</p>}
              </div>
              <span className="text-xs text-slate-500">{r.status === "pending" ? day(r.createdAt) : <>{day(r.decidedAt ?? r.createdAt)}{admin && r.decidedBy && ` by ${names.get(r.decidedBy) ?? REMOVED_USER}`}</>}</span>
              <Badge tone={s.tone}>{s.label}</Badge>
              {r.status === "pending" && (admin
                ? <span className="flex gap-2"><InlineAction action={approveRequest} label="Approve" variant="primary" fields={{ id: r.id }} confirm={{ title: `Add ${countOf(r.amount, r.unit)}?`, message: `They are added to the balance of ${name}, who gets a notification.`, confirmLabel: "Approve" }} /><Decline id={r.id} what={countOf(r.amount, r.unit)} name={name} /></span>
                : <InlineAction action={cancelRequest} label="Cancel" fields={{ id: r.id }} confirm={{ title: "Cancel this request?", message: "The admins can no longer approve it.", confirmLabel: "Cancel request", cancelLabel: "Keep it" }} />)}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The monthly package: what the user has, what comes next, and changing it. `staff`: an admin's account, or the workspace's own. */
function PackageCard({ x, plan, own, staff, admin, date, renewal }: { x: Account; plan: CreditPlan; own: boolean; staff: boolean; admin: boolean; date: (d: Date) => string; renewal: { open: CreditOrder | null; failed: CreditOrder | null } }) {
  const p = x.package, running = active(x), free = staff ? 0 : plan.freeGrid;
  const has = p && [p.link && countOf(p.link, "link"), p.audit && countOf(p.audit, "audit"), p.grid && countOf(p.grid, "grid")].filter(Boolean).join(", ");
  const what = !p ? `${free ? `${own ? "You get" : "This user gets"} ${countOf(free, "grid")} each month for free. ` : ""}${plan.packages.length ? "A package gives link building, audit and grid credits each month." : "No monthly packages are offered yet."}`
    : !p.price ? `${has} each month, given by an admin until ${date(x.paidUntil!)}.`
    : !running ? "The last payment did not arrive, so this month has no credits of the package yet."
    : x.renews ? `${has} each month. The next payment of ${formatMoney((x.next ?? p).price, p.currency)} is on ${date(x.paidUntil!)}${x.next ? `, for the ${x.next.name} package` : ""}.`
    : `${has} each month. Cancelled: it ends on ${date(x.paidUntil!)}.`;
  return (
    <section aria-label="Package" className="flex flex-col justify-center rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)]">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-80">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">{p ? `${p.name} package` : "No package"}<PackageBadge x={x} /></h2>
          <p className="mt-1 text-sm text-slate-600">{what}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {admin && !own && !(running && p?.price) && <GivePackage account={x.id} packages={plan.packages} />}
          {admin && p && !p.price && <InlineAction action={endFreePackage} fields={{ account: x.id }} label="End it now" confirm={{ title: "End this package now?", message: "The credits left of this month are gone, and no more are given.", confirmLabel: "End package", tone: "danger" }} />}
          {p && p.price > 0 && x.renews && <InlineAction action={stopPackage} fields={{ account: x.id }} label="Cancel package" variant="ghost" confirm={{ title: `Cancel the ${p.name} package?`, message: `${running ? `It stays until ${date(x.paidUntil!)}` : "It ends now"}, and nothing more is charged for it. Credits that were bought stay.${x.auto.on ? " The automatic top-up stays on; switch it off below if you do not want it." : ""}`, confirmLabel: "Cancel package", cancelLabel: "Keep it", tone: "danger" }} />}
          {admin && !p && !plan.packages.length && <LinkButton size="sm" variant="secondary" href={`${CREDITS_PATH}/manage#packages`}>Set up packages</LinkButton>}
          {own && plan.packages.length > 0 && <LinkButton size="sm" href="/pricing" variant="ghost">Compare packages</LinkButton>}
          {own && plan.packages.length > 0 && <LinkButton size="sm" href={`${CREDITS_PATH}/packages`} variant={p ? "secondary" : "primary"}>{!p ? "See packages" : x.renews || !p.price ? "Change package" : "Keep or change it"}</LinkButton>}
        </div>
      </div>
      {renewal.open && <div className="mt-4"><Notice>The payment for the next {p?.yearly ? "year" : "month"} is on its way. The credits come once the bank confirms it.</Notice></div>}
      {!renewal.open && p && !running && renewal.failed && <div className="mt-4"><Notice tone="red">{renewal.failed.error} It is tried again each day for a week. You can save another card under Payment method.</Notice></div>}
    </section>
  );
}

/** Keeps the buttons of a card beside a long description instead of below it. */
const HEAD = "[&>header>div:first-child]:min-w-0 [&>header>div:first-child]:flex-1 [&>header>div:first-child]:basis-64";
const cardText = (c: NonNullable<Account["card"]>) => `${c.network} ending ${c.last4}`;
function PaymentMethod({ x, own, pay, admin }: { x: Account; own: boolean; pay: boolean; admin: boolean }) {
  const { card } = x;
  return (
    <section id="payment" className="scroll-mt-20">
      <Card title="Payment method" description={`Used for ${own ? "your" : "this user's"} package and the automatic top-up. The card is kept by Stripe, not in PitchGix.`}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <p className="min-w-0 flex-1 basis-60 text-sm text-slate-600">
            {card ? <><b className="font-semibold text-slate-900">{cardText(card)}</b>{card.expires && `, valid until ${card.expires}`}</> : pay ? "No card saved yet." : admin ? <>Payments are off. <Link href={`${CREDITS_PATH}/manage#payments`} className="font-medium text-brand-700 hover:underline">Connect Stripe</Link> to let users pay.</> : "Payments are not on yet."}
          </p>
          {own && pay && <AddCard replace={!!card} />}
          {!own && x.auto.on && <InlineAction action={stopTopUp} fields={{ account: x.id }} label="Stop auto top-up" confirm={{ title: "Stop the automatic top-up?", message: `It buys ${countOf(x.auto.add, "link")} with this card when fewer than ${num(x.auto.below)} are left. The user can switch it on again.`, confirmLabel: "Stop it" }} />}
          {card && !(x.package?.price && x.renews) && <InlineAction action={removeSavedCard} fields={{ account: x.id }} label="Remove" confirm={{ title: "Remove this card?", message: x.auto.on ? "The automatic top-up charges it, so that is switched off too." : "Stripe forgets it as well.", confirmLabel: "Remove card", tone: "danger" }} />}
        </div>
      </Card>
    </section>
  );
}

function AutoTopUpCard({ x, plan, balance, orders }: { x: Account; plan: CreditPlan; balance: number; orders: { open: CreditOrder | null; failed: CreditOrder | null } }) {
  const { auto, card } = x;
  return (
    <Card className={HEAD} title="Auto top-up for link building credits" description="When the balance drops below the line, more credits are bought with your card, so links never have to wait."
      actions={<Badge tone={auto.on ? "green" : "gray"} dot>{auto.on ? "On" : "Off"}</Badge>}>
      <AutoTopUpForm key={JSON.stringify([auto, card])} auto={auto} plan={plan} card={card && cardText(card)} />
      {orders.open ? <div className="mt-5"><Notice>{countOf(orders.open.amount, "link")} for {formatMoney(orders.open.price, orders.open.currency)} are being paid. They are added once the bank confirms it.</Notice></div>
        : auto.on && balance < auto.below && (
          <div className="mt-5 space-y-4 border-t border-line pt-4">
            {orders.failed && <Notice tone="red">The last automatic top-up was not paid: {orders.failed.error}</Notice>}
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 basis-60 text-sm text-slate-600">{orders.failed ? "It is tried again by itself after a day, and after three failures once a week. You can also try it now." : `The balance is already below ${num(auto.below)}. The top-up runs within a few minutes.`}</p>
              <InlineAction action={runTopUp} label={`Buy ${num(auto.add)} now`} confirm={{ title: `Buy ${countOf(auto.add, "link")} now?`, message: "The saved card is charged.", confirmLabel: "Buy now" }} />
            </div>
          </div>
        )}
    </Card>
  );
}

/** Link building credits used per day and per campaign. */
async function Use({ x, timezone }: { x: Account; timezone: string }) {
  const [days, { rows, more }] = await Promise.all([dailyUse(x, "link", 30, timezone), campaignUse(x, 4)]);
  if (!rows.length && !days.some((d) => d.value)) return null;
  const most = Math.max(1, ...rows.map((r) => r.used));
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Link building credits used" description="In the last 30 days"><DailyBars data={days} label="Credits used" /></Card>
      <Card title="Use by campaign" description={more ? `The ${rows.length} that used the most; ${num(more)} more used some` : "All time, without credits that came back"}>
        {!rows.length ? <p className="text-sm text-slate-600">All credits that campaigns used came back.</p> : (
          <ul className="space-y-4">
            {rows.map((r) => (
              <li key={r.id ?? "deleted"}>
                <div className="mb-1.5 flex items-baseline justify-between gap-4 text-sm">
                  {r.id ? <Link href={`/link-building/${r.id}`} className="min-w-0 truncate font-medium text-brand-700 hover:underline">{r.name}</Link> : <span className="text-slate-600">Deleted campaigns</span>}
                  <span className="shrink-0 font-semibold tabular-nums text-slate-900">{num(r.used)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--pgx-track)]" aria-hidden><div className="h-full rounded-full bg-[var(--pgx-chart)]" style={{ width: `${Math.max(1, (r.used / most) * 100)}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/** Payments, with Stripe's receipts. `names`: set for the payments of every user. */
function Orders({ rows, names, date }: { rows: Awaited<ReturnType<typeof listOrders>>; names: Map<string, string> | null; date: (d: Date) => string }) {
  if (!rows.length) return null;
  return (
    <Card title="Payments" description={names ? "The latest payments of every user. Stripe emails each receipt to the person who paid" : "Stripe also emails each receipt to the person who paid"} padded={false}
      actions={names && <LinkButton size="sm" variant="secondary" href="/activity">All purchases</LinkButton>}>
      <Table>
        <thead><tr><Th>Date</Th>{names && <Th>User</Th>}<Th>What was bought</Th><Th className="text-right">Paid</Th><Th className="text-right">Receipt</Th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap text-slate-500">{r.paidAt && date(r.paidAt)}</Td>
              {names && <Td className="whitespace-nowrap"><UserName id={r.buyer} name={r.buyer ? names.get(r.buyer) ?? REMOVED_USER : r.accountId === HOUSE ? "Workspace" : REMOVED_USER} /></Td>}
              <Td className="min-w-56">{orderName(r)}{r.kind === "auto" && ", automatic top-up"}{r.kind === "renew" && ", renewed"}{r.error && <span className="block text-xs text-red-700">{r.error}</span>}</Td>
              <Td className="whitespace-nowrap text-right font-semibold tabular-nums">{formatMoney(r.price, r.currency)}{r.refunded > 0 && <span className="block text-xs font-normal text-slate-600">{formatMoney(r.refunded, r.currency)} paid back</span>}</Td>
              <Td className="text-right">{r.receipt.startsWith("https://") ? <a href={r.receipt} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline">Open</a> : <span className="text-slate-400">-</span>}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}

const SHOW: [Show, string][] = [["all", "All"], ["added", "Added"], ["used", "Used"]];
const WHO = [["", "Everyone"], ["mine", "Only mine"]] as const;
/** `of`: whose, null = everyone's. `choose`: an admin on their own page picks between the two. */
async function Transactions({ of, admin, choose, account, show, page, day }: { of: Account | null; admin: boolean; choose: boolean; account: string; show: Show; page: number; day: (d: Date) => string }) {
  const list = await listTransactions(of, { show, page, units: UNIT_KEYS });
  const names = admin ? await userNames(list.rows.flatMap((r) => [holderOf(r), r.userId])) : new Map<string, string>();
  const now = choose && of ? "mine" : "";
  const query = (s: Show, p = 1, who: string = now) => { const q = new URLSearchParams({ ...(s !== "all" && { show: s }), ...(account && { account }), ...(who && { who }), ...(p > 1 && { page: String(p) }) }).toString(); return q && `?${q}`; };
  const href = (s: Show, p = 1, who: string = now) => `${CREDITS_PATH}${query(s, p, who)}#transactions`;
  const who = (id: string | null) => (!id ? "-" : <UserName id={id} name={names.get(id) ?? REMOVED_USER} />);
  return (
    <section id="transactions" className="scroll-mt-20">
      <Card title="Transaction history" padded={false} className={HEAD}
        description={of ? "Every credit added, used and returned" : "Every credit that users bought, got, used or had returned. The balance is that of the user, right after it"}
        actions={<div className="flex flex-wrap items-center gap-3">{choose && <nav aria-label="Whose transactions" className="pgx-seg">{WHO.map(([k, label]) => <Link key={label} href={href(show, 1, k)} scroll={false} aria-current={k === now ? "page" : undefined}>{label}</Link>)}</nav>}<nav aria-label="Transactions to show" className="pgx-seg">{SHOW.map(([k, label]) => <Link key={k} href={href(k)} scroll={false} aria-current={k === show ? "page" : undefined}>{label}</Link>)}</nav>{list.total > 0 && <a href={`/api/credits/csv${query(show)}`} download className={buttonClass("secondary", "sm")}><Icon name="download" size={14} />CSV</a>}</div>}>
        {!list.total ? <EmptyState title="No transactions here yet" description={show === "all" ? "Credits that are bought or added, and those that are used, show here." : "Nothing matches this choice."} /> : (
          <>
            <Table>
              <thead><tr><Th>Date</Th><Th>Description</Th><Th>Credits</Th><Th>Type</Th>{admin && <><Th>User</Th><Th>Done by</Th></>}<Th className="text-right">Amount</Th><Th className="text-right">Balance</Th></tr></thead>
              <tbody>
                {list.rows.map((r) => (
                  <tr key={r.id}>
                    <Td className="whitespace-nowrap text-slate-500">{day(r.createdAt)}</Td>
                    <Td className="min-w-56 break-words">{r.campaignId ? <Link href={`/link-building/${r.campaignId}`} className="font-medium text-brand-700 hover:underline">{r.note}</Link> : r.note}</Td>
                    <Td className="whitespace-nowrap">{UNIT[r.unit]}</Td>
                    <Td><Badge tone={KIND[r.kind].tone}>{KIND[r.kind].label}</Badge></Td>
                    {admin && <><Td className="whitespace-nowrap">{holderOf(r) ? who(holderOf(r)) : r.accountId === HOUSE ? "Workspace" : REMOVED_USER}</Td><Td className="whitespace-nowrap">{r.userId ? who(r.userId) : "Automatic"}</Td></>}
                    <Td className="whitespace-nowrap text-right font-semibold tabular-nums"><span className={r.amount > 0 ? "text-emerald-700" : "text-red-700"}>{signed(r.amount)}</span></Td>
                    <Td className="text-right tabular-nums">{num(r.balance)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <PageLinks page={list.page} per={PER_PAGE} n={list.total} shown={list.rows.length} href={(p) => href(show, p)} />
          </>
        )}
      </Card>
    </section>
  );
}

/** Someone came from a campaign: what it still needs, and the way back to it. */
function ForCampaign({ need, own, plan, admin, pay }: { need: NonNullable<Awaited<ReturnType<typeof campaignNeeds>>>; /** false: an admin looks at the campaign of another user, who pays for it */ own: boolean; plan: CreditPlan; admin: boolean; pay: boolean }) {
  const { id, name, credits, balance, missing } = need, open = unsent(need.status), start = admin && need.status === "approved", amount = Math.min(missing, MAX_ORDER), cost = quote(plan, amount);
  return (
    <section aria-label="Your campaign" className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-2xl border-2 border-brand-600 bg-surface p-5">
      <div className="min-w-0 flex-1 basis-72">
        <h2 className="break-words text-base font-semibold text-slate-900">{missing ? `"${name}" needs ${countOf(missing, "link").replace(" link", " more link")} for all of its links` : `There are enough credits for "${name}"`}</h2>
        <p className="mt-1 text-sm text-slate-600">All of its links together need {num(credits)}, and {own ? "you have" : "its user has"} {num(balance)}. {open ? "Your draft is saved. Submitting is free: each link uses its credits when it is published." : "Each link uses its credits when it is published."}</p>
      </div>
      <div className="flex flex-wrap items-start gap-2.5">
        <LinkButton href={open ? `/link-building/new?id=${id}&step=review` : `/link-building/${id}`} variant={missing ? "secondary" : "primary"}>{open ? "Continue to submit" : start ? "Continue to start" : "Back to campaign"}</LinkButton>
        {!own ? <LinkButton href={`${CREDITS_PATH}?account=${need.account}`}>Open the credits of its user</LinkButton> : missing > 0 && (cost || !admin) && <BuyMissing amount={amount} price={cost ? formatMoney(cost.total, plan.currency) : ""} admin={admin} pay={pay && !!cost} campaign={id} />}
      </div>
    </section>
  );
}

const Titled = ({ icon, children }: { icon: IconName; children: ReactNode }) => <span className="flex items-center gap-2"><Icon name={icon} size={16} className="text-brand-600" />{children}</span>;

export async function CreditsView({ searchParams }: { searchParams: Search }) {
  const user = await requireAnyTool(CREDIT_TOOLS), admin = user.role === "admin", usable = unitsFor(user.tools), has = (u: CreditUnit) => usable.includes(u);
  const params = await searchParams, show = readShow(params.show), page = Math.max(1, Math.trunc(Number(params.page)) || 1);
  const x = await pickAccount(user, String(params.account ?? "")), own = x.userId === user.id, account = own ? "" : x.id, campaign = own && has("link") && isUuid(String(params.campaign ?? "")) ? String(params.campaign) : "";
  /** Whose payments and transactions show: null = everyone's. */
  const of = historyOf(user, x, params.who);
  // after the page is sent, so a slow answer from Stripe never holds it up; what it finds shows with the next look
  after(() => checkOpenOrders(of?.id ?? null));
  const [need, settings, left, asks, name, staff, orders, renewal, paidOrders] = await Promise.all([
    campaign ? campaignNeeds(user, campaign) : null, getSettings(), balances(x.id), listAsks(user), accountName(x), isStaff(x.id), autoOrders(x.id), autoOrders(x.id, "renew"), listOrders(of),
  ]);
  const names = admin ? await userNames([...[...asks.waiting, ...asks.answered].flatMap((r) => [r.userId, r.decidedBy]), ...paidOrders.map((r) => r.buyer)]) : new Map<string, string>();
  const plan = admin ? settings.linkCreditPlan : publicPlan(settings.linkCreditPlan), pay = !!settings.stripeKeyEnc, paid = typeof params.paid === "string" ? params.paid : "", timezone = settings.timezone || "UTC", rates = settings.linkRates;
  const day = (d: Date) => d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: timezone }), date = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: timezone });
  /** Where a balance comes from: what ends with the month, and what never ends. */
  const parts = (b: Left, use: string) => (b.left === null ? `${use}. No limit.` : !b.left ? use : [b.month > 0 && `${num(b.month)} until ${date(x.periodEnd)}`, b.extra > 0 && `${num(b.extra)} never expire`].filter(Boolean).join(", "));
  const low = has("link") && (left.link.left ?? 0) < x.auto.below, change = (unit: CreditUnit) => admin && <ChangeCredits account={x.id} unit={unit} balance={left[unit].extra} />;
  const costs = [rates.citation.credits, rates.niche.credits, rates.city.credits], linkCost = costs.every((c) => c === costs[0]) ? `Each link uses ${countOf(costs[0], "link").replace(" link building", "")} when it is published.` : `A published link uses ${num(costs[0])} (citation), ${num(costs[1])} (Niche Blog) or ${num(costs[2])} (City Blog) credits.`;
  const about: Record<CreditUnit, { icon: IconName; text: string }> = {
    link: { icon: "link", text: `${linkCost} Planning, submitting and starting a campaign is free.` },
    audit: { icon: "audit", text: plan.chargeAudits ? "One credit runs one audit: Business Profile, deep, or a full one from the audit widget." : "Audits do not use credits now." },
    grid: { icon: "grid", text: "One credit is one point on a map scan, for one keyword. Points that could not be measured use none." },
  };
  // everyone sees all three kinds. An admin buys what has a price, and can add or remove the rest; a user can ask for any of them
  const sold = own ? UNIT_KEYS.filter((u) => !admin || hasPrices(plan, u)) : [], given = admin ? UNIT_KEYS.filter((u) => !sold.includes(u)) : [];
  const locked = "Your team does not have this tool yet";
  return (
    <div className="space-y-6">
      <LinkCampaignRefresh />
      {paid && <PaidNotice id={paid} campaign={need?.id ?? ""} />}
      {!own && <Notice>You see the credits of <b className="font-semibold">{name}</b>. <Link href={CREDITS_PATH} className="font-medium underline">Back to your own</Link></Notice>}
      {need && <ForCampaign need={need} own={need.account === x.id} plan={plan} admin={admin} pay={pay} />}
      {(x.package || plan.packages.length > 0 || admin) && <PackageCard x={x} plan={plan} own={own} staff={staff} admin={admin} date={date} renewal={renewal} />}
      <section aria-label="Balances" className="flex flex-wrap gap-4 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-44">
        <Stat label="Link building credits" value={num(left.link.left ?? 0)} tone={low ? "bad" : "default"} sub={has("link") ? `${low ? "Low balance. " : ""}${parts(left.link, "Used when a link is published")}` : locked} />
        <Stat label="Audit credits" value={num(left.audit.left ?? 0)} sub={!has("audit") ? locked : plan.chargeAudits ? parts(left.audit, "1 credit = 1 Business Profile audit") : "Audits do not use credits now"} />
        <Stat label="Grid credits" value={left.grid.left === null ? "No limit" : num(left.grid.left)} sub={has("grid") ? parts(left.grid, "1 credit = 1 point on a map scan") : locked} />
      </section>
      {asks.waiting.length > 0 && <Requests admin={admin} waiting={asks.waiting} answered={asks.answered} names={names} day={day} />}
      <div id="get" className="!m-0 scroll-mt-20" />
      {sold.map((unit) => (
        <Card key={unit} className={HEAD} title={<Titled icon={about[unit].icon}>{UNIT[unit]} credits</Titled>} actions={change(unit)} description={`${about[unit].text} Credits you buy never expire.`}>
          <GetCredits unit={unit} plan={plan} admin={admin} pay={pay && hasPrices(plan, unit)} campaign={need?.id ?? ""} locked={!has(unit)} />
        </Card>
      ))}
      {given.length > 0 && (
        <Card title="Add or remove credits" description="Without a payment. Credits you add never expire.">
          <ul className="flex flex-wrap gap-3">{given.map((unit) => <li key={unit} className="flex min-w-0 flex-1 basis-80 flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--pgx-card-border)] p-3 text-sm font-medium text-slate-900"><Titled icon={about[unit].icon}>{UNIT[unit]}</Titled>{change(unit)}</li>)}</ul>
        </Card>
      )}
      {(own || x.card) && <PaymentMethod x={x} own={own} pay={pay} admin={admin} />}
      {own && pay && has("link") && (x.auto.on || hasPrices(plan, "link")) && <AutoTopUpCard x={x} plan={plan} balance={left.link.left ?? 0} orders={orders} />}
      {!asks.waiting.length && <Requests admin={admin} waiting={[]} answered={asks.answered} names={names} day={day} />}
      {has("link") && <Use x={x} timezone={timezone} />}
      <Orders rows={paidOrders} names={of ? null : names} date={date} />
      <Transactions of={of} admin={admin} choose={admin && own} account={account} show={show} page={page} day={day} />
      <ScrollToPart />
    </div>
  );
}
