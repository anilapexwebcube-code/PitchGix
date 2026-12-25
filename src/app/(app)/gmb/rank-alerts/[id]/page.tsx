// One website: its keywords with their positions, or its alerts and the rules for them.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTool, type CurrentUser } from "@/lib/auth";
import { countryName, siteName } from "@/lib/gmb/rank/rules";
import { listAlerts, loadTracker, trackerView, type AlertFilter, type Counts } from "@/lib/gmb/rank/store";
import { mailTo, type Tracker } from "@/lib/gmb/rank/work";
import { Badge, Card, Notice, PageHeader, PanelSkeleton, Stat } from "@/components/ui";
import { CountUp } from "@/components/premium";
import { Icon } from "@/components/icons";
import { InlineAction } from "@/components/forms";
import { OwnerNote } from "@/components/owner";
import { dayText } from "@/components/gmb/business-parts";
import { AlertList } from "@/components/gmb/rank/alert-list";
import { Bands } from "@/components/gmb/rank/bands";
import { Keywords } from "@/components/gmb/rank/keywords";
import { WaitForHistory } from "@/components/gmb/rank/live";
import { RulesForm } from "@/components/gmb/rank/rules-form";
import { checkNow, removeTracker } from "../actions";

export const metadata = { title: "Rankings" };
export const maxDuration = 60;

type Params = Record<string, string | string[] | undefined>;
const TILES: [keyof Counts, string][] = [["top3", "Top 3"], ["top10", "Top 10"], ["top20", "Top 20"], ["top100", "Top 100"]];

async function Rankings({ tr, justOn }: { tr: Tracker; justOn: boolean }) {
  const v = await trackerView(tr), reading = v.rows.some((r) => r.reading) && !tr.error, c = tr.channels;
  const via = [c.email && "email", c.slack && "Slack", c.inApp && "the bell in PitchGix"].filter(Boolean).join(" and ");
  return (
    <div className="space-y-5">
      {reading && <WaitForHistory id={tr.id} />}
      {justOn && (
        <Card className="border-emerald-300 bg-emerald-50/40">
          <div className="flex flex-wrap items-start gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white dark:text-slate-50"><Icon name="check" size={22} strokeWidth={3} /></span>
            <div className="min-w-0 flex-1 basis-64"><h2 className="text-lg font-bold text-slate-900">Rank alerts are on for {siteName(tr.property)}</h2><p className="mt-1 text-sm leading-6 text-slate-700">{via ? `Alerts come by ${via}, once a day at most.` : "Alerts are kept in the Alerts tab."} Only a change that held for two days counts, and Google publishes two to three days late, so the first one takes a few days.</p></div></div>
        </Card>
      )}
      {reading && <Notice><span className="flex items-center gap-2" role="status"><Icon name="refresh" size={15} className="animate-spin" />Reading up to 16 months of history from Google. This takes a minute or two, and the page fills in by itself.</span></Notice>}
      {v.latest && <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{TILES.map(([k, label]) => {
        const d = v.now[k] - v.before[k];
        return <Stat key={k} label={label} value={<CountUp to={v.now[k]} duration={0.9} />} delta={d ? { text: String(Math.abs(d)), good: d > 0, up: d > 0 } : null} sub={d ? "against 7 days before" : "same as 7 days before"} />;
      })}</div>}
      {v.bands.some((b) => b.counts.some(Boolean)) && <Card title="Where your keywords sit" description="How many keywords were in each group, day by day."><Bands data={v.bands} /></Card>}
      <Keywords id={tr.id} site={siteName(tr.property)} rows={v.rows} latest={v.latest} />
    </div>
  );
}

const KINDS = ["unread", "good", "bad"];
async function Alerts({ u, tr, sp }: { u: CurrentUser; tr: Tracker; sp: Params }) {
  const raw = typeof sp.kind === "string" ? sp.kind : "", kind = (KINDS.includes(raw) ? raw : "") as NonNullable<AlertFilter["kind"]>;
  const [data, mail] = await Promise.all([listAlerts(u, { tracker: tr.id, kind, page: Number(sp.page) || 1 }), mailTo(tr.ownerId)]);
  return (
    <div className="space-y-6">
      {tr.sendError && <Notice tone="amber">{tr.sendError}</Notice>}
      <AlertList data={data} kind={kind} tracker={tr.id} href={(q) => `/gmb/rank-alerts/${tr.id}?${new URLSearchParams({ tab: "alerts", ...(q.kind ? { kind: q.kind } : {}), ...(q.page ? { page: q.page } : {}) })}`} />
      <RulesForm id={tr.id} start={{ rules: tr.rules, threshold: tr.threshold, channels: tr.channels }} mailbox={mail?.to ?? ""} slackSaved={!!tr.slackEnc} />
    </div>
  );
}

async function Body({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const u = await requireTool("gmb_rank_alerts"), { id } = await params, sp = await searchParams, tr = await loadTracker(u, id);
  if (!tr) notFound();
  const tab = sp.tab === "alerts" ? "alerts" : "", name = siteName(tr.property);
  return (
    <>
      <PageHeader back={{ href: "/gmb/rank-alerts", label: "Rank alerts" }} title={<span className="break-words">{name}</span>} by={<OwnerNote viewer={u} by={[["Added by", tr.ownerId]]} />}
        description={<span className="flex flex-wrap items-center gap-2"><Badge>{tr.country ? countryName(tr.country) : "Every country"}</Badge><Badge>{tr.device ? tr.device[0] + tr.device.slice(1).toLowerCase() : "All devices"}</Badge>{tr.latestDay && <span>Google data to {dayText(tr.latestDay, "UTC")}{tr.checkedAt && `, last checked ${dayText(tr.checkedAt)}`}</span>}</span>}
        actions={<><InlineAction action={checkNow} fields={{ id }} label={<><Icon name="refresh" size={15} /> Check now</>} pendingText="Checking…" />
          <InlineAction action={removeTracker} fields={{ id }} variant="danger" label="Delete" pendingText="Deleting…" confirm={{ title: `Stop following ${name}?`, message: "Its keywords, history and alerts are deleted for good. Nothing changes in Search Console.", confirmLabel: "Delete website", tone: "danger" }} /></>} />
      <div className="space-y-5">
        {tr.error && <Notice tone="red">{tr.error} {/connect/i.test(tr.error) && <a href="/api/oauth/google/rank" className="font-semibold underline">Connect Search Console</a>}</Notice>}
        <nav aria-label="Website" className="pgx-seg"><Link href={`/gmb/rank-alerts/${id}`} aria-current={!tab ? "page" : undefined}>Keywords</Link><Link href={`/gmb/rank-alerts/${id}?tab=alerts`} aria-current={tab ? "page" : undefined}>Alerts and rules</Link></nav>
        <Suspense key={tab} fallback={<PanelSkeleton rows={8} />}>{tab ? <Alerts u={u} tr={tr} sp={sp} /> : <Rankings tr={tr} justOn={sp.on === "1"} />}</Suspense>
      </div>
    </>
  );
}

export default function Page({ params, searchParams }: PageProps<"/gmb/rank-alerts/[id]">) {
  return <Suspense fallback={<PanelSkeleton rows={9} />}><Body params={params} searchParams={searchParams} /></Suspense>;
}
