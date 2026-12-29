// The Credits page, for everyone with a tool that uses credits. Admins also see and answer everyone's, and set what a
// link costs, the monthly limit of grid credits, whether audits use credits, payments and promo codes.
import { Suspense } from "react";
import { requireAnyTool } from "@/lib/auth";
import { credits as gridCredits } from "@/lib/gmb/grid/credits";
import { KINDS, MODULES } from "@/lib/link-building/strategy-data";
import { getSettings } from "@/lib/settings";
import { CREDIT_TOOLS, MAX_PROMOS } from "@/lib/link-building/credit-plan";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import { Badge, Card, Check, Field, Input, PageHeader, PanelSkeleton, buttonClass } from "@/components/ui";
import { saveAuditUse, saveLinkCosts, savePayments, stopPayments } from "./actions";
import { CreditsView, type Search } from "./credits-view";
import { PromoForm } from "./get-credits";
import { saveGridCredits } from "../settings/actions";

export const metadata = { title: "Credits" };

const num = (n: number) => n.toLocaleString("en");

async function Costs() {
  const [{ linkRates, gridMonthlyCredits, linkCreditPlan: plan, stripeKeyEnc, stripeMode }, grid] = await Promise.all([getSettings(), gridCredits()]);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <section id="payments" className="scroll-mt-20">
          <Card title="Payments with Stripe" description="Users pay on Stripe's page. The money goes to your account."
            actions={<Badge tone={!stripeKeyEnc ? "gray" : stripeMode === "live" ? "green" : "amber"} dot>{!stripeKeyEnc ? "Off" : stripeMode === "live" ? "Live" : "Test mode"}</Badge>}>
            <ActionForm action={savePayments} resetOnSuccess className="space-y-4">
              <Field label="Stripe secret key" hint={stripeKeyEnc ? "A key is saved (encrypted). Paste a new one to replace it." : "In Stripe: Developers, API keys, Secret key. Start with the test key to try it without real money."}><Input name="stripeKey" type="password" autoComplete="off" required placeholder={stripeKeyEnc ? "••••••••  (saved)" : "sk_test_… or sk_live_…"} /></Field>
              <SubmitButton pendingText="Checking…">{stripeKeyEnc ? "Replace key" : "Connect"}</SubmitButton>
            </ActionForm>
            {stripeKeyEnc && <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4"><p className="min-w-0 flex-1 basis-52 text-sm text-slate-600">Without a key, users ask an admin for credits.</p><InlineAction action={stopPayments} label="Disconnect" confirm={{ title: "Disconnect Stripe?", message: "Users can no longer pay for credits. Payments that are open now are added once Stripe is connected again.", confirmLabel: "Disconnect", tone: "danger" }} /></div>}
          </Card>
        </section>
        <Card title="Credits for one link" description="Drafts and new campaigns use these. Started campaigns keep what they started with.">
          <ActionForm action={saveLinkCosts} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              {KINDS.map((k) => <Field key={k} label={MODULES[k].label}><Input name={k} type="number" min={0} max={10000} step={1} required defaultValue={linkRates[k].credits} /></Field>)}
            </div>
            <SubmitButton>Save</SubmitButton>
          </ActionForm>
        </Card>
      </div>
      <div className="space-y-6">
        <Card title="Promo codes" description="Percent off a purchase, or off every automatic charge. The last day is optional."><PromoForm key={JSON.stringify(plan.promos)} promos={plan.promos} most={MAX_PROMOS} /></Card>
        <Card title="Audits and credits" description="Whether running a Business Profile audit uses an audit credit.">
          <ActionForm action={saveAuditUse} className="flex items-center justify-between gap-4">
            <Check key={String(plan.chargeAudits)} name="chargeAudits" label="Every audit uses one audit credit" description="Without credits left no new audit can start, and requests from the audit widget wait for you." defaultChecked={plan.chargeAudits} />
            <SubmitButton>Save</SubmitButton>
          </ActionForm>
        </Card>
        <Card title="Monthly grid credits" description={`For map scans: 1 credit is 1 point for 1 keyword. ${num(grid.used)} used this month${grid.left === null ? "" : `, ${num(grid.left)} left`}.`}>
          <ActionForm action={saveGridCredits} className="space-y-4">
            <Field label="Limit for the whole team each month (0 = no limit)"><Input name="gridMonthlyCredits" type="number" min={0} max={1000000} step={1} required defaultValue={gridMonthlyCredits} /></Field>
            <SubmitButton>Save</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}

async function Body({ searchParams }: { searchParams: Search }) {
  const user = await requireAnyTool(CREDIT_TOOLS);
  return <CreditsView searchParams={searchParams}>{user.role === "admin" && <Costs />}</CreditsView>;
}

export default function CreditsPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <PageHeader title="Credits" description="The credits of your team: what is left, what was used, and how to get more."
        actions={<a href="#get" className={buttonClass("primary")}><Icon name="plus" size={16} />Buy credits</a>} />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
