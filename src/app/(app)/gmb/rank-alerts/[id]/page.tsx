// One website: its keywords, the whole website in Google search, its searches and pages, its alerts, and its settings.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTool, type CurrentUser } from "@/lib/auth";
import { linkInfo } from "@/lib/share-links/store";
import { overviewOf, periodOf } from "@/lib/gmb/rank/overview";
import { PERIODS, type Overview } from "@/lib/gmb/rank/overview-rules";
import { countryName, shown, siteName } from "@/lib/gmb/rank/rules";
import { emailOn, listAlerts, listBusinessesOf, listNotes, listSlack, listTrackers, loadTracker, trackerView, type AlertFilter } from "@/lib/gmb/rank/store";
import { googleUpdates } from "@/lib/gmb/rank/updates";
import { mailTo, type Tracker } from "@/lib/gmb/rank/work";
import { Badge, Card, Notice, PageHeader, PanelSkeleton, Stat, cx } from "@/components/ui";
import { CountUp } from "@/components/premium";
import { Icon } from "@/components/icons";
import { InlineAction } from "@/components/forms";
import { OwnerNote } from "@/components/owner";
import { dayText } from "@/components/gmb/business-parts";
import { AlertList } from "@/components/gmb/rank/alert-list";
import { Bands } from "@/components/gmb/rank/bands";
import { Keywords } from "@/components/gmb/rank/keywords";
import { WaitForHistory } from "@/components/gmb/rank/live";
import { MapAndWeb } from "@/components/gmb/rank/map-web";
import { OverviewPanel } from "@/components/gmb/rank/overview";
import { whoWants } from "@/lib/notify";
import { PagesPanel } from "@/components/gmb/rank/pages";
import { RulesForm } from "@/components/gmb/rank/rules-form";
import { SearchesPanel } from "@/components/gmb/rank/searches";
import { ShareCard, SiteSettings } from "@/components/gmb/rank/settings";
import { ReportDownloads } from "@/app/(app)/gmb/audit/report/[auditId]/print-button";
import { checkNow, removeTracker } from "../actions";

export const metadata = { title: "Rankings" };
export const maxDuration = 60;

type Params = Record<string, string | string[] | undefined>;
const nameOf = (tr: Tracker) => tr.name || siteName(tr.property);
const TOPS = [["top3", "Top 3"], ["top10", "Top 10"], ["top20", "Top 20"], ["top100", "Top 100"]] as const;

