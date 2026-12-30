// For admins: the credits of every user, and what is sold: packages, packs, prices, promo codes, what things cost, and payments.
import { Suspense } from "react";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAnyTool } from "@/lib/auth";
import { env } from "@/lib/env";
import { CREDIT_TOOLS, CURRENCIES, MAX_PACKAGES, MAX_PACKS, MAX_PROMOS, MAX_TIERS, UNIT_KEYS, hasPrices, offerOf } from "@/lib/link-building/credit-plan";
import { UNIT } from "@/lib/link-building/credit-labels";
import { CREDITS_PATH, PER_PAGE, listAccounts } from "@/lib/link-building/credits";
import { KINDS, MODULES } from "@/lib/link-building/strategy-data";
import { formatMoney } from "@/lib/price";
import { whoBought } from "@/lib/purchases/list";
import { getSettings } from "@/lib/settings";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { readQ } from "@/components/list-bar";
import { PageLinks } from "@/components/page-links";
import { Badge, Card, Check, CollapsibleCard, Field, Input, PageHeader, PanelSkeleton, Select, Table, Td, Th, buttonClass } from "@/components/ui";
import { saveAuditUse, saveFreeGrid, saveLinkCosts, saveOffer, savePayments, saveStripeHook, stopPayments } from "../actions";
import { OfferLines, PackageLines, PromoForm, ScrollToPart } from "../get-credits";
import { PackageBadge } from "../package-badge";
import { saveGridCredits } from "../../settings/actions";

export const metadata = { title: "Users and prices" };
const PATH = `${CREDITS_PATH}/manage`;
type Search = Promise<Record<string, string | string[] | undefined>>;
const num = (n: number) => n.toLocaleString("en");
const EVENTS = ["checkout.session.completed", "checkout.session.async_payment_succeeded", "payment_intent.succeeded", "payment_intent.payment_failed", "charge.refunded", "charge.refund.updated", "charge.dispute.created", "charge.dispute.closed"];

