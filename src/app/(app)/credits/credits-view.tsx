// What the Credits page shows: the package and the balances of one team, getting more, requests, use and every transaction.
// Someone sees only the kinds of credit their tools use. An admin can open the page of any team, to add credits or give a package.
import type { ReactNode } from "react";
import Link from "next/link";
import { requireAnyTool, type CurrentUser } from "@/lib/auth";
import type { LinkCreditAskStatus } from "@/db/schema";
import { HOUSE, LinkError, accountOf, active, balances, type Account, type Left } from "@/lib/link-building/credit-accounts";
import { CREDIT_TOOLS, MAX_ORDER, countOf, publicPlan, quote, unitsFor, type CreditPlan, type CreditUnit } from "@/lib/link-building/credit-plan";
import { autoOrders, listOrders, orderName, type CreditOrder } from "@/lib/link-building/credit-orders";
import { KIND, UNIT } from "@/lib/link-building/credit-labels";
import { CREDITS_PATH, PER_PAGE, accountName, dailyUse, listAsks, listTransactions, mayPay, pickAccount, readShow, seesAll, useByCampaign as campaignUse, useByMember as memberUse, type Ask, type Show } from "@/lib/link-building/credits";
import { unsent } from "@/lib/link-building/status";
import { campaignNeeds } from "@/lib/link-building/store";
import { REMOVED_USER, ownersFor, userNames, type Owners } from "@/lib/owners";
import { formatMoney } from "@/lib/price";
import { isUuid } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { DailyBars } from "@/components/bar-chart";
import { InlineAction } from "@/components/forms";
import { Icon, type IconName } from "@/components/icons";
import { OwnerFilter, UserName } from "@/components/owner";
import { PageLinks } from "@/components/page-links";
import { Badge, Card, EmptyState, LinkButton, Notice, Stat, Table, Td, Th, buttonClass } from "@/components/ui";
import { LinkCampaignRefresh } from "../link-building/link-campaign-refresh";
import { approveRequest, cancelRequest, endTeamPackage, removeSavedCard, runTopUp, stopPackage, stopTopUp } from "./actions";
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
                ? <span className="flex gap-2"><InlineAction action={approveRequest} label="Approve" variant="primary" fields={{ id: r.id }} confirm={{ title: `Add ${countOf(r.amount, r.unit)}?`, message: `They are added to the balance of their team, and ${name} gets a notification.`, confirmLabel: "Approve" }} /><Decline id={r.id} what={countOf(r.amount, r.unit)} name={name} /></span>
                : <InlineAction action={cancelRequest} label="Cancel" fields={{ id: r.id }} confirm={{ title: "Cancel this request?", message: "The admins can no longer approve it.", confirmLabel: "Cancel request", cancelLabel: "Keep it" }} />)}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The monthly package: what the team has, what comes next, and changing it. */
