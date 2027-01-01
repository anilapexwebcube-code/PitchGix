// The monthly packages a user can have, and changing the one they have.
import { Suspense } from "react";
import { requireAnyTool } from "@/lib/auth";
import { accountOf, active, getAccount, type Account } from "@/lib/link-building/credit-accounts";
import { CREDIT_TOOLS, UNIT_KEYS, countOf, hasPrices, holdPackage, type CreditPlan, type Package } from "@/lib/link-building/credit-plan";
import { moveTo, priceToRaise } from "@/lib/link-building/credit-orders";
import { getSettings } from "@/lib/settings";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton } from "@/components/ui";
import { Packages, PaidNotice, type Choice } from "../get-credits";

export const metadata = { title: "Packages" };
type SP = Promise<Record<string, string | string[] | undefined>>;

function choice(x: Account, plan: CreditPlan, p: Package): Choice {
  const of = (yearly: boolean) => {
    const price = yearly ? p.year : p.month;
    if (!price) return null;
    const held = holdPackage(plan, p.id, yearly), move = moveTo(x, held);
    return { price, move, now: move === "raise" ? priceToRaise(x, held) : price };
  };
  return { ...p, month: of(false), year: of(true) };
}

async function Body({ searchParams }: { searchParams: SP }) {
  const user = await requireAnyTool(CREDIT_TOOLS), { paid } = await searchParams, { linkCreditPlan: plan, stripeKeyEnc } = await getSettings();
  const x = await getAccount(await accountOf(user.id));
  if (!plan.packages.length) {
    const admin = user.role === "admin", buys = !!stripeKeyEnc && UNIT_KEYS.some((u) => hasPrices(plan, u));
    return (
      <Card padded={false}>
        <EmptyState title="No packages are offered yet" description={admin ? "Name them, set their prices and pick the credits they give." : `You can still ${buys ? "buy single credits" : "ask an admin for credits"} on the Credits page.`}
          action={admin ? <LinkButton href="/credits/manage#packages">Set up packages</LinkButton> : <LinkButton href="/credits#get">{buys ? "Buy credits" : "Ask for credits"}</LinkButton>} />
      </Card>
    );
  }
  const facts: [string, string][] = [
    ["How it works", "The credits of a package are there at once, and again each month. They are used first. What is left at the end of the month does not move to the next one."],
    ["Bought credits stay", "Credits you buy on the Credits page never expire, with or without a package."],
    ["Changing it", "A bigger package starts at once, and you pay the full difference for the current month. A smaller one starts at the next payment."],
    ["Cancelling", `You keep the package until the end of what is paid. After that${plan.freeGrid ? ` you get ${countOf(plan.freeGrid, "grid")} a month for free` : " no monthly credits are given"}.`],
  ];
  return (
    <div className="space-y-6">
      {typeof paid === "string" && <PaidNotice id={paid} campaign="" />}
      <Packages key={x.package?.id} list={plan.packages.map((p) => choice(x, plan, p))} currency={plan.currency} yearly={active(x) && !!x.package?.yearly} admin={user.role === "admin"} pay={!!stripeKeyEnc} />
      <Card title="Good to know" actions={<LinkButton href="/pricing" variant="secondary" size="sm">Compare everything on the Pricing page</LinkButton>}><dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">{facts.map(([k, v]) => <div key={k}><dt className="text-sm font-semibold text-slate-900">{k}</dt><dd className="mt-1 text-sm text-slate-600">{v}</dd></div>)}</dl></Card>
    </div>
  );
}

export default function PackagesPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Packages" back={{ href: "/credits", label: "Credits" }} description="Link building, audit and grid credits every month for one price. A package is yours alone." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