async function Body({ searchParams }: { searchParams: Search }) {
  const user = await requireAnyTool(CREDIT_TOOLS);
  if (user.role !== "admin") redirect(CREDITS_PATH);
  const sp = await searchParams, q = readQ(sp.q), page = Math.min(100_000, Math.max(1, Math.trunc(Number(sp.page)) || 1));
  const [{ rows, shown, total }, { linkRates, gridMonthlyCredits, linkCreditPlan: plan, stripeKeyEnc, stripeMode, stripeHookEnc, timezone }] = await Promise.all([listAccounts(user, { q, page }), getSettings()]);
  const buyers = await whoBought(user, rows.flatMap((x) => (x.user ? [x.user.id] : [])));
  const date = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: timezone || "UTC" });
  const href = (p: number) => `${PATH}?${new URLSearchParams({ ...(q && { q }), ...(p > 1 && { page: String(p) }) })}`;
  return (
    <div className="space-y-6">
      <Card title="Users" description="Each user has only their own credits, whatever team they are in. Open one to add credits or give a package." padded={false}>
        <Form action={PATH} role="search" className="flex flex-wrap items-center gap-2 px-5 py-4">
          <Input name="q" type="search" key={q} defaultValue={q} maxLength={100} placeholder="Name or email…" aria-label="Search users" className="w-64 min-w-0 flex-1 sm:flex-none" />
          <button className={buttonClass("secondary")}>Search</button>
          {q && <Link href={PATH} className="text-sm font-medium text-brand-700 hover:underline">Clear</Link>}
          {q && !shown && <span className="text-sm text-slate-600">No user matches.</span>}
        </Form>
        <Table>
          <thead><tr><Th>User</Th><Th>Package</Th><Th className="text-right">Link building</Th><Th className="text-right">Audit</Th><Th className="text-right">Grid</Th><Th /></tr></thead>
          <tbody>
            {rows.map(({ account: x, user: u, left }) => (
              <tr key={x.id}>
                <Td><span className="font-medium text-slate-900">{u?.name ?? "Workspace"}</span>{u && !u.active && <> <Badge tone="gray">Disabled</Badge></>}<span className="block text-xs text-slate-500">{u ? `${u.email} · ${u.role === "admin" ? "Admin" : u.team ?? "No team"}` : "For the work of removed users"}</span></Td>
                <Td>{x.package ? <>{x.package.name} <PackageBadge x={x} />{x.paidUntil && <span className="block text-xs text-slate-500">until {date(x.paidUntil)}</span>}</> : <span className="text-slate-500">None</span>}</Td>
                {UNIT_KEYS.map((unit) => <Td key={unit} className="text-right tabular-nums">{unit === "grid" && !gridMonthlyCredits && (!u || u.role === "admin") ? "No limit" : num(left[unit])}</Td>)}
                <Td className="space-x-4 whitespace-nowrap text-right">{u && buyers.has(u.id) && <Link href={`/activity?buyer=${u.id}`} aria-label={`Purchases of ${u.name}`} className="font-medium text-brand-700 hover:underline">Purchases</Link>}<Link href={`${CREDITS_PATH}?account=${x.id}`} aria-label={`Open the credits of ${u?.name ?? "the workspace"}`} className="font-medium text-brand-700 hover:underline">Open</Link></Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <PageLinks page={page} per={PER_PAGE} n={total} shown={shown} href={href} />
      </Card>

      <CollapsibleCard id="packages" defaultOpen={!plan.packages.length} title="Monthly packages" description={plan.packages.length ? `${plan.packages.map((p) => `${p.name} ${formatMoney(p.month, plan.currency)}`).join(", ")}. A change does not touch users who already have one.` : `None are offered yet. Their prices are in ${plan.currency}, the currency picked under Packs and prices.`}>
        <PackageLines key={JSON.stringify(plan.packages)} packages={plan.packages} most={MAX_PACKAGES} />
      </CollapsibleCard>
      <CollapsibleCard id="prices" defaultOpen={!UNIT_KEYS.some((u) => hasPrices(plan, u))} title="Packs and prices" description={stripeKeyEnc ? "Credits that are bought once and never expire." : "What users can pick. Nothing can be paid until Stripe is connected."}>
        <ActionForm action={saveOffer}>
          <div className="divide-y divide-line">
            {UNIT_KEYS.map((unit) => (
              <div key={unit} className="py-5 first:pt-0">
                <h3 className="mb-4 text-sm font-semibold text-brand-700">{UNIT[unit]} credits</h3>
                <OfferLines key={JSON.stringify(offerOf(plan, unit))} unit={unit} plan={plan} maxPacks={MAX_PACKS} maxTiers={MAX_TIERS} />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
            <Field label="Currency, also of the packages"><Select name="currency" defaultValue={plan.currency} className="w-28">{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
            <SubmitButton>Save</SubmitButton>
          </div>
        </ActionForm>
      </CollapsibleCard>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section id="payments" className="scroll-mt-20">
            <Card title="Payments with Stripe" description="Users pay on Stripe's page. The money goes to your account."
              actions={<Badge tone={!stripeKeyEnc ? "gray" : stripeMode === "live" ? "green" : "amber"} dot>{!stripeKeyEnc ? "Off" : stripeMode === "live" ? "Live" : "Test mode"}</Badge>}>
              <ActionForm action={savePayments} resetOnSuccess className="space-y-4">
                <Field label="Stripe secret key" hint={stripeKeyEnc ? "A key is saved (encrypted). Paste a new one to replace it." : "In Stripe: Developers, API keys, Secret key. Start with the test key to try it without real money."}><Input name="stripeKey" type="password" autoComplete="off" required placeholder={stripeKeyEnc ? "••••••••  (saved)" : "sk_test_… or sk_live_…"} /></Field>
                <SubmitButton pendingText="Checking…">{stripeKeyEnc ? "Replace key" : "Connect"}</SubmitButton>
              </ActionForm>
              {stripeKeyEnc && <>
                <ActionForm action={saveStripeHook} className="mt-5 space-y-4 border-t border-line pt-5">
                  <div className="space-y-2 text-sm text-slate-600">
                    <p><b className="font-semibold text-slate-900">Refunds and disputes {stripeHookEnc ? "are reported" : "are not reported yet"}.</b> With this, credits are taken back when a payment is. In Stripe: Developers, Webhooks, add this address with these events, then paste its signing secret.</p>
                    <p className="break-all rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-xs text-slate-900">{env.appUrl.replace(/\/$/, "")}/api/stripe/hook</p>
                    <p className="break-words font-mono text-xs">{EVENTS.join(", ")}</p>
                  </div>
                  <Field label="Signing secret" hint={stripeHookEnc ? "One is saved (encrypted). Save an empty field to switch it off." : undefined}><Input name="stripeHook" type="password" autoComplete="off" placeholder={stripeHookEnc ? "••••••••  (saved)" : "whsec_…"} /></Field>
                  <SubmitButton variant="secondary">Save secret</SubmitButton>
                </ActionForm>
                <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4"><p className="min-w-0 flex-1 basis-52 text-sm text-slate-600">Without a key nothing can be paid: packages end when they are not renewed within a week.</p><InlineAction action={stopPayments} label="Disconnect" confirm={{ title: "Disconnect Stripe?", message: "Users can no longer pay, and packages are not renewed. Payments that are open now are added once Stripe is connected again.", confirmLabel: "Disconnect", tone: "danger" }} /></div>
              </>}
            </Card>
          </section>
          <Card title="Promo codes" description="Percent off packs and automatic top-ups, not packages. The last day is optional."><PromoForm key={JSON.stringify(plan.promos)} promos={plan.promos} most={MAX_PROMOS} /></Card>
        </div>
        <div className="space-y-6">
          <Card title="Credits for one published link" description="Campaigns that have not started use these. Started campaigns keep what they started with.">
            <ActionForm action={saveLinkCosts} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                {KINDS.map((k) => <Field key={k} label={MODULES[k].label}><Input name={k} type="number" min={0} max={10000} step={1} required defaultValue={linkRates[k].credits} /></Field>)}
              </div>
              <SubmitButton>Save</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="Free grid credits each month" description="For map scans: 1 credit is 1 point for 1 keyword. What is left does not move to the next month.">
            <div className="grid gap-5 sm:grid-cols-2">
              <ActionForm action={saveFreeGrid} className="space-y-3">
                <Field label="Each user without a package"><Input name="freeGrid" type="number" min={0} max={1000000} step={1} required defaultValue={plan.freeGrid} /></Field>
                <SubmitButton>Save</SubmitButton>
              </ActionForm>
              <ActionForm action={saveGridCredits} className="space-y-3">
                <Field label="Each admin (0 = no limit)"><Input name="gridMonthlyCredits" type="number" min={0} max={1000000} step={1} required defaultValue={gridMonthlyCredits} /></Field>
                <SubmitButton>Save</SubmitButton>
              </ActionForm>
            </div>
          </Card>
          <Card title="Audits and credits" description="The free report of the audit widget never uses one.">
            <ActionForm action={saveAuditUse} className="flex items-center justify-between gap-4">
              <Check key={String(plan.chargeAudits)} name="chargeAudits" label="Every audit uses one audit credit" description="Without credits left no new audit can start." defaultChecked={plan.chargeAudits} />
              <SubmitButton>Save</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      </div>
      <ScrollToPart />
    </div>
  );
}

export default function ManageCreditsPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <PageHeader title="Users and prices" back={{ href: CREDITS_PATH, label: "Credits" }} description="The credits of every user, what they can buy, and how they pay." />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
