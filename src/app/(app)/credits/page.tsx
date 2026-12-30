// The Credits page of a team, for everyone with a tool that uses credits. Prices, packages and payments are on /credits/manage (admins).
import { Suspense } from "react";
import { requireAnyTool } from "@/lib/auth";
import { CREDIT_TOOLS } from "@/lib/link-building/credit-plan";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, PanelSkeleton, buttonClass } from "@/components/ui";
import { CreditsView, type Search } from "./credits-view";

export const metadata = { title: "Credits" };

async function Manage() {
  return (await requireAnyTool(CREDIT_TOOLS)).role === "admin" && <LinkButton href="/credits/manage" variant="secondary"><Icon name="settings" size={16} />Teams and prices</LinkButton>;
}

export default function CreditsPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <PageHeader title="Credits" description="The credits of your team: what is left, what was used, and how to get more."
        actions={<><Suspense fallback={null}><Manage /></Suspense><a href="#get" className={buttonClass("primary")}><Icon name="plus" size={16} />Buy credits</a></>} />
      <Suspense fallback={<PanelSkeleton rows={10} />}><CreditsView searchParams={searchParams} /></Suspense>
    </>
  );
}
