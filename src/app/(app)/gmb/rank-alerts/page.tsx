// Rank alerts: the websites whose Google positions are followed, every alert in one list, and alerts for map scans.
import { Suspense } from "react";
import Link from "next/link";
import { requireTool, type CurrentUser } from "@/lib/auth";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { isAdmin } from "@/lib/scope";
import { siteName } from "@/lib/gmb/rank/rules";
import { emailOn, hasSearchConsole, listAlerts, listMapSchedules, listSlack, listTrackers, type AlertFilter, type TrackerCard } from "@/lib/gmb/rank/store";
import { mailTo } from "@/lib/gmb/rank/work";
import { whoWants } from "@/lib/notify";
import { googleReady } from "@/lib/site-audit/google";
import { Card, EmptyState, LinkButton, PageHeader, PanelSkeleton, Stat } from "@/components/ui";
import { BrandGradient, CountUp, GlowLink } from "@/components/premium";
import { Icon, InlineIcon } from "@/components/icons";
import { OwnerFilter, UserName } from "@/components/owner";
import { dayText } from "@/components/gmb/business-parts";
import { AlertList } from "@/components/gmb/rank/alert-list";
import { Connect } from "@/components/gmb/rank/connect";
import { MapRulesCard } from "@/components/gmb/rank/map-rules";
import { EmailSwitch, SlackChannels } from "@/components/gmb/rank/send";
import { SiteList } from "@/components/gmb/rank/site-list";

export const metadata = { title: "Rank alerts" };
export const maxDuration = 60;

const PATH = "/gmb/rank-alerts";
type Params = Record<string, string | string[] | undefined>;
const one = (sp: Params, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
const hrefOf = (q: Record<string, string | undefined>) => { const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])); return s.size ? `${PATH}?${s}` : PATH; };
const n = (to: number) => <CountUp to={to} separator="," duration={0.9} />;
const words = (x: number, w: string) => `${x.toLocaleString("en-US")} ${x === 1 ? w : `${w}s`}`;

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
        <Stat label="Moved in 7 days" value={n(sum((x) => x.moved.up + x.moved.down))} sub={`${sum((x) => x.moved.up)} up, ${sum((x) => x.moved.down)} down`} />
        <Stat label="Unread alerts" value={n(unread)} sub={unread ? <Link href={hrefOf({ tab: "alerts", kind: "unread", by: owners?.param })} className="font-semibold text-brand-700 hover:underline">Read them</Link> : "You are up to date"} />
      </div>
      <SiteList rows={list} owners={owners?.all ? Object.fromEntries(list.map((x) => [x.owner, owners.nameOf(x.owner)])) : null} />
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
  const people = [...new Set(list.map((x) => x.owner))].filter((x) => x !== null), [wanted] = await Promise.all([whoWants(people, "rank"), nameOwners(owners, people)]);
  return (
    <div className="space-y-4">
      <OwnerFilter owners={owners} path={PATH} params={{ tab: "maps" }} />
      <p className="text-sm text-slate-600">Each scheduled map scan is compared with the one before it, keyword by keyword, over the same points. All alerts are off until you switch them on.</p>
      {list.length ? list.map((s) => <MapRulesCard key={s.id} id={s.id} business={s.business} active={s.active} start={s.rules} mailbox={owners?.other ? "the owner of this scan" : mail?.to ?? ""} bellOff={!!s.owner && !wanted.includes(s.owner)} own={s.owner === u.id} owner={owners?.all ? <UserName id={s.owner} name={owners.nameOf(s.owner)} /> : undefined}
        about={`${words(s.keywords.length, "keyword")}, ${words(s.points, "point")}${s.active ? `, next scan ${dayText(s.next)}` : ""}`} />)
        : <Card><EmptyState title="No scheduled map scan yet" description="Map alerts work on scans that repeat. Schedule one for a business, and switch its alerts on here." action={<LinkButton href="/gmb/grid-scan/new"><Icon name="plus" size={16} /> Schedule a map scan</LinkButton>} /></Card>}
    </div>
  );
}

/** The signed-in user's own places: an admin does not set these for others. */
async function Send({ u }: { u: CurrentUser }) {
  const [on, mail, list, sites] = await Promise.all([emailOn(u.id), mailTo(u.id), listSlack(u.id), listTrackers({ id: u.id, role: "member" })]);
  return <div className="space-y-5"><EmailSwitch key={String(on)} start={on} mailbox={mail?.to ?? ""} /><SlackChannels list={list} sites={sites.map((x) => ({ id: x.id, name: x.name || siteName(x.property) }))} /></div>;
}

async function Body({ searchParams }: { searchParams: Promise<Params> }) {
  const u = await requireTool("gmb_rank_alerts"), sp = await searchParams;
  const tabs = [["", "Websites"], ["alerts", "All alerts"], ...(u.tools.includes("gmb_grid_scan") ? [["maps", "Map scans"]] : []), ["send", "Email and Slack"]] as [string, string][];
  const tab = tabs.find(([k]) => k === one(sp, "tab"))?.[0] ?? "";
  return (
    <div className="space-y-5">
      <nav aria-label="Rank alerts" className="pgx-seg">{tabs.map(([k, label]) => <Link key={k} href={hrefOf({ tab: k })} aria-current={k === tab ? "page" : undefined}>{label}</Link>)}</nav>
      <Suspense key={tab} fallback={<PanelSkeleton rows={8} />}>{tab === "alerts" ? <Alerts u={u} sp={sp} /> : tab === "maps" ? <Maps u={u} sp={sp} /> : tab === "send" ? <Send u={u} /> : <Websites u={u} sp={sp} />}</Suspense>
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
