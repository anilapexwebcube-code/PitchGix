import { Suspense } from "react";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { campaignTable } from "@/lib/stats";
import { Icon } from "@/components/icons";
import { LinkButton, PageHeader, PanelSkeleton, Stat, pct } from "@/components/ui";
import type { CampaignStatus } from "@/db/schema";
import { CampaignListing } from "./campaign-listing";

export const metadata = { title: "Campaigns" };

async function Body() {
  await requireTool("outreach");
  const [rows, dates, settings] = await Promise.all([
    campaignTable(),
    db.select({ id: t.campaigns.id, createdAt: t.campaigns.createdAt }).from(t.campaigns),
    getSettings(),
  ]);
  const created = new Map(dates.map((d) => [d.id, d.createdAt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: settings.timezone || "UTC" })]));
  const sum = (k: "enrolled" | "active" | "sent" | "opened" | "replied") => rows.reduce((n, r) => n + r[k], 0);
  const active = rows.filter((r) => r.status === "active").length, contacts = sum("enrolled"), done = contacts - sum("active"), sent = sum("sent"), opened = sum("opened"), replied = sum("replied");
  return (
    <>
      {rows.length > 0 && (
        <section aria-label="Statistics" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Active campaigns" value={active} sub={`of ${rows.length} in total`} ring={active / rows.length} ringColor="green" />
          <Stat label="Contacts finished" value={done.toLocaleString("en")} sub={`of ${contacts.toLocaleString("en")} contacts`} ring={contacts ? done / contacts : 0} />
          <Stat label="Emails sent" value={sent.toLocaleString("en")} sub={sent ? `${pct(opened, sent)} opened` : "None sent yet"} ring={sent ? opened / sent : 0} ringColor="violet" />
          <Stat label="Replies" value={replied.toLocaleString("en")} sub={contacts ? `${pct(replied, contacts)} of contacts` : "No contacts yet"} ring={contacts ? replied / contacts : 0} ringColor="amber" />
        </section>
      )}
      <CampaignListing campaigns={rows.map((r) => ({
        id: r.id, name: r.name, status: r.status as CampaignStatus, total: r.enrolled, done: r.enrolled - r.active, sent: r.sent, opened: r.opened, replied: r.replied, date: created.get(r.id) ?? "",
      }))} />
    </>
  );
}

export default function CampaignsPage() {
  return (
    <>
      <PageHeader title="Campaign Management" description="Create, track and manage your outreach campaigns in one place."
        actions={<LinkButton href="/campaigns/new"><Icon name="plus" size={16} />Create New Campaign</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body /></Suspense>
    </>
  );
}
