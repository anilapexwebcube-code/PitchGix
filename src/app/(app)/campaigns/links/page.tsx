import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { campaignChoices, listLinks, readFilters } from "@/lib/link-building/links";
import { today } from "@/lib/link-building/store";
import { getSettings } from "@/lib/settings";
import { PageHeader, PanelSkeleton, Stat, pct } from "@/components/ui";
import { MyLinks } from "./my-links";
import { LinkTabs } from "./tabs";

export const metadata = { title: "My Links" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function Body({ searchParams }: Props) {
  const user = await requireTool("outreach");
  const filters = readFilters(await searchParams);
  const [list, campaigns, settings] = await Promise.all([listLinks(user, filters), campaignChoices(user), getSettings()]);
  const { stats: s } = list, n = (x: number) => x.toLocaleString("en"), day = today(settings.timezone);
  const month = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <section aria-label="Statistics" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Published links" value={n(s.published)} sub={`${filters.q || filters.campaign || filters.creator || filters.type ? "That match your filters" : "In all campaigns"}${s.lost ? `, ${n(s.lost)} lost` : ""}`} />
        <Stat label="Websites" value={n(s.domains)} sub="Different domains that link to you" />
        <Stat label="This month" value={n(s.thisMonth)} sub={`Published in ${month}`} />
        <Stat label="Verified" value={s.checked ? pct(s.ok, s.checked) : "-"} ring={s.checked ? s.ok / s.checked : 0} ringColor="green" sub={s.checked ? `${n(s.ok)} of ${n(s.checked)} passed` : "No link verified yet"} />
      </section>
      <MyLinks list={list} filters={{ ...filters, page: list.page }} campaigns={campaigns} today={day} everyone={user.role === "admin"} />
    </>
  );
}

export default function MyLinksPage(props: Props) {
  return (
    <>
      <PageHeader title="My Links" description="Every link your campaigns published, with the ones you add yourself." />
      <LinkTabs on="/campaigns/links" />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body {...props} /></Suspense>
    </>
  );
}
