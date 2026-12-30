// The Credits page, for everyone with a tool that uses credits: each user sees their own. Prices, packages and payments are on /credits/manage (admins).
import { Suspense } from "react";
import { requireAnyTool } from "@/lib/auth";
import { CREDIT_TOOLS, getWord, hasPrices, unitsFor } from "@/lib/link-building/credit-plan";
import { getSettings } from "@/lib/settings";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, PanelSkeleton, buttonClass } from "@/components/ui";
import { CreditsView, type Search } from "./credits-view";

export const metadata = { title: "Credits" };

async function Actions({ searchParams }: { searchParams: Search }) {
  const user = await requireAnyTool(CREDIT_TOOLS), admin = user.role === "admin", units = unitsFor(user.tools), { account } = await searchParams, { stripeKeyEnc, linkCreditPlan: plan } = await getSettings();
  return (
    <>
      {admin && <LinkButton href="/credits/manage" variant="secondary"><Icon name="settings" size={16} />Users and prices</LinkButton>}
      {/* an admin buys nothing on the page of another user, or while nothing has a price */}
      {!(admin && (account || !units.some((u) => hasPrices(plan, u)))) && <a href="#get" className={buttonClass("primary")}><Icon name="plus" size={16} />{getWord(plan, units, !!stripeKeyEnc, admin)}</a>}
    </>
  );
}

export default function CreditsPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <PageHeader title="Credits" description="What is left, what was used, and how to get more."
        actions={<Suspense fallback={null}><Actions searchParams={searchParams} /></Suspense>} />
      <Suspense fallback={<PanelSkeleton rows={10} />}><CreditsView searchParams={searchParams} /></Suspense>
    </>
  );
}
