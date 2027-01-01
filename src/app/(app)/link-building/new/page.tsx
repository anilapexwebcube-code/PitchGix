import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireTool } from "@/lib/auth";

import { getCampaign, getTerms, termsOf } from "@/lib/link-building/store";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { dashboardOf } from "../link-dashboard";
import { CampaignWizard } from "./wizard";

export const metadata = { title: "New link campaign" };

type SP = Promise<{ id?: string | string[]; step?: string | string[] }>;

/** ?id= opens a saved campaign to edit, and &step=review its last step. */
async function Body({ searchParams }: { searchParams: SP }) {
  const user = await requireTool("link_building"), { id, step } = await searchParams, atReview = step === "review", admin = user.role === "admin", home = dashboardOf(user);
  if (!id) return <CampaignWizard key="new" opened={null} terms={await getTerms(user.id)} admin={admin} home={home} />;
  const c = z.uuid().safeParse(id).success ? await getCampaign(user, String(id)) : null;
  if (!c) notFound();
  const now = await getTerms(c.ownerId), { revision, status, rejectReason, improving, business, strategy, media } = c;
  return <CampaignWizard key={`${c.id}${atReview ? "-review" : ""}`} review={atReview} opened={{ id: c.id, revision, status, rejectReason, improving, paid: c.used, business, strategy, media }} terms={await termsOf(c, now)} admin={admin} home={home} owner={c.creator === undefined || c.creator?.id === user.id ? null : c.creator?.name ?? "a removed user"} />;
}

async function Title({ searchParams }: { searchParams: SP }) {
  return (await searchParams).id ? "Edit link campaign" : "New link campaign";
}

export default function NewCampaignPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <PageHeader title={<Suspense fallback="New link campaign"><Title searchParams={searchParams} /></Suspense>} back={{ href: "/link-building", label: "Link campaigns" }} description="Set up the business, plan the campaign, then review it and submit it for approval." />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
