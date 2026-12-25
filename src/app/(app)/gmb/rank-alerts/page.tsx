// Rank alerts: the websites whose Google positions are followed, every alert in one list, and alerts for map scans.
import { Suspense } from "react";
import Link from "next/link";
import { requireTool, type CurrentUser } from "@/lib/auth";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { isAdmin } from "@/lib/scope";
import { GROUPS, countryName, siteName } from "@/lib/gmb/rank/rules";
import { hasSearchConsole, listAlerts, listMapSchedules, listTrackers, type AlertFilter, type TrackerCard } from "@/lib/gmb/rank/store";
import { mailTo } from "@/lib/gmb/rank/work";
import { googleReady } from "@/lib/site-audit/google";
import { Badge, Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, Stat, buttonClass, cx } from "@/components/ui";
import { BrandGradient, CountUp, GlowLink } from "@/components/premium";
import { Icon, InlineIcon } from "@/components/icons";
import { AddedBy, OwnerFilter } from "@/components/owner";
import { dayText } from "@/components/gmb/business-parts";
import { AlertList } from "@/components/gmb/rank/alert-list";
import { Connect } from "@/components/gmb/rank/connect";
import { MapRulesCard } from "@/components/gmb/rank/map-rules";

export const metadata = { title: "Rank alerts" };
export const maxDuration = 60;

const PATH = "/gmb/rank-alerts";
type Params = Record<string, string | string[] | undefined>;
const one = (sp: Params, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
const hrefOf = (q: Record<string, string | undefined>) => { const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])); return s.size ? `${PATH}?${s}` : PATH; };
const n = (to: number) => <CountUp to={to} separator="," duration={0.9} />;
const words = (x: number, w: string) => `${x.toLocaleString("en-US")} ${x === 1 ? w : `${w}s`}`;

function SiteCard({ x, owners }: { x: TrackerCard; owners: Awaited<ReturnType<typeof ownersFor>> }) {
  const ranked = x.groups.reduce((a, b) => a + b, 0), href = `${PATH}/${x.id}`;
  return (
    <Card className="flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><Link href={href} className="block break-words text-base font-semibold text-slate-900 hover:text-brand-700">{siteName(x.property)}</Link><p className="mt-0.5 text-sm text-slate-600">{x.country ? countryName(x.country) : "Every country"}{x.device && `, ${x.device.toLowerCase()}`}, {words(x.keywords, "keyword")}</p></div>
        {x.error ? <Badge tone="red" dot>Cannot read</Badge> : x.reading ? <Badge tone="blue" dot>Reading history</Badge> : x.unread > 0 ? <Badge tone="blue" dot>{x.unread} new</Badge> : <Badge tone="green" dot>Following</Badge>}
      </div>
      {x.error ? <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">{x.error}</p> : <>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {([["In the top 10", x.now.top10], ["Up in 7 days", x.up], ["Down in 7 days", x.down]] as const).map(([k, v]) => <div key={k} className="rounded-xl border border-line bg-surface-2 px-3 py-2.5"><p className="text-xs text-slate-600">{k}</p><p className={cx("mt-0.5 font-mono text-xl font-semibold tabular-nums", k.startsWith("Up") && v ? "text-emerald-700 dark:text-emerald-400" : k.startsWith("Down") && v ? "text-red-700 dark:text-red-400" : "text-slate-900")}>{v}</p></div>)}
        </div>
        <div className="mt-4">
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-md bg-slate-100" role="img" aria-label={GROUPS.map((g, i) => `${g.label}: ${x.groups[i]}`).join(", ")}>{x.groups.map((c, i) => c > 0 && <span key={i} style={{ flexGrow: c, background: `var(--pgx-band-${i + 1})` }} />)}</div>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">{ranked ? GROUPS.map((g, i) => <span key={g.key} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: `var(--pgx-band-${i + 1})` }} />{g.label} <b className="tabular-nums text-slate-900">{x.groups[i]}</b></span>) : "No keyword has a position yet"}</p>
        </div>
      </>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4"><Link href={href} className={buttonClass("secondary", "sm")}>See rankings</Link><Link href={`${href}?tab=alerts`} className={buttonClass("secondary", "sm")}>Alerts and rules</Link>{x.latest && <span className="ml-auto text-xs text-slate-500">Google data to {dayText(x.latest, "UTC")}</span>}</div>
      <AddedBy owners={owners} id={x.owner} className="mt-3" />
    </Card>
  );
}

