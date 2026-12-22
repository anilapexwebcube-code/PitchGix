// The statistics and the listing of the Link Building campaigns.
import { requireTool } from "@/lib/auth";
import { creditBalance, listCampaigns } from "@/lib/link-building/store";
import { getSettings } from "@/lib/settings";
import { Stat, pct } from "@/components/ui";
import { CampaignListing } from "./campaign-listing";

export async function LinkDashboard() {
  const user = await requireTool("outreach");
  const [rows, settings, balance] = await Promise.all([listCampaigns(user), getSettings(), creditBalance()]);
  const day = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: settings.timezone || "UTC" });
  const launched = rows.filter((r) => r.status !== "draft"), sum = (k: "links" | "posted") => launched.reduce((n, r) => n + r[k], 0);
  const active = rows.filter((r) => r.status === "active"), planned = sum("links"), posted = sum("posted");
  const late = active.reduce((n, r) => n + r.overdue, 0), waiting = active.reduce((n, r) => n + r.links - r.posted, 0);
  return (
    <>
      {rows.length > 0 && (
        <section aria-label="Statistics" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Active campaigns" value={active.length} sub={`of ${rows.length} in total`} ring={active.length / rows.length} ringColor="green" />
          <Stat label="Links posted" value={posted.toLocaleString("en")} sub={planned ? `${pct(posted, planned)} of ${planned.toLocaleString("en")} planned` : "None planned yet"} ring={planned ? posted / planned : 0} />
          <Stat label="Links late" value={late.toLocaleString("en")} sub={`of ${waiting.toLocaleString("en")} still to post`} ring={waiting ? late / waiting : 0} ringColor="amber" />
          <Stat label="Credits left" value={balance.toLocaleString("en")} sub="For the whole team" />
        </section>
      )}
      <CampaignListing campaigns={rows.map((r) => ({
        id: r.id, name: r.name, status: r.status, total: r.links, done: r.posted, date: day(r.createdAt),
        figures: [r.posted.toLocaleString("en"), (r.status === "active" ? r.overdue : 0).toLocaleString("en"), r.credits.toLocaleString("en")],
      }))} />
    </>
  );
}
