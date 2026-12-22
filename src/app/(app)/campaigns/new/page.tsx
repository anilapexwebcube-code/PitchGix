import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireTool } from "@/lib/auth";
import { launched } from "@/lib/link-building/status";
import { getCampaign, getTerms, termsOf } from "@/lib/link-building/store";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { dashboardOf } from "../link-dashboard";
import { CampaignWizard } from "./wizard";

export const metadata = { title: "Create new campaign" };

type SP = Promise<{ id?: string | string[] }>;

/** ?id= opens a saved campaign to edit. */
async function Body({ searchParams }: { searchParams: SP }) {
  const user = await requireTool("outreach"), { id } = await searchParams, admin = user.role === "admin", home = dashboardOf(user);
  if (!id && admin) redirect(home); // admins manage campaigns but do not create them
  if (!id) return <CampaignWizard key="new" opened={null} terms={await getTerms()} admin={admin} home={home} />;
  const [c, now] = await Promise.all([z.uuid().safeParse(id).success ? getCampaign(user, String(id)) : null, getTerms()]);
  if (!c) notFound();
  const { revision, status, rejectReason, business, strategy, media } = c;
  return <CampaignWizard key={c.id} opened={{ id: c.id, revision, status, rejectReason, paid: launched(status) ? c.credits : 0, business, strategy, media }} terms={await termsOf(c, now)} admin={admin} home={home} owner={c.creator === undefined || c.creator?.id === user.id ? null : c.creator?.name ?? "a removed user"} />;
}

async function Title({ searchParams }: { searchParams: SP }) {
  return (await searchParams).id ? "Edit Campaign" : "Create New Campaign";
}

export default function NewCampaignPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title={<Suspense fallback="Create New Campaign"><Title searchParams={searchParams} /></Suspense>} back={{ href: "/campaigns", label: "Campaigns" }} description="Set up the business, plan the campaign, then review it and submit it for approval." />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
