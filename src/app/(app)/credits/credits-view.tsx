// What the Credits page shows everyone: the team's balances, getting more, requests, use and every transaction.
// Someone sees only the kinds of credit their tools use.
import type { ReactNode } from "react";
import Link from "next/link";
import { requireAnyTool, type CurrentUser } from "@/lib/auth";
import type { LinkCreditAskStatus, LinkCreditKind } from "@/db/schema";
import { credits as gridCredits } from "@/lib/gmb/grid/credits";
import { CREDIT_TOOLS, CURRENCIES, MAX_ORDER, MAX_PACKS, MAX_TIERS, countOf, offerOf, publicPlan, quote, unitsFor, type CreditPlan, type CreditUnit } from "@/lib/link-building/credit-plan";
import { autoOrders, savedCard, type CreditOrder, type SavedCard } from "@/lib/link-building/credit-orders";
import { CREDITS_PATH, PER_PAGE, creditTotals, creditsWaiting, dailyUse, listAsks, listTransactions, readShow, useByCampaign as campaignUse, type Ask, type Show } from "@/lib/link-building/credits";
import { unsent } from "@/lib/link-building/status";
import { campaignNeeds, creditBalance } from "@/lib/link-building/store";
import { REMOVED_USER, ownersFor, userNames, type Owners } from "@/lib/owners";
import { formatMoney } from "@/lib/price";
import { isUuid } from "@/lib/scope";
import { getSettings } from "@/lib/settings";
import { DailyBars } from "@/components/bar-chart";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Icon, type IconName } from "@/components/icons";
import { OwnerFilter, UserName } from "@/components/owner";
import { PageLinks } from "@/components/page-links";
import { Badge, Card, CollapsibleCard, EmptyState, Field, LinkButton, Notice, Select, Stat, Table, Td, Th } from "@/components/ui";
import { LinkCampaignRefresh } from "../link-building/link-campaign-refresh";
import { approveRequest, cancelRequest, removeSavedCard, runTopUp, saveOffer } from "./actions";
import { AddCard, AutoTopUpForm, BuyMissing, ChangeCredits, Decline, GetCredits, OfferLines, PaidNotice, ScrollToPart } from "./get-credits";

export type Search = Promise<Record<string, string | string[] | undefined>>;
const num = (n: number) => n.toLocaleString("en"), signed = (n: number) => `${n > 0 ? "+" : ""}${num(n)}`;
const KIND: Record<LinkCreditKind, { label: string; tone: "green" | "blue" | "amber" | "gray" | "violet" }> = {
  topup: { label: "Top-up", tone: "green" }, purchase: { label: "Purchase", tone: "green" }, bonus: { label: "Bonus", tone: "violet" }, auto: { label: "Automatic top-up", tone: "green" }, removal: { label: "Removed", tone: "amber" }, usage: { label: "Used", tone: "blue" }, refund: { label: "Returned", tone: "violet" },
};
const UNIT: Record<CreditUnit, string> = { link: "Link building", audit: "Audit", grid: "Grid" };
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
                ? <span className="flex gap-2"><InlineAction action={approveRequest} label="Approve" variant="primary" fields={{ id: r.id }} confirm={{ title: `Add ${countOf(r.amount, r.unit)}?`, message: `They are added to the team's balance, and ${name} gets a notification.`, confirmLabel: "Approve" }} /><Decline id={r.id} what={countOf(r.amount, r.unit)} name={name} /></span>
                : <InlineAction action={cancelRequest} label="Cancel" fields={{ id: r.id }} confirm={{ title: "Cancel this request?", message: "The admins can no longer approve it.", confirmLabel: "Cancel request", cancelLabel: "Keep it" }} />)}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const cardText = (c: SavedCard) => `${c.network} ending ${c.last4}`;
