// For admins: the credits of every team, and what is sold: packages, packs, prices, promo codes, what things cost, and payments.
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAnyTool } from "@/lib/auth";
import { env } from "@/lib/env";
import { HOUSE } from "@/lib/link-building/credit-accounts";
import { CREDIT_TOOLS, CURRENCIES, MAX_PACKAGES, MAX_PACKS, MAX_PROMOS, MAX_TIERS, UNIT_KEYS, offerOf } from "@/lib/link-building/credit-plan";
import { UNIT } from "@/lib/link-building/credit-labels";
import { CREDITS_PATH, listAccounts } from "@/lib/link-building/credits";
import { KINDS, MODULES } from "@/lib/link-building/strategy-data";
import { formatMoney } from "@/lib/price";
import { getSettings } from "@/lib/settings";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Badge, Card, Check, CollapsibleCard, Field, Input, PageHeader, PanelSkeleton, Select, Table, Td, Th } from "@/components/ui";
import { saveAuditUse, saveFreeGrid, saveLinkCosts, saveOffer, savePayments, saveStripeHook, stopPayments } from "../actions";
import { OfferLines, PackageLines, PromoForm, ScrollToPart } from "../get-credits";
import { PackageBadge } from "../package-badge";
import { saveGridCredits } from "../../settings/actions";

export const metadata = { title: "Teams and prices" };
const num = (n: number) => n.toLocaleString("en");
const EVENTS = ["checkout.session.completed", "checkout.session.async_payment_succeeded", "payment_intent.succeeded", "payment_intent.payment_failed", "charge.refunded", "charge.refund.updated", "charge.dispute.created", "charge.dispute.closed"];

async function Body() {
  const user = await requireAnyTool(CREDIT_TOOLS);
  if (user.role !== "admin") redirect(CREDITS_PATH);
  const [rows, { linkRates, gridMonthlyCredits, linkCreditPlan: plan, stripeKeyEnc, stripeMode, stripeHookEnc, timezone }] = await Promise.all([listAccounts(user), getSettings()]);
  const date = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: timezone || "UTC" });
  return (
    <div className="space-y-6">
      <Card title="Teams" description="Each team uses only its own credits. Open one to add credits or give it a package." padded={false}>
        <Table>
          <thead><tr><Th>Team</Th><Th>Package</Th><Th className="text-right">Link building</Th><Th className="text-right">Audit</Th><Th className="text-right">Grid</Th><Th /></tr></thead>
          <tbody>
            {rows.map(({ account: x, name, members, left }) => (
              <tr key={x.id}>
                <Td><span className="font-medium text-slate-900">{name}</span><span className="block text-xs text-slate-500">{x.id === HOUSE ? "For admins without a team, and everything from before teams had their own credits" : `${members} ${members === 1 ? "person" : "people"}`}</span></Td>
                <Td>{x.package ? <>{x.package.name} <PackageBadge x={x} />{x.paidUntil && <span className="block text-xs text-slate-500">until {date(x.paidUntil)}</span>}</> : <span className="text-slate-500">None</span>}</Td>
                {UNIT_KEYS.map((u) => <Td key={u} className="text-right tabular-nums">{u === "grid" && x.id === HOUSE && !gridMonthlyCredits ? "No limit" : num(left[u])}</Td>)}
                <Td className="text-right"><Link href={`${CREDITS_PATH}?team=${x.id}`} aria-label={`Open ${name}`} className="font-medium text-brand-700 hover:underline">Open</Link></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <CollapsibleCard title="Monthly packages" description={`${plan.packages.length ? plan.packages.map((p) => `${p.name} ${formatMoney(p.month, plan.currency)}`).join(", ") : "None are offered"}. A change does not touch teams that already have one.`}>
        <PackageLines key={JSON.stringify(plan.packages)} packages={plan.packages} most={MAX_PACKAGES} />
      </CollapsibleCard>
      <CollapsibleCard title="Packs and prices" description={stripeKeyEnc ? "Credits that are bought once and never expire." : "What users can pick. Nothing can be paid until Stripe is connected."}>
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
            <Card title="Payments with Stripe" description="Teams pay on Stripe's page. The money goes to your account."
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
                <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4"><p className="min-w-0 flex-1 basis-52 text-sm text-slate-600">Without a key nothing can be paid: packages end when they are not renewed within a week.</p><InlineAction action={stopPayments} label="Disconnect" confirm={{ title: "Disconnect Stripe?", message: "Teams can no longer pay, and packages are not renewed. Payments that are open now are added once Stripe is connected again.", confirmLabel: "Disconnect", tone: "danger" }} /></div>
              </>}
            </Card>
          </section>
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
                <Field label="Each team without a package"><Input name="freeGrid" type="number" min={0} max={1000000} step={1} required defaultValue={plan.freeGrid} /></Field>
                <SubmitButton>Save</SubmitButton>
              </ActionForm>
              <ActionForm action={saveGridCredits} className="space-y-3">
                <Field label="Workspace (0 = no limit)"><Input name="gridMonthlyCredits" type="number" min={0} max={1000000} step={1} required defaultValue={gridMonthlyCredits} /></Field>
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
          <Card title="Promo codes" description="Percent off packs and automatic top-ups, not packages. The last day is optional."><PromoForm key={JSON.stringify(plan.promos)} promos={plan.promos} most={MAX_PROMOS} /></Card>
        </div>
      </div>
      <ScrollToPart />
    </div>
  );
}

export default function ManageCreditsPage() {
  return (
    <>
      <PageHeader title="Teams and prices" back={{ href: CREDITS_PATH, label: "Credits" }} description="The credits of every team, what they can buy, and how they pay." />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body /></Suspense>
    </>
  );
}
