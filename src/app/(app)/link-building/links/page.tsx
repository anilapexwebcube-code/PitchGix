import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { ownersFor } from "@/lib/owners";
import { mayDownloadLinks } from "@/lib/link-building/csv-access";
import { campaignChoices, listLinks, readFilters } from "@/lib/link-building/links";
import { today } from "@/lib/link-building/store";
import { getSettings } from "@/lib/settings";
import { Icon, type IconName } from "@/components/icons";
import { Button, PageHeader, PanelSkeleton, buttonClass, cx, pct } from "@/components/ui";
import { OwnerFilter } from "@/components/owner";
import { LinkCampaignRefresh } from "../link-campaign-refresh";
import { MyLinks } from "./my-links";
import { query } from "./shared";

export const metadata = { title: "My Links" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const Title = () => <span className="flex items-center gap-2.5"><Icon name="link" size={24} className="text-brand-600" />My Links</span>;

/** A small figure beside the page title. */
const Figure = ({ icon, label, value, note, bad }: { icon: IconName; label: string; value: string; note: string; bad?: boolean }) => (
  <div title={note} className="flex items-center gap-3 rounded-xl border border-[var(--pgx-card-border)] bg-surface px-4 py-2 shadow-[var(--pgx-card-shadow)]">
    <Icon name={icon} size={18} className={bad ? "text-red-600" : "text-brand-600"} />
    <div className="flex flex-col-reverse"><dt className="whitespace-nowrap text-xs font-medium uppercase tracking-[.06em] text-slate-500">{label}</dt><dd className={cx("text-lg font-bold leading-tight tabular-nums", bad ? "text-red-600" : "text-slate-900")}>{value}</dd></div>
  </div>
);

async function Body({ searchParams }: Props) {
  const user = await requireTool("link_building"), admin = user.role === "admin";
  const params = await searchParams, owners = await ownersFor(user, params.by, "all");
  const filters = { ...readFilters(params, user.id), creator: owners?.by ?? "" };
  const [list, campaigns, settings, mayDownload] = await Promise.all([listLinks(user, filters), campaignChoices(user), getSettings(), mayDownloadLinks(user)]);
  const { stats: s } = list, n = (x: number) => x.toLocaleString("en"), day = today(settings.timezone);
  const month = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <LinkCampaignRefresh />
      <PageHeader title={<Title />} description={admin ? "All links across every user's campaigns" : "All links from your submitted campaigns"}
        actions={<>
          {mayDownload && (list.total > 0
            ? <a href={`/api/link-campaigns/links/export${query({ ...filters, page: 1 })}`} download className={buttonClass("secondary")}><Icon name="download" size={16} />Export CSV</a>
            : <Button variant="secondary" disabled title="There are no links to export"><Icon name="download" size={16} />Export CSV</Button>)}
          <dl aria-label="Statistics" className="flex flex-wrap gap-2">
            <Figure icon="link" label="Live links" value={n(s.live)} note="Published links that are still live" />
            {s.lost > 0 && <Figure bad icon="alert" label="Lost" value={n(s.lost)} note="Published links that are gone now" />}
            <Figure icon="globe" label="Domains" value={n(s.domains)} note="Different websites that link to you" />
            <Figure icon="calendar" label="This month" value={n(s.thisMonth)} note={`Published in ${month}`} />
            <Figure icon="check" label="Verified" value={s.checked ? pct(s.ok, s.checked) : "-"} note={s.checked ? `${n(s.ok)} of ${n(s.checked)} checked links passed` : "No link verified yet"} />
          </dl>
        </>} />
      <OwnerFilter owners={owners} path="/link-building/links" params={{ q: filters.q, type: filters.type, status: filters.status === "all" ? "" : filters.status }} className="mb-4" />
      <MyLinks list={list} filters={{ ...filters, page: list.page }} campaigns={campaigns} today={day} admin={admin} />
    </>
  );
}

export default function MyLinksPage(props: Props) {
  return (
    <Suspense fallback={<><PageHeader title={<Title />} description="All links from submitted campaigns" /><PanelSkeleton rows={10} /></>}>
      <Body {...props} />
    </Suspense>
  );
}
