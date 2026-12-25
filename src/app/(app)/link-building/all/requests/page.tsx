import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireTool } from "@/lib/auth";
import { listRequests } from "@/lib/link-building/requests";
import { campaignCode } from "@/lib/link-building/status";
import { getSettings } from "@/lib/settings";
import { PageHeader, PanelSkeleton } from "@/components/ui";
import { LinkCampaignRefresh } from "../../link-campaign-refresh";
import { AdminTabs } from "../tabs";
import { RequestList } from "./request-list";

export const metadata = { title: "Link campaign requests" };
const MOST = 500;

async function Body() {
  const user = await requireTool("link_building");
  if (user.role !== "admin") redirect("/link-building");
  const [rows, settings] = await Promise.all([listRequests(user, MOST), getSettings()]);
  const time = (d: Date) => d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: settings.timezone || "UTC" });
  return (
    <>
      <LinkCampaignRefresh />
      <RequestList requests={rows.map((r) => ({
        id: r.id, kind: r.kind, status: r.status, message: r.message, reply: r.reply, code: campaignCode(r.number), name: r.name, campaignId: r.campaign?.id ?? null, campaign: r.campaign,
        asked: time(r.createdAt), answered: r.decidedAt && time(r.decidedAt), completed: r.completedAt && time(r.completedAt), by: r.by ?? null, decidedBy: r.decidedBy ?? null,
      }))} />
      {rows.length === MOST && <p className="mt-3 text-xs text-slate-600">Open requests and the newest answered ones are shown, {MOST} in all.</p>}
    </>
  );
}

export default function RequestsPage() {
  return (
    <>
      <PageHeader title="Link campaigns" description="What users ask for once a campaign is submitted: to improve it, or to delete it." />
      <AdminTabs on="/link-building/all/requests" />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>
    </>
  );
}