function PackageCard({ x, plan, own, may, admin, date, renewal }: { x: Account; plan: CreditPlan; own: boolean; may: boolean; admin: boolean; date: (d: Date) => string; renewal: { open: CreditOrder | null; failed: CreditOrder | null } }) {
  const p = x.package, running = active(x), free = x.id === HOUSE ? 0 : plan.freeGrid;
  const has = p && [p.link && countOf(p.link, "link"), p.audit && countOf(p.audit, "audit"), p.grid && countOf(p.grid, "grid")].filter(Boolean).join(", ");
  const what = !p ? (free ? `Without a package a team gets ${countOf(free, "grid")} each month. A package adds link building and audit credits.` : "A package gives link building, audit and grid credits each month.")
    : !p.price ? `${has} each month, given by an admin until ${date(x.paidUntil!)}.`
    : !running ? "The last payment did not arrive, so this month has no credits of the package yet."
    : x.renews ? `${has} each month. The next payment of ${formatMoney((x.next ?? p).price, p.currency)} is on ${date(x.paidUntil!)}${x.next ? `, for the ${x.next.name} package` : ""}.`
    : `${has} each month. Cancelled: it ends on ${date(x.paidUntil!)}.`;
  return (
    <section aria-label="Package" className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)]">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-80">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">{p ? `${p.name} package` : "No package"}<PackageBadge x={x} /></h2>
          <p className="mt-1 text-sm text-slate-600">{what}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {admin && !own && !(running && p?.price) && <GivePackage account={x.id} packages={plan.packages} />}
          {admin && p && !p.price && <InlineAction action={endTeamPackage} fields={{ account: x.id }} label="End it now" confirm={{ title: "End this package now?", message: "The credits left of this month are gone, and no more are given.", confirmLabel: "End package", tone: "danger" }} />}
          {p && p.price > 0 && x.renews && may && <InlineAction action={stopPackage} fields={{ account: x.id }} label="Cancel package" variant="ghost" confirm={{ title: `Cancel the ${p.name} package?`, message: `${running ? `The team keeps it until ${date(x.paidUntil!)}` : "It ends now"}, and nothing more is charged for it. Credits that were bought stay.${x.auto.on ? " The automatic top-up stays on; switch it off below if you do not want it." : ""}`, confirmLabel: "Cancel package", cancelLabel: "Keep it", tone: "danger" }} />}
          {own && plan.packages.length > 0 && <LinkButton size="sm" href={`${CREDITS_PATH}/packages`} variant={p ? "secondary" : "primary"}>{!p || !may ? "See packages" : x.renews || !p.price ? "Change package" : "Keep or change it"}</LinkButton>}
        </div>
      </div>
      {renewal.open && <div className="mt-4"><Notice>The payment for the next {p?.yearly ? "year" : "month"} is on its way. The credits come once the bank confirms it.</Notice></div>}
      {!renewal.open && p && !running && renewal.failed && <div className="mt-4"><Notice tone="red">{renewal.failed.error} It is tried again each day for a week. You can save another card under Payment method.</Notice></div>}
    </section>
  );
}

const cardText = (c: NonNullable<Account["card"]>) => `${c.network} ending ${c.last4}`;
function PaymentMethod({ x, own, pay, admin }: { x: Account; own: boolean; pay: boolean; admin: boolean }) {
  const { card } = x;
  return (
    <section id="payment" className="scroll-mt-20">
      <Card title="Payment method" description={`Used for ${own ? "your" : "this"} team's package and the automatic top-up. The card is kept by Stripe, not in PitchGix.`}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <p className="min-w-0 flex-1 basis-60 text-sm text-slate-600">
            {card ? <><b className="font-semibold text-slate-900">{cardText(card)}</b>{card.expires && `, valid until ${card.expires}`}</> : pay ? "No card saved yet." : admin ? <>Payments are off. <Link href="/credits/manage#payments" className="font-medium text-brand-700 hover:underline">Connect Stripe</Link> to let teams pay.</> : "Payments are not on yet."}
          </p>
          {own && pay && <AddCard replace={!!card} />}
          {!own && x.auto.on && <InlineAction action={stopTopUp} fields={{ account: x.id }} label="Stop auto top-up" confirm={{ title: "Stop the automatic top-up?", message: `It buys ${countOf(x.auto.add, "link")} with this card when fewer than ${num(x.auto.below)} are left. The team can switch it on again.`, confirmLabel: "Stop it" }} />}
          {card && !(x.package?.price && x.renews) && <InlineAction action={removeSavedCard} fields={{ account: x.id }} label="Remove" confirm={{ title: "Remove this card?", message: x.auto.on ? "The automatic top-up charges it, so that is switched off too." : "Stripe forgets it as well.", confirmLabel: "Remove card", tone: "danger" }} />}
        </div>
      </Card>
    </section>
  );
}