function PaymentMethod({ card, pay, charging }: { card: SavedCard | null; pay: boolean; charging: boolean }) {
  return (
    <section id="payment" className="scroll-mt-20">
      <Card title="Payment method" description="Used for the automatic top-up. The card is kept by Stripe, not in PitchGix.">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <p className="min-w-0 flex-1 basis-60 text-sm text-slate-600">
            {card ? <><b className="font-semibold text-slate-900">{cardText(card)}</b>{card.expires && `, valid until ${card.expires}`}</> : pay ? "No card saved yet." : <>Payments are off. <Link href="#payments" className="font-medium text-brand-700 hover:underline">Connect Stripe</Link> to save a card and let users pay for credits.</>}
          </p>
          {pay && <AddCard replace={!!card} />}
          {card && <InlineAction action={removeSavedCard} label="Remove" confirm={{ title: "Remove this card?", message: charging ? "The automatic top-up charges it, so that is switched off too." : "Stripe forgets it as well.", confirmLabel: "Remove card", tone: "danger" }} />}
        </div>
      </Card>
    </section>
  );
}

function AutoTopUpCard({ plan, balance, card, pay, orders }: { plan: CreditPlan; balance: number; card: SavedCard | null; pay: boolean; orders: { open: CreditOrder | null; failed: CreditOrder | null } }) {
  const { auto } = plan;
  return (
    <Card title="Auto top-up for link building credits" description="When the team's balance drops below the line, more credits are added, so running campaigns never stop."
      actions={<Badge tone={auto.on ? "green" : "gray"} dot>{auto.on ? "On" : "Off"}</Badge>}>
      <AutoTopUpForm key={JSON.stringify([auto, card])} plan={plan} card={card && cardText(card)} pay={pay} />
      {orders.open ? <div className="mt-5"><Notice>{countOf(orders.open.amount, "link")} for {formatMoney(orders.open.price, orders.open.currency)} are being paid. They are added once the bank confirms it.</Notice></div>
        : auto.on && balance < auto.below && (
          <div className="mt-5 space-y-4 border-t border-line pt-4">
            {auto.charge && orders.failed && <Notice tone="red">The last automatic top-up was not paid: {orders.failed.error}</Notice>}
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 basis-60 text-sm text-slate-600">{auto.charge && orders.failed ? "It is tried again after a day, when a campaign uses credits. You can also try it now." : `The balance is already below ${num(auto.below)}. The top-up runs the next time a campaign uses credits.`}</p>
              <InlineAction action={runTopUp} label={`${auto.charge ? "Buy" : "Add"} ${num(auto.add)} now`} confirm={auto.charge ? { title: `Buy ${countOf(auto.add, "link")} now?`, message: "The saved card is charged.", confirmLabel: "Buy now" } : undefined} />
            </div>
          </div>
        )}
    </Card>
  );
}

