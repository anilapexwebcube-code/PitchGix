// The statistics and the listing of the Link Building campaigns: a user's own, or everyone's for an admin.
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireTool, type CurrentUser } from "@/lib/auth";
import { listRequests } from "@/lib/link-building/requests";
import { STATUSES, campaignCode, launched, requestOpen } from "@/lib/link-building/status";
import { getTerms, listCampaigns, type CampaignListItem } from "@/lib/link-building/store";
import { ownersFor } from "@/lib/owners";
import { getSettings } from "@/lib/settings";
import { readSort, sortParams, sortRows } from "@/lib/sort";
import { Stat, pct } from "@/components/ui";
import { OwnerFilter } from "@/components/owner";
import { CampaignListing } from "./campaign-listing";
import { LinkCampaignRefresh } from "./link-campaign-refresh";
import { MyRequests } from "./requests";
import { AllCampaigns } from "./all/all-campaigns";

const ALL = "/link-building/all";
/** Users work on their own campaigns; admins manage everyone's campaigns. */
export const dashboardOf = (user: Pick<CurrentUser, "role">) => (user.role === "admin" ? ALL : "/link-building");

async function load(user: CurrentUser) {
  const [rows, settings, { balance }] = await Promise.all([listCampaigns(user), getSettings(), getTerms(user.id)]);
  const day = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: settings.timezone || "UTC" });
  return { rows, day, balance };
}

function Statistics({ rows, balance }: { rows: CampaignListItem[]; balance: number }) {
  if (!rows.length) return null;
  const started = rows.filter((r) => launched(r.status)), sum = (k: "links" | "posted") => started.reduce((n, r) => n + r[k], 0);
  const waiting = rows.filter((r) => r.status === "submitted" || r.status === "review").length;
  const active = rows.filter((r) => r.status === "active"), planned = sum("links"), posted = sum("posted");
  const late = active.reduce((n, r) => n + r.overdue, 0), open = active.reduce((n, r) => n + r.links - r.posted, 0);
  return (
    <section aria-label="Statistics" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Active campaigns" value={active.length} sub={waiting ? `${waiting} waiting for approval` : `of ${rows.length} in total`} ring={active.length / rows.length} ringColor="green" />
      <Stat label="Links posted" value={posted.toLocaleString("en")} sub={planned ? `${pct(posted, planned)} of ${planned.toLocaleString("en")} planned` : "None planned yet"} ring={planned ? posted / planned : 0} />
      <Stat label="Links late" value={late.toLocaleString("en")} sub={`of ${open.toLocaleString("en")} still to post`} ring={open ? late / open : 0} ringColor="amber" />
      <Stat label="Credits left" value={balance.toLocaleString("en")} sub={<Link href="/credits" className="font-medium text-brand-700 hover:underline">Open Credits</Link>} />
    </section>
  );
}

/** The User Dashboard. */
export async function LinkDashboard() {
  const user = await requireTool("link_building");
  if (user.role === "admin") redirect(ALL);
  const [{ rows, day, balance }, requests] = await Promise.all([load(user), listRequests(user, 200)]);
  return (
    <>
      <LinkCampaignRefresh />
      <Statistics rows={rows} balance={balance} />
      <CampaignListing campaigns={rows.map((r) => ({
        id: r.id, name: r.name, status: r.status, credits: r.credits, total: r.links, done: r.posted, date: day(r.createdAt),
        figures: [r.posted.toLocaleString("en"), (r.status === "active" ? r.overdue : 0).toLocaleString("en"), r.credits.toLocaleString("en")],
        requests: requests.filter((x) => x.campaign?.id === r.id && requestOpen(x.kind, x.status)).map((x) => ({ id: x.id, kind: x.kind, status: x.status })),
      }))} />
      <MyRequests requests={requests.map((r) => ({
        id: r.id, kind: r.kind, status: r.status, message: r.message, reply: r.reply, asked: day(r.createdAt), answered: r.decidedAt && day(r.decidedAt), code: campaignCode(r.number), name: r.name, campaignId: r.campaign?.id ?? null,
      }))} />
    </>
  );
}

const SORT = {
  id: (r: CampaignListItem) => r.number, user: (r: CampaignListItem) => r.creator?.name, business: (r: CampaignListItem) => r.businessName, links: (r: CampaignListItem) => r.links,
  duration: (r: CampaignListItem) => r.durationMonths, status: (r: CampaignListItem) => STATUSES.indexOf(r.status), submitted: (r: CampaignListItem) => r.submittedAt,
};
/** The Admin Dashboard. Anyone else is sent to their own campaigns. */
export async function AdminDashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireTool("link_building");
  if (user.role !== "admin") redirect("/link-building");
  const [{ rows: all, day, balance }, params] = await Promise.all([load(user), searchParams]);
  // admins approve and run every user's campaigns, so this page starts with all of them
  const owners = await ownersFor(user, params.by, "all"), rows = owners?.by ? all.filter((r) => r.creator?.id === owners.by) : all;
  const sort = readSort(ALL, params, Object.keys(SORT), "submitted");
  return (
    <>
      <LinkCampaignRefresh />
      <Statistics rows={rows} balance={balance} />
      <OwnerFilter owners={owners} path={ALL} params={sortParams(sort)} className="mb-4" />
      <AllCampaigns sort={sort} campaigns={sortRows(rows, SORT[sort.key as keyof typeof SORT], sort.dir).map((r) => ({
        id: r.id, code: campaignCode(r.number), name: r.name, business: r.businessName, status: r.status, links: r.links, left: r.links - r.posted, late: r.status === "active" ? r.overdue : 0, credits: r.credits, months: r.durationMonths,
        submitted: r.submittedAt && day(r.submittedAt), creator: r.creator ?? null, team: r.team ?? null, website: r.website, contact: r.contact, owner: r.creator?.name ?? null,
      }))} />
    </>
  );
}