function AutoTopUpCard({ x, plan, balance, orders }: { x: Account; plan: CreditPlan; balance: number; orders: { open: CreditOrder | null; failed: CreditOrder | null } }) {
  const { auto, card } = x;
  return (
    <Card title="Auto top-up for link building credits" description="When the balance drops below the line, more credits are bought with your card, so links never have to wait."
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

/** Link building credits used per day and per campaign, and what each person used. */
async function Use({ user, x, by, timezone, links }: { user: CurrentUser; x: Account; by: string; timezone: string; links: boolean }) {
  const [days, { rows, more }, people] = await Promise.all([links ? dailyUse(user, x, "link", by, 30, timezone) : [], links ? campaignUse(user, x, by, 4) : { rows: [], more: 0 }, by ? [] : memberUse(user, x, 30)]);
  const most = Math.max(1, ...rows.map((r) => r.used)), some = rows.length > 0 || days.some((d) => d.value);
  return (
    <>
      {some && (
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
      )}
      {people.length > 0 && (
        <Card title="Use by person" description="Credits each person's work used in the last 30 days" padded={false}>
          <Table>
            <thead><tr><Th>Person</Th><Th className="text-right">Link building</Th><Th className="text-right">Audit</Th><Th className="text-right">Grid</Th></tr></thead>
            <tbody>{people.map((p) => <tr key={p.id ?? "removed"}><Td className="font-medium text-slate-900">{p.name}</Td>{(["link", "audit", "grid"] as const).map((u) => <Td key={u} className="text-right tabular-nums">{num(p[u])}</Td>)}</tr>)}</tbody>
          </Table>
        </Card>
      )}
    </>
  );
}

/** Payments, with Stripe's receipts. */
function Orders({ rows, date }: { rows: CreditOrder[]; date: (d: Date) => string }) {
  if (!rows.length) return null;
  return (
    <Card title="Payments" description="Stripe also emails each receipt to the person who paid" padded={false}>
      <Table>
        <thead><tr><Th>Date</Th><Th>What was bought</Th><Th className="text-right">Paid</Th><Th className="text-right">Receipt</Th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap text-slate-500">{r.paidAt && date(r.paidAt)}</Td>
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
async function Transactions({ user, x, team, owners, show, page, day }: { user: CurrentUser; x: Account; team: string; owners: Owners | null; show: Show; page: number; day: (d: Date) => string }) {
  const all = seesAll(user, x), admin = user.role === "admin", list = await listTransactions(user, x, { show, by: owners?.by ?? "", page, units: unitsFor(user.tools) });
  const names = all ? await userNames(list.rows.flatMap((r) => [r.ownerId, r.userId])) : new Map<string, string>();
  const query = (s: Show, p = 1) => { const q = new URLSearchParams({ ...(s !== "all" && { show: s }), ...(owners?.param && { by: owners.param }), ...(team && { team }), ...(p > 1 && { page: String(p) }) }).toString(); return q && `?${q}`; };
  const href = (s: Show, p = 1) => `${CREDITS_PATH}${query(s, p)}#transactions`;
  const who = (id: string | null) => (!id ? "-" : admin ? <UserName id={id} name={names.get(id) ?? REMOVED_USER} /> : names.get(id) ?? REMOVED_USER);
  return (
    <section id="transactions" className="scroll-mt-20">
      <Card title="Transaction history" padded={false}
        description={all ? "Every credit added, used and returned" : "Credits added for your team, and those you used. Your colleagues use the same balance, so it can change between two lines."}
        actions={<div className="flex flex-wrap items-center gap-3"><nav aria-label="Transactions to show" className="pgx-seg">{SHOW.map(([k, label]) => <Link key={k} href={href(k)} scroll={false} aria-current={k === show ? "page" : undefined}>{label}</Link>)}</nav>{list.total > 0 && <a href={`/api/credits/csv${query(show)}`} download className={buttonClass("secondary", "sm")}><Icon name="download" size={14} />CSV</a>}</div>}>
        <OwnerFilter owners={owners} path={CREDITS_PATH} params={{ show: show === "all" ? "" : show, team }} className="border-b border-line px-5 py-3" />
        {!list.total ? <EmptyState title="No transactions here yet" description={show === "all" && !owners?.by ? "Credits that are bought or added, and those that are used, show here." : "Nothing matches this choice."} /> : (
          <>
            <Table>
              <thead><tr><Th>Date</Th><Th>Description</Th><Th>Credits</Th><Th>Type</Th>{all && <><Th>User</Th><Th>Done by</Th></>}<Th className="text-right">Amount</Th><Th className="text-right">Balance</Th></tr></thead>
              <tbody>
                {list.rows.map((r) => (
                  <tr key={r.id}>
                    <Td className="whitespace-nowrap text-slate-500">{day(r.createdAt)}</Td>
                    <Td className="min-w-56 break-words">{r.campaignId ? <Link href={`/link-building/${r.campaignId}`} className="font-medium text-brand-700 hover:underline">{r.note}</Link> : r.note}</Td>
                    <Td className="whitespace-nowrap">{UNIT[r.unit]}</Td>
                    <Td><Badge tone={KIND[r.kind].tone}>{KIND[r.kind].label}</Badge></Td>
                    {all && <><Td className="whitespace-nowrap">{who(r.ownerId)}</Td><Td className="whitespace-nowrap">{r.userId ? who(r.userId) : "Automatic"}</Td></>}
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
function ForCampaign({ need, plan, admin, pay }: { need: NonNullable<Awaited<ReturnType<typeof campaignNeeds>>>; plan: CreditPlan; admin: boolean; pay: boolean }) {
  const { id, name, credits, balance, missing } = need, open = unsent(need.status), start = admin && need.status === "approved", amount = Math.min(missing, MAX_ORDER), cost = quote(plan, amount);
  return (
    <section aria-label="Your campaign" className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-2xl border-2 border-brand-600 bg-surface p-5">
      <div className="min-w-0 flex-1 basis-72">
        <h2 className="break-words text-base font-semibold text-slate-900">{missing ? `"${name}" needs ${countOf(missing, "link").replace(" link", " more link")} for all of its links` : `Your team has enough credits for "${name}"`}</h2>
        <p className="mt-1 text-sm text-slate-600">All of its links together need {num(credits)}, and your team has {num(balance)}. {open ? "Your draft is saved. Submitting is free: each link uses its credits when it is published." : "Each link uses its credits when it is published."}</p>
      </div>
      <div className="flex flex-wrap items-start gap-2.5">
        <LinkButton href={open ? `/link-building/new?id=${id}&step=review` : `/link-building/${id}`} variant={missing ? "secondary" : "primary"}>{open ? "Continue to submit" : start ? "Continue to start" : "Back to campaign"}</LinkButton>
        {missing > 0 && <BuyMissing amount={amount} price={cost ? formatMoney(cost.total, plan.currency) : ""} admin={admin} pay={pay} campaign={id} />}
      </div>
    </section>
  );
}

const Titled = ({ icon, children }: { icon: IconName; children: ReactNode }) => <span className="flex items-center gap-2"><Icon name={icon} size={16} className="text-brand-600" />{children}</span>;

export async function CreditsView({ searchParams }: { searchParams: Search }) {
  const user = await requireAnyTool(CREDIT_TOOLS), admin = user.role === "admin", units = unitsFor(user.tools), has = (u: CreditUnit) => units.includes(u);
  const params = await searchParams, show = readShow(params.show), page = Math.max(1, Math.trunc(Number(params.page)) || 1), owners = await ownersFor(user, params.by, "all"), team = admin && !owners?.by && isUuid(String(params.team ?? "")) ? String(params.team) : "";
  const x = await pickAccount(user, team, owners?.by ?? "").catch((e) => { if (e instanceof LinkError) return null; throw e; });
  if (!x) return <Card padded={false}><EmptyState title={owners?.other ? `${owners.name} has no team` : "You are not in a team yet"} description={owners?.other ? "Credits belong to teams. Pick a team for this user on the Team page." : "Credits belong to teams. Ask an admin to add you to one."} action={owners?.other ? <LinkButton href="/team">Open Team</LinkButton> : undefined} /></Card>;
  const own = x.id === (await accountOf(user.id).catch(() => "")), may = own ? mayPay(user, x) : admin, campaign = own && has("link") && isUuid(String(params.campaign ?? "")) ? String(params.campaign) : "";
  const [need, settings, left, asks, name, orders, renewal, paidOrders] = await Promise.all([
    campaign ? campaignNeeds(user, campaign) : null, getSettings(), balances(x.id), listAsks(user), accountName(x), autoOrders(x.id), autoOrders(x.id, "renew"), listOrders(user, x),
  ]);
  const names = admin ? await userNames([...asks.waiting, ...asks.answered].flatMap((r) => [r.userId, r.decidedBy])) : new Map<string, string>();
  const plan = admin ? settings.linkCreditPlan : publicPlan(settings.linkCreditPlan), pay = !!settings.stripeKeyEnc, paid = typeof params.paid === "string" ? params.paid : "", timezone = settings.timezone || "UTC", rates = settings.linkRates;
  const day = (d: Date) => d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: timezone }), date = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: timezone });
  /** Where a balance comes from: what ends with the month, and what never ends. */
  const parts = (b: Left, use: string) => (b.left === null ? `${use}. No limit.` : !b.left ? use : [b.month > 0 && `${num(b.month)} until ${date(x.periodEnd)}`, b.extra > 0 && `${num(b.extra)} never expire`].filter(Boolean).join(", "));
  const low = (left.link.left ?? 0) < x.auto.below, change = (unit: CreditUnit) => admin && <ChangeCredits account={x.id} unit={unit} balance={left[unit].extra} />;
  const costs = [rates.citation.credits, rates.niche.credits, rates.city.credits], linkCost = costs.every((c) => c === costs[0]) ? `Each link uses ${countOf(costs[0], "link").replace(" link building", "")} when it is published.` : `A published link uses ${num(costs[0])} (citation), ${num(costs[1])} (Niche Blog) or ${num(costs[2])} (City Blog) credits.`;
  const about: Record<CreditUnit, { icon: IconName; text: string }> = {
    link: { icon: "link", text: `${linkCost} Planning, submitting and starting a campaign is free.` },
    audit: { icon: "audit", text: plan.chargeAudits ? "One credit runs one Business Profile audit, also a deep audit or a full audit from the audit widget. The widget's free report uses none." : "Audits do not use credits now." },
    grid: { icon: "grid", text: "One credit is one point on a map scan, for one keyword. Points that could not be measured use none." },
  };
  return (
    <div className="space-y-6">
      <LinkCampaignRefresh />
      {paid && <PaidNotice id={paid} campaign={need?.id ?? ""} />}
      {!own && <Notice>You see the credits of <b className="font-semibold">{name}</b>. <Link href={CREDITS_PATH} className="font-medium underline">Back to your own</Link></Notice>}
      {need && <ForCampaign need={need} plan={plan} admin={admin} pay={pay} />}
      <PackageCard x={x} plan={plan} own={own} may={may} admin={admin} date={date} renewal={renewal} />
      <section aria-label="Balances" className="grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
        {has("link") && <Stat label="Link building credits" value={num(left.link.left ?? 0)} tone={low ? "bad" : "default"} sub={`${low ? "Low balance. " : ""}${parts(left.link, "Used when a link is published")}`} />}
        {has("audit") && <Stat label="Audit credits" value={num(left.audit.left ?? 0)} sub={plan.chargeAudits ? parts(left.audit, "1 credit = 1 Business Profile audit") : "Audits do not use credits now"} />}
        {has("grid") && <Stat label="Grid credits" value={left.grid.left === null ? "No limit" : num(left.grid.left)} sub={parts(left.grid, "1 credit = 1 point on a map scan")} />}
      </section>
      {asks.waiting.length > 0 && <Requests admin={admin} waiting={asks.waiting} answered={asks.answered} names={names} day={day} />}
      <div id="get" className="!m-0 scroll-mt-20" />
      {units.map((unit) => own ? (
        <Card key={unit} title={<Titled icon={about[unit].icon}>{UNIT[unit]} credits</Titled>} actions={change(unit)} description={`${about[unit].text} Credits you buy never expire.`}>
          <GetCredits unit={unit} plan={plan} admin={admin} pay={pay} campaign={need?.id ?? ""} />
        </Card>
      ) : null)}
      {!own && (
        <Card title="Add or remove credits" description="Without a payment. Credits you add never expire.">
          <ul className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]">{units.map((unit) => <li key={unit} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--pgx-card-border)] p-3 text-sm font-medium text-slate-900">{UNIT[unit]}{change(unit)}</li>)}</ul>
        </Card>
      )}
      {may && (own || x.card) && <PaymentMethod x={x} own={own} pay={pay} admin={admin} />}
      {own && may && pay && has("link") && <AutoTopUpCard x={x} plan={plan} balance={left.link.left ?? 0} orders={orders} />}
      {!asks.waiting.length && <Requests admin={admin} waiting={[]} answered={asks.answered} names={names} day={day} />}
      <Use user={user} x={x} by={owners?.by ?? ""} timezone={timezone} links={has("link")} />
      <Orders rows={paidOrders} date={date} />
      <Transactions user={user} x={x} team={team} owners={owners} show={show} page={page} day={day} />
      <ScrollToPart />
    </div>
  );
}