/** Credits used per day and per campaign. */
async function Use({ user, by, timezone }: { user: CurrentUser; by: string; timezone: string }) {
  const [days, { rows, more }] = await Promise.all([dailyUse(user, by, 30, timezone), campaignUse(user, by, 4)]);
  const most = Math.max(1, ...rows.map((r) => r.used));
  if (!rows.length && !days.some((d) => d.value)) return null;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Credits used" description="By campaigns, in the last 30 days"><DailyBars data={days} label="Credits used" /></Card>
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

const SHOW: [Show, string][] = [["all", "All"], ["added", "Added"], ["used", "Used"]];
async function Transactions({ user, owners, show, page, day }: { user: CurrentUser; owners: Owners | null; show: Show; page: number; day: (d: Date) => string }) {
  const admin = user.role === "admin", list = await listTransactions(user, { show, by: owners?.by ?? "", page, units: unitsFor(user.tools) });
  const names = admin ? await userNames(list.rows.flatMap((r) => [r.ownerId, r.userId])) : new Map<string, string>();
  const href = (s: Show, p = 1) => { const q = new URLSearchParams({ ...(s !== "all" && { show: s }), ...(owners?.param && { by: owners.param }), ...(p > 1 && { page: String(p) }) }).toString(); return `${CREDITS_PATH}${q && `?${q}`}#transactions`; };
  const who = (id: string | null) => (id ? <UserName id={id} name={names.get(id) ?? REMOVED_USER} /> : "-");
  return (
    <section id="transactions" className="scroll-mt-20">
      <Card title="Transaction history" padded={false}
        description={admin ? "Every credit added, used and returned" : "Credits added for the team, and those you used. Each kind of credit has its own balance, which other users' work uses too, so it can change between two lines."}
        actions={<nav aria-label="Transactions to show" className="pgx-seg">{SHOW.map(([k, label]) => <Link key={k} href={href(k)} scroll={false} aria-current={k === show ? "page" : undefined}>{label}</Link>)}</nav>}>
        <OwnerFilter owners={owners} path={CREDITS_PATH} params={{ show: show === "all" ? "" : show }} className="border-b border-line px-5 py-3" />
        {!list.total ? <EmptyState title="No transactions here yet" description={show === "all" && !owners?.by ? "Credits that are bought or added, and those that are used, show here." : "Nothing matches this choice."} /> : (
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
                    {admin && <><Td className="whitespace-nowrap">{who(r.ownerId)}</Td><Td className="whitespace-nowrap">{r.kind === "auto" ? "Automatic" : who(r.userId)}</Td></>}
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
        <h2 className="break-words text-base font-semibold text-slate-900">{missing ? `"${name}" needs ${countOf(missing, "link").replace(" link", " more link")}` : `The team has enough credits for "${name}"`}</h2>
        <p className="mt-1 text-sm text-slate-600">{missing ? `It needs ${num(credits)}, and the team has ${num(balance)}. ${open ? "Your draft is saved. After you pay, you can go back and submit it." : start ? "After you pay, you can go back and start it." : ""}` : `It needs ${num(credits)}, and the team has ${num(balance)}.${open ? " You can submit it now." : start ? " You can start it now." : ""}`}</p>
      </div>
      <div className="flex flex-wrap items-start gap-2.5">
        <LinkButton href={open ? `/link-building/new?id=${id}&step=review` : `/link-building/${id}`} variant={missing ? "secondary" : "primary"}>{missing ? "Back to campaign" : open ? "Continue to submit" : start ? "Continue to start" : "View campaign"}</LinkButton>
        {missing > 0 && <BuyMissing amount={amount} price={cost ? formatMoney(cost.total, plan.currency) : ""} admin={admin} pay={pay} campaign={id} />}
      </div>
    </section>
  );
}

const Titled = ({ icon, children }: { icon: IconName; children: ReactNode }) => <span className="flex items-center gap-2"><Icon name={icon} size={16} className="text-brand-600" />{children}</span>;

/** `children`: more settings, after the automatic top-up. */
export async function CreditsView({ searchParams, children }: { searchParams: Search; children?: ReactNode }) {
  const user = await requireAnyTool(CREDIT_TOOLS), admin = user.role === "admin", units = unitsFor(user.tools), links = units.includes("link"), audits = units.includes("audit");
  const params = await searchParams, show = readShow(params.show), page = Math.max(1, Math.trunc(Number(params.page)) || 1);
  const campaign = links && isUuid(String(params.campaign ?? "")) ? String(params.campaign) : "";
  const [need, settings, balance, totals, asks, owners, waiting, map, auditLeft, card, orders] = await Promise.all([
    campaign ? campaignNeeds(user, campaign) : null,
    getSettings(), links ? creditBalance() : 0, links ? creditTotals(user) : null, listAsks(user), ownersFor(user, params.by, "all"), admin ? creditsWaiting() : 0, units.includes("grid") ? gridCredits() : null, audits ? creditBalance(undefined, "audit") : 0,
    admin ? savedCard() : null, admin ? autoOrders() : { open: null, failed: null },
  ]);
  const names = admin ? await userNames([...asks.waiting, ...asks.answered].flatMap((r) => [r.userId, r.decidedBy])) : new Map<string, string>();
  const plan = admin ? settings.linkCreditPlan : publicPlan(settings.linkCreditPlan), pay = !!settings.stripeKeyEnc, paid = typeof params.paid === "string" ? params.paid : "", timezone = settings.timezone || "UTC", low = balance < plan.auto.below;
  const day = (d: Date) => d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: timezone });
  const rates = settings.linkRates;
  return (
    <div className="space-y-6">
      <LinkCampaignRefresh />
      {paid && <PaidNotice id={paid} campaign={need?.id ?? ""} />}
      {need && <ForCampaign need={need} plan={plan} admin={admin} pay={pay} />}
      <section aria-label="Balances" className="grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
        {links && <Stat label="Link building credits" value={num(balance)} tone={low ? "bad" : "default"} sub={`${low ? "Low balance. " : ""}${waiting ? `Campaigns waiting to start need ${num(waiting)}` : "For the whole team"}`} />}
        {audits && <Stat label="Audit credits" value={num(auditLeft)} sub={plan.chargeAudits ? "1 credit = 1 Business Profile audit" : "Audits do not use credits now"} />}
        {map && <Stat label="Grid credits" value={map.left === null ? "No limit" : num(map.left)} sub={`1 credit = 1 point on a map scan${map.extra ? `. ${num(map.extra)} of them never expire` : ""}`} />}
      </section>
      {totals && <p className="text-sm text-slate-600">Link building credits added so far: <b className="font-semibold tabular-nums text-slate-900">{num(totals.added)}</b>. Used{admin ? "" : " by your campaigns"}: <b className="font-semibold tabular-nums text-slate-900">{num(totals.used)}</b>.</p>}
      {asks.waiting.length > 0 && <Requests admin={admin} waiting={asks.waiting} answered={asks.answered} names={names} day={day} />}
      <div id="get" className="!m-0 scroll-mt-20" />
      {links && (
        <Card title={<Titled icon="link">Link building credits</Titled>} actions={admin && <ChangeCredits unit="link" balance={balance} />}
          description={`One link uses ${num(rates.citation.credits)} (citation), ${num(rates.niche.credits)} (Niche Blog) or ${num(rates.city.credits)} (City Blog) credits, when an admin starts the campaign.`}>
          <GetCredits unit="link" plan={plan} admin={admin} pay={pay} campaign={need?.id ?? ""} />
        </Card>
      )}
      {audits && (
        <Card title={<Titled icon="audit">Audit credits</Titled>} actions={admin && <ChangeCredits unit="audit" balance={auditLeft} />}
          description={plan.chargeAudits ? "One audit credit runs one Business Profile audit, also a deep audit or one from the audit widget." : "One audit credit is for one Business Profile audit. Audits do not use credits now."}>
          <GetCredits unit="audit" plan={plan} admin={admin} pay={pay} campaign={need?.id ?? ""} />
        </Card>
      )}
      {map && (
        <Card title={<Titled icon="grid">Grid credits</Titled>} actions={admin && <ChangeCredits unit="grid" balance={map.extra} />}
          description={map.limit ? `One grid credit is one point on a map scan. These are used after the ${num(map.limit)} of each month, and never expire.` : "One grid credit is one point on a map scan. Scans have no monthly limit now, so none are needed."}>
          <GetCredits unit="grid" plan={plan} admin={admin} pay={pay} campaign={need?.id ?? ""} />
        </Card>
      )}
      {admin && <>
        <CollapsibleCard title="Packs and prices" description={pay ? "What can be bought on this page, and for how much." : "What users can pick on this page. Prices are only shown until Stripe is connected."}>
          <ActionForm action={saveOffer}>
            <div className="divide-y divide-line">
              {(Object.keys(UNIT) as CreditUnit[]).map((unit) => (
                <div key={unit} className="py-5 first:pt-0">
                  <h3 className="mb-4 text-sm font-semibold text-brand-700">{UNIT[unit]} credits</h3>
                  <OfferLines key={JSON.stringify(offerOf(plan, unit))} unit={unit} plan={plan} maxPacks={MAX_PACKS} maxTiers={MAX_TIERS} />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
              <Field label="Currency"><Select name="currency" defaultValue={plan.currency} className="w-28">{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
              <SubmitButton>Save</SubmitButton>
            </div>
          </ActionForm>
        </CollapsibleCard>
        <PaymentMethod card={card} pay={pay} charging={plan.auto.on && plan.auto.charge} />
        <AutoTopUpCard plan={plan} balance={balance} card={card} pay={pay} orders={orders} />
      </>}
      {children}
      {!asks.waiting.length && <Requests admin={admin} waiting={[]} answered={asks.answered} names={names} day={day} />}
      {links && <Use user={user} by={owners?.by ?? ""} timezone={timezone} />}
      <Transactions user={user} owners={owners} show={show} page={page} day={day} />
      <ScrollToPart />
    </div>
  );
}