async function Websites({ u, sp }: { u: CurrentUser; sp: Params }) {
  const owners = await ownersFor(u, sp.by), list = await listTrackers(viewAs(u, owners));
  await nameOwners(owners, list.map((x) => x.owner));
  if (!list.length) return <div className="space-y-5"><OwnerFilter owners={owners} path={PATH} />{owners?.other ? <Card><EmptyState title="No website here" description={owners.all ? "Nobody follows a website yet." : "This user follows no website yet."} /></Card> : <Begin u={u} />}</div>;
  const sum = (f: (x: TrackerCard) => number) => list.reduce((a, x) => a + f(x), 0), keywords = sum((x) => x.keywords), unread = sum((x) => x.unread);
  return (
    <div className="space-y-5">
      <OwnerFilter owners={owners} path={PATH} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Keywords" value={n(keywords)} sub={`on ${words(list.length, "website")}`} />
        <Stat label="In the top 10" value={n(sum((x) => x.now.top10))} sub={`${sum((x) => x.now.top3)} of them in the top 3`} />
        <Stat label="Moved in 7 days" value={n(sum((x) => x.up + x.down))} sub={`${sum((x) => x.up)} up, ${sum((x) => x.down)} down`} />
        <Stat label="Unread alerts" value={n(unread)} sub={unread ? <Link href={hrefOf({ tab: "alerts", kind: "unread", by: owners?.param })} className="font-semibold text-brand-700 hover:underline">Read them</Link> : "You are up to date"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {list.map((x) => <SiteCard key={x.id} x={x} owners={owners} />)}
        {!owners?.other && <Link href={`${PATH}/new`} className="group flex min-h-44 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--pgx-card-border)] p-6 text-center transition-colors hover:border-brand-500 hover:bg-brand-50/50"><span className="grid size-11 place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700"><Icon name="plus" size={20} /></span><span className="text-sm font-semibold text-slate-900">Alerts for another website</span><span className="text-sm text-slate-600">Or the same one in another country</span></Link>}
      </div>
    </div>
  );
}

/** Nothing followed yet: the first step, or the set-up when Google is already connected. */
async function Begin({ u }: { u: CurrentUser }) {
  const [ready, connected] = await Promise.all([googleReady(), hasSearchConsole(u.id)]);
  return <Connect ready={ready} connected={connected} admin={isAdmin(u)} />;
}

const KINDS = ["unread", "good", "bad", "maps"];
async function Alerts({ u, sp }: { u: CurrentUser; sp: Params }) {
  const owners = await ownersFor(u, sp.by), kind = KINDS.includes(one(sp, "kind")) ? (one(sp, "kind") as AlertFilter["kind"]) : "";
  const data = await listAlerts(viewAs(u, owners), { kind, page: Number(one(sp, "page")) || 1 });
  await nameOwners(owners, data.rows.map((a) => a.ownerId));
  const by = owners?.param || undefined;
  return <div className="space-y-5"><OwnerFilter owners={owners} path={PATH} params={{ tab: "alerts", kind }} /><AlertList data={data} kind={kind ?? ""} owners={owners} canMarkAll={!owners?.other} href={(q) => hrefOf({ tab: "alerts", by, ...q })} /></div>;
}

async function Maps({ u, sp }: { u: CurrentUser; sp: Params }) {
  const owners = await ownersFor(u, sp.by), [list, mail] = await Promise.all([listMapSchedules(viewAs(u, owners)), mailTo(u.id)]);
  await nameOwners(owners, list.map((x) => x.owner));
  return (
    <div className="space-y-4">
      <OwnerFilter owners={owners} path={PATH} params={{ tab: "maps" }} />
      <p className="text-sm text-slate-600">Each scheduled map scan is compared with the one before it, keyword by keyword, over the same points. All alerts are off until you switch them on.</p>
      {list.length ? list.map((s) => <MapRulesCard key={s.id} id={s.id} business={s.business} active={s.active} start={s.rules} mailbox={owners?.other ? "the owner of this scan" : mail?.to ?? ""} owner={owners?.all ? owners.nameOf(s.owner) : undefined}
        about={`${words(s.keywords.length, "keyword")}, ${words(s.points, "point")}${s.active ? `, next scan ${dayText(s.next)}` : ""}`} />)
        : <Card><EmptyState title="No scheduled map scan yet" description="Map alerts work on scans that repeat. Schedule one for a business, and switch its alerts on here." action={<LinkButton href="/gmb/grid-scan/new"><Icon name="plus" size={16} /> Schedule a map scan</LinkButton>} /></Card>}
    </div>
  );
}

async function Body({ searchParams }: { searchParams: Promise<Params> }) {
  const u = await requireTool("gmb_rank_alerts"), sp = await searchParams;
  const tabs = [["", "Websites"], ["alerts", "All alerts"], ...(u.tools.includes("gmb_grid_scan") ? [["maps", "Map scans"]] : [])] as [string, string][];
  const tab = tabs.find(([k]) => k === one(sp, "tab"))?.[0] ?? "";
  return (
    <div className="space-y-5">
      <nav aria-label="Rank alerts" className="pgx-seg">{tabs.map(([k, label]) => <Link key={k} href={hrefOf({ tab: k })} aria-current={k === tab ? "page" : undefined}>{label}</Link>)}</nav>
      <Suspense key={tab} fallback={<PanelSkeleton rows={8} />}>{tab === "alerts" ? <Alerts u={u} sp={sp} /> : tab === "maps" ? <Maps u={u} sp={sp} /> : <Websites u={u} sp={sp} />}</Suspense>
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/rank-alerts">) {
  return (
    <>
      <PageHeader eyebrow="Tools" title={<>Rank <BrandGradient>alerts</BrandGradient></>} description="Your Google positions, read every day. You hear about it when one really moves."
        actions={<GlowLink href={`${PATH}/new`} className="h-10 text-sm"><InlineIcon name="plus" /> Add a website</GlowLink>} />
      <Suspense fallback={<PanelSkeleton rows={8} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