async function Rankings({ tr, justOn }: { tr: Tracker; justOn: boolean }) {
  const [v, slack, mail, wanted] = await Promise.all([trackerView(tr), channelsOf(tr), emailOn(tr.ownerId), whoWants([tr.ownerId], "rank")]), reading = v.rows.some((r) => r.reading) && !tr.error, c = tr.channels, name = nameOf(tr), m = v.moved;
  const via = [c.email && mail && "email", slack.length > 0 && "Slack", c.inApp && wanted.length > 0 && "the bell in PitchGix"].filter(Boolean).join(" and "), by = v.average != null && v.averageBefore != null ? Math.round((v.averageBefore - v.average) * 10) / 10 : 0;
  const tile = "rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-sm";
  return (
    <div className="space-y-5">
      {reading && <WaitForHistory id={tr.id} />}
      {justOn && (
        <Card className="border-emerald-300 bg-emerald-50/40">
          <div className="flex flex-wrap items-start gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white dark:text-slate-50"><Icon name="check" size={22} strokeWidth={3} /></span>
            <div className="min-w-0 flex-1 basis-64"><h2 className="text-lg font-bold text-slate-900">Rank alerts are on for {name}</h2><p className="mt-1 text-sm leading-6 text-slate-700">{via ? `Alerts come by ${via}, once a day at most.` : "Alerts are kept in the Alerts tab."} Only a change that held for two days counts, and Google publishes two to three days late, so the first one takes a few days.</p></div></div>
        </Card>
      )}
      {reading && <Notice><span className="flex items-center gap-2" role="status"><Icon name="refresh" size={15} className="animate-spin" />Reading up to 16 months of history from Google. This takes a few minutes, and the page fills in by itself.</span></Notice>}
      {v.latest && <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.6fr)]">
        <Stat label="Average position" value={shown(v.average)} delta={by ? { text: `${Math.abs(by)} ${by > 0 ? "higher" : "lower"}`, good: by > 0, up: by > 0 } : null} sub={v.averageBefore == null ? "no position a week before" : `was ${shown(v.averageBefore)} a week before`} />
        <section aria-label="Moved in 7 days" className={tile}><h2 className="text-sm text-slate-600">Moved in 7 days</h2>
          <dl className="mt-2 grid grid-cols-4 gap-2">{([["Up", m.up, "text-emerald-700 dark:text-emerald-400"], ["Same", m.same, ""], ["Down", m.down, "text-red-700 dark:text-red-400"], ["No data", m.none, "text-slate-600"]] as const).map(([k, n, tone]) => <div key={k} className="flex flex-col-reverse"><dt className="text-xs text-slate-600">{k}</dt><dd className={cx("font-mono text-2xl font-semibold tabular-nums", n && tone ? tone : "text-slate-900")}><CountUp to={n} duration={0.9} /></dd></div>)}</dl></section>
        <section aria-label="Keywords near the top" className={tile}><h2 className="text-sm text-slate-600">Of {v.rows.length} keywords</h2>
          <dl className="mt-2 grid grid-cols-4 gap-2">{TOPS.map(([k, label]) => { const d = v.now[k] - v.before[k]; return <div key={k} className="flex flex-col-reverse"><dt className="text-xs text-slate-600">{label}</dt><dd className="flex flex-wrap items-baseline gap-x-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900"><CountUp to={v.now[k]} duration={0.9} />{d !== 0 && <span title="Against 7 days before" className={cx("inline-flex items-center font-sans text-xs", d > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400")}><Icon name={d > 0 ? "sortUp" : "sortDown"} size={11} />{Math.abs(d)}</span>}</dd></div>; })}</dl></section>
      </div>}
      {v.bands.some((b) => b.counts.some(Boolean)) && <Card title="Where your keywords sit" description="How many keywords were in each group, day by day."><Bands data={v.bands} /></Card>}
      <Keywords id={tr.id} site={siteName(tr.property)} name={name} rows={v.rows} latest={v.latest} clientId={tr.clientId} />
      {v.business && <MapAndWeb id={tr.id} name={name} business={v.business} rows={v.rows} only={v.onlyMaps} />}
    </div>
  );
}

/** The owner's Slack channels this website goes to. */
const channelsOf = async (tr: Tracker) => (await listSlack(tr.ownerId)).filter((c) => !c.paused && (!c.trackers || c.trackers.includes(tr.id))).map((c) => c.name);

const VIEWS = ["overview", "searches", "pages"] as const;
type ViewTab = (typeof VIEWS)[number];
async function Site({ tr, tab, days }: { tr: Tracker; tab: ViewTab; days: number }) {
  const got = await overviewOf(tr, days).then((r) => ({ ...r, error: "" }), (e: unknown) => ({ data: null, readAt: "", stale: "", error: e instanceof Error ? e.message : "We couldn't read Search Console. Try again." }));
  if (!got.data) return <Notice tone="red">{got.error} {/connect/i.test(got.error) && <a href="/api/oauth/google/rank" className="font-semibold underline">Connect Search Console</a>}</Notice>;
  const d: Overview = got.data, name = nameOf(tr), key = `${days}-${got.readAt}`;
  const stale = got.stale && <Notice tone="amber">{got.stale} These are the numbers from {dayText(got.readAt)}.</Notice>;
  if (!d.periods.now.sum?.impressions) return <>{stale}<Card><p className="py-8 text-center text-sm text-slate-600">Google did not show this website in search in these {days} days.</p></Card></>;
  if (tab === "pages") return <div className="space-y-5">{stale}<PagesPanel key={key} id={tr.id} name={name} d={{ days: d.days, pages: d.pages, pageCount: d.pageCount, rivals: d.rivals, cut: d.cut }} /></div>;
  if (tab === "searches") {
    const v = await trackerView(tr);
    return <div className="space-y-5">{stale}<SearchesPanel key={key} id={tr.id} name={name} d={{ days: d.days, movers: d.movers, almost: d.almost, low: d.low, fresh: d.fresh, goal: d.goal, searchCount: d.searchCount, cut: d.cut }} followed={v.rows.map((r) => r.keyword)} /></div>;
  }
  const [notes, updates] = await Promise.all([listNotes(tr.id), googleUpdates()]);
  return <div className="space-y-5">{stale}<OverviewPanel key={key} id={tr.id} name={name} notes={notes} updates={updates.filter((x) => !x.to || x.to >= d.oldest)} today={new Date().toISOString().slice(0, 10)}
    d={{ latest: d.latest, days: d.days, oldest: d.oldest, daily: d.daily, periods: d.periods, months: d.months, brand: d.brand, local: d.local, searchCount: d.searchCount, cut: d.cut }} /></div>;
}

const KINDS = ["unread", "good", "bad"];
async function Alerts({ u, tr, sp }: { u: CurrentUser; tr: Tracker; sp: Params }) {
  const raw = typeof sp.kind === "string" ? sp.kind : "", kind = (KINDS.includes(raw) ? raw : "") as NonNullable<AlertFilter["kind"]>;
  const [data, mail, on, slack, wanted] = await Promise.all([listAlerts(u, { tracker: tr.id, kind, page: Number(sp.page) || 1 }), mailTo(tr.ownerId), emailOn(tr.ownerId), channelsOf(tr), whoWants([tr.ownerId], "rank")]);
  return (
    <div className="space-y-6">
      {tr.sendError && <Notice tone="amber">{tr.sendError}</Notice>}
      <AlertList data={data} kind={kind} tracker={tr.id} href={(q) => `/gmb/rank-alerts/${tr.id}?${new URLSearchParams({ tab: "alerts", ...(q.kind ? { kind: q.kind } : {}), ...(q.page ? { page: q.page } : {}) })}`} />
      <RulesForm id={tr.id} start={{ rules: tr.rules, threshold: tr.threshold, channels: tr.channels, weekly: !!tr.weeklyAt }} mailbox={mail?.to ?? ""} emailOff={!on} bellOff={!wanted.length} slack={slack} own={tr.ownerId === u.id} />
    </div>
  );
}

async function Settings({ tr }: { tr: Tracker }) {
  const [businesses, others] = await Promise.all([listBusinessesOf(tr.ownerId), listTrackers({ id: tr.ownerId, role: "member" })]), name = nameOf(tr), link = await linkInfo("rank", tr.shareToken, tr.name || siteName(tr.property), tr.ownerId);
  return (
    <div className="space-y-5">
      <SiteSettings id={tr.id} site={siteName(tr.property)} start={{ name: tr.name, tags: tr.tags, clientId: tr.clientId ?? "" }} known={[...new Set(others.flatMap((x) => x.tags))].sort()} businesses={businesses} />
      <ShareCard id={tr.id} start={link} />
      <Card><div className="flex flex-wrap items-center gap-4"><div className="min-w-0 flex-1 basis-64"><h2 className="text-[0.9375rem] font-semibold text-slate-900">Stop following this website</h2><p className="mt-0.5 text-sm text-slate-600">Its keywords, history, notes and alerts are deleted for good.</p></div>
        <InlineAction action={removeTracker} fields={{ id: tr.id }} variant="danger" label="Delete website" pendingText="Deleting…" confirm={{ title: `Stop following ${name}?`, message: "Its keywords, history, notes and alerts are deleted for good. Nothing changes in Search Console.", confirmLabel: "Delete website", tone: "danger" }} /></div></Card>
    </div>
  );
}

const TABS = [["", "Keywords"], ["overview", "Overview"], ["searches", "Searches"], ["pages", "Pages"], ["alerts", "Alerts and rules"], ["settings", "Settings"]] as const;
async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const u = await requireTool("gmb_rank_alerts"), { id } = await params, sp = await searchParams, tr = await loadTracker(u, id);
  if (!tr) notFound();
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? "", days = periodOf(sp.days), name = nameOf(tr), view = VIEWS.find((x) => x === tab);
  const href = (q: Record<string, string>) => { const s = new URLSearchParams(Object.entries(q).filter(([, x]) => x)); return `/gmb/rank-alerts/${id}${s.size ? `?${s}` : ""}`; };
  return (
    <>
      <PageHeader back={{ href: "/gmb/rank-alerts", label: "Rank alerts" }} title={<span className="break-words">{name}</span>} by={<OwnerNote viewer={u} by={[["Added by", tr.ownerId]]} />}
        description={<span className="flex flex-wrap items-center gap-2">{tr.name && <span className="font-medium text-slate-800">{siteName(tr.property)}</span>}<Badge>{tr.country ? countryName(tr.country) : "Every country"}</Badge><Badge>{tr.device ? tr.device[0] + tr.device.slice(1).toLowerCase() : "All devices"}</Badge>{tr.tags.map((x) => <Badge key={x} tone="violet">{x}</Badge>)}{tr.latestDay && <span>Google data to {dayText(tr.latestDay, "UTC")}{tr.checkedAt && `, last checked ${dayText(tr.checkedAt)}`}</span>}</span>}
        actions={<><InlineAction action={checkNow} fields={{ id }} label={<><Icon name="refresh" size={15} /> Check now</>} pendingText="Checking…" /><ReportDownloads query={`site=${id}&days=${days}`} paths={{ pdf: "/api/gmb/rank-pdf", docx: "/api/gmb/rank-docx" }} fallbackName={`${name} Google rankings`} /></>} />
      <div className="space-y-5">
        {tr.error && <Notice tone="red">{tr.error} {/connect/i.test(tr.error) && <a href="/api/oauth/google/rank" className="font-semibold underline">Connect Search Console</a>}</Notice>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Website" className="pgx-seg max-w-full overflow-x-auto">{TABS.map(([k, label]) => <Link key={k} href={href({ tab: k, days: VIEWS.some((x) => x === k) && days !== 28 ? String(days) : "" })} aria-current={k === tab ? "page" : undefined} className="whitespace-nowrap">{label}</Link>)}</nav>
          {view && <nav aria-label="Time" className="pgx-seg">{PERIODS.map((d) => <Link key={d} href={href({ tab, days: String(d) })} aria-current={d === days ? "true" : undefined}>{d} days</Link>)}</nav>}
        </div>
        <Suspense key={`${tab}-${view ? days : ""}`} fallback={<PanelSkeleton rows={8} />}>{view ? <Site tr={tr} tab={view} days={days} /> : tab === "alerts" ? <Alerts u={u} tr={tr} sp={sp} /> : tab === "settings" ? <Settings tr={tr} /> : <Rankings tr={tr} justOn={sp.on === "1"} />}</Suspense>
      </div>
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/gmb/rank-alerts/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={9} />}><Body params={params} searchParams={searchParams} /></Suspense>;
}
