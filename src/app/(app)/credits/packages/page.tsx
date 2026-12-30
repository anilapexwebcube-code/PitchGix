// The monthly packages a team can have, and changing the one it has.
import { Suspense } from "react";
import { requireAnyTool } from "@/lib/auth";
import { LinkError, accountOf, active, getAccount, type Account } from "@/lib/link-building/credit-accounts";
import { CREDIT_TOOLS, countOf, holdPackage, type CreditPlan, type Package } from "@/lib/link-building/credit-plan";
import { moveTo, priceToRaise } from "@/lib/link-building/credit-orders";
import { mayPay } from "@/lib/link-building/credits";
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
  const x = await accountOf(user.id).then(getAccount).catch((e) => { if (e instanceof LinkError) return null; throw e; });
  if (!x) return <Card padded={false}><EmptyState title="You are not in a team yet" description="Packages belong to teams. Ask an admin to add you to one." /></Card>;
  if (!plan.packages.length) return <Card padded={false}><EmptyState title="No packages are offered" description="You can still buy single credits on the Credits page." action={<LinkButton href="/credits#get">Buy credits</LinkButton>} /></Card>;
  const facts: [string, string][] = [
    ["How it works", "The credits of a package are there at once, and again each month. They are used first. What is left at the end of the month does not move to the next one."],
    ["Bought credits stay", "Credits you buy on the Credits page never expire, with or without a package."],
    ["Changing it", "A bigger package starts at once, and you pay the difference. A smaller one starts at the next payment."],
    ["Cancelling", `You keep the package until the end of what is paid. After that${plan.freeGrid ? ` your team gets ${countOf(plan.freeGrid, "grid")} a month for free` : " no monthly credits are given"}.`],
  ];
  return (
    <div className="space-y-6">
      {typeof paid === "string" && <PaidNotice id={paid} campaign="" />}
      <Packages key={x.package?.id} list={plan.packages.map((p) => choice(x, plan, p))} currency={plan.currency} yearly={active(x) && !!x.package?.yearly} may={mayPay(user, x)} admin={user.role === "admin"} pay={!!stripeKeyEnc} />
      <Card title="Good to know"><dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">{facts.map(([k, v]) => <div key={k}><dt className="text-sm font-semibold text-slate-900">{k}</dt><dd className="mt-1 text-sm text-slate-600">{v}</dd></div>)}</dl></Card>
    </div>
  );
}

export default function PackagesPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title="Packages" back={{ href: "/credits", label: "Credits" }} description="Link building, audit and grid credits every month for one price, for your whole team." />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
