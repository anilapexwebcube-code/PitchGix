// Birdeye view: every business (or every website) in one table, to see at once which one needs somebody.
// Tabs: the businesses, their Search Console numbers, and what happened to their profiles on Google.
import { Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { requireAnyTool, type CurrentUser } from "@/lib/auth";
import { nameOwners, ownersFor, viewAs } from "@/lib/owners";
import { PICK_MAX } from "@/lib/gmb/pick";
import { ListBar, readQ } from "@/components/list-bar";
import { isAdmin } from "@/lib/scope";
import { BUSINESS_TOOLS } from "@/lib/tools";
import { gbpEnabled } from "@/lib/gmb/gbp-api";
import { addUp, RANGES, rangeOf } from "@/lib/gmb/birdeye/console-rules";
import { listAlerts, listBirdRows, savedFilters } from "@/lib/gmb/birdeye/list";
import { listSites, MOST_SITES, readSites, type SiteResult } from "@/lib/gmb/birdeye/search-console";
import { ALERT_WINDOWS, STATUS, WINDOWS, alertDaysOf, daysOf, type BirdRow } from "@/lib/gmb/birdeye/types";
import { chipCounts, inWorkspace, loadWorkspaces } from "@/lib/gmb/birdeye/workspaces";
import { googleReady } from "@/lib/site-audit/google";
import { stopWatching } from "./actions";
import { Badge, Card, EmptyState, Input, LinkButton, Notice, PageHeader, PanelSkeleton, Stat, Table, Td, Th, buttonClass } from "@/components/ui";
import { BrandGradient, CountUp } from "@/components/premium";
import { Icon } from "@/components/icons";
import { InlineAction } from "@/components/forms";
import { OwnerFilter, OwnerInput, UserName } from "@/components/owner";
import { dayText } from "@/components/gmb/business-parts";
import { WorkspaceBar } from "@/components/gmb/birdeye/workspaces";
import { BirdTable } from "@/components/gmb/birdeye/table";
import { PositionChange, Sparkline } from "@/components/gmb/birdeye/parts";
import { RefreshSites, SitesTable } from "@/components/gmb/birdeye/sites";

export const metadata = { title: "Birdeye view" };
export const maxDuration = 60;

const PATH = "/gmb/birdeye";
type Params = Record<string, string | string[] | undefined>;
const one = (sp: Params, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
const hrefOf = (q: Record<string, string | undefined>) => {
  const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1]));
  return s.size ? `${PATH}?${s}` : PATH;
};

function DaysSwitch({ days, params, windows = WINDOWS, usual = 30 }: { days: number; params: Record<string, string | undefined>; windows?: readonly number[]; usual?: number }) {
  return <nav aria-label="Days" className="pgx-seg">{windows.map((d) => <Link key={d} scroll={false} href={hrefOf({ ...params, days: d === usual ? undefined : String(d) })} aria-current={d === days ? "true" : undefined}>{d} days</Link>)}</nav>;
}

/** Percent against before, for a tile. Small numbers get no percent. */
function deltaOf(now: number, before: number) {
  if (before < 10) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return pct ? { text: `${Math.abs(pct)}%`, good: pct > 0, up: pct > 0 } : null;
}

// ---------- the businesses ----------

async function Businesses({ u, sp }: { u: CurrentUser; sp: Params }) {
  const days = daysOf(one(sp, "days"));
  const q = readQ(sp.q), owners = await ownersFor(u, sp.by);
  const ws = await loadWorkspaces(u, owners, one(sp, "ws"));
  const [{ rows: all, capped, more, total }, saved] = await Promise.all([listBirdRows(viewAs(u, owners), u.tools, days, { q, workspace: ws.picked }), savedFilters(u.id)]);
  const rows = inWorkspace(all, ws);
  const canScan = u.tools.includes("gmb_grid_scan"), canAudit = u.tools.includes("gmb_audit");
  const google = all.some((b) => b.google);
  const params = { days: days === 30 ? undefined : String(days), by: owners?.param || undefined };

  if (!total) return (
    <div className="space-y-5">
    <OwnerFilter owners={owners} path={PATH} params={{ days: days === 30 ? undefined : String(days) }} />
    <Card><EmptyState title="Add your first business" description="Once a business is in your list, it shows up here with its rating, map rank, audit score and what there is to do."
      action={<span className="flex flex-wrap justify-center gap-2">{canAudit && <LinkButton href="/gmb/audit/new"><Icon name="plus" size={16} /> Add a business</LinkButton>}{canScan && <LinkButton href="/gmb/grid-scan/new" variant="secondary">Run a map scan</LinkButton>}</span>} /></Card>
    </div>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {owners?.all ? <span /> : <WorkspaceBar path={PATH} params={params} me={u.id} picked={ws.picked} {...chipCounts(ws, all, capped, total)} />}
        {google && <DaysSwitch days={days} params={{ by: params.by, ws: ws.picked || undefined }} />}
      </div>
      {capped ? <ListBar owners={owners} path={PATH} q={q} shown={all.length} max={PICK_MAX} always params={{ days: params.days, ws: ws.picked }} placeholder="Name, city or address…" /> : <OwnerFilter owners={owners} path={PATH} params={{ days: params.days }} />}
      {more && <p className="text-xs text-slate-500">The table and the numbers cover the newest {PICK_MAX} businesses. Use the search to find an older one.</p>}
      <Tiles rows={rows} google={google} days={days} />
      {!google && (gbpEnabled() || isAdmin(u)) && <GoogleNote />}
      <BirdTable key={google ? "g" : "n"} rows={rows} saved={saved} days={days} google={google} canScan={canScan} canAudit={canAudit}
        owners={owners?.all ? Object.fromEntries(all.map((b) => [b.owner ?? "none", b.owner === u.id ? "you" : b.ownerName ?? "a removed user"])) : null} />
    </div>
  );
}

function Tiles({ rows, google, days }: { rows: BirdRow[]; google: boolean; days: number }) {
  const sum = (f: (b: BirdRow) => number) => rows.reduce((a, b) => a + f(b), 0);
  const rated = rows.filter((b) => b.rating != null && b.reviews !== 0);
  const read = rows.filter((b) => b.unreplied != null).length, busy = rows.filter((b) => b.todo.length).length;
  // compared only over the businesses that have both windows
  const both = rows.filter((b) => b.now && b.before);
  const change = (k: "views" | "calls") => deltaOf(both.reduce((a, b) => a + b.now![k], 0), both.reduce((a, b) => a + b.before![k], 0));
  const n = (to: number) => <CountUp to={to} separator="," duration={0.9} />;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {google ? <>
        <Stat label="Views on Google" value={n(sum((b) => b.now?.views ?? 0))} delta={change("views")} sub={`in ${days} days`} />
        <Stat label="Calls from Google" value={n(sum((b) => b.now?.calls ?? 0))} delta={change("calls")} sub={`in ${days} days`} />
      </> : <>
        <Stat label="Businesses" value={n(rows.length)} sub={`${rows.filter((b) => b.map).length} with a map scan, ${rows.filter((b) => b.audit).length} audited`} />
        <Stat label="Average rating" value={rated.length ? <CountUp to={Math.round((rated.reduce((a, b) => a + b.rating!, 0) / rated.length) * 10) / 10} duration={0.9} /> : "–"} sub={rated.length ? `across ${rated.length} ${rated.length === 1 ? "business" : "businesses"}` : "No ratings yet"} />
      </>}
      <Stat label="Reviews without a reply" value={read ? n(sum((b) => b.unreplied ?? 0)) : "–"} sub={read ? `in ${read} ${read === 1 ? "business" : "businesses"} with reviews read` : "No reviews read yet"} />
      <Stat label="Need something done" value={n(busy)} sub={busy ? `of ${rows.length} ${rows.length === 1 ? "business" : "businesses"}` : "Nothing waits for you"} />
    </div>
  );
}

/** Google's approval is the admins' job: until it is there, members are not told about it. */
function GoogleNote() {
  return (
    <Notice>
      <span className="font-semibold">Views, calls, website clicks and directions come from Google.</span>{" "}
      {gbpEnabled() ? <>They show up here once a business is connected. <Link href="/gmb/businesses/google" className="font-semibold underline">Connect a Google account</Link></>
        : <>They show up here after Google approves PitchGix for its Business Profile API and you connect the profiles. <Link href="/gmb/businesses/google" className="font-semibold underline">See what is left to do</Link></>}
    </Notice>
  );
}

// ---------- Search Console ----------

/** "Read again" was pressed within the last minute; an old address with the same mark reads the kept numbers. */
const justAsked = (at: number) => Math.abs(Date.now() - at) < 60_000;
const RANGE_LABEL: Record<number, string> = { 3: "3 days", 7: "7 days", 14: "14 days", 28: "28 days", 90: "3 months", 180: "6 months", 365: "12 months" };

async function Console({ u, sp }: { u: CurrentUser; sp: Params }) {
  const today = new Date().toISOString().slice(0, 10);
  const range = rangeOf({ range: one(sp, "range"), from: one(sp, "from"), to: one(sp, "to") }, today);
  const owners = await ownersFor(u, sp.by);
  const all = await listSites(viewAs(u, owners)), { sites, without } = all;
  const by = owners?.param || undefined, custom = !!range.from;

  if (!all.sites.length) {
    const ready = await googleReady();
    return (
      <div className="space-y-5">
      <OwnerFilter owners={owners} path={PATH} params={{ tab: "gsc" }} />
      <Card><EmptyState title={all.without.length ? "No website has Search Console yet" : "Add a website first"}
        description={!ready ? "An admin has to save PitchGix's Google sign-in in Settings first. After that every website can be connected to Search Console, which is free."
          : all.without.length ? "Open a website, connect the Google account that owns it in Search Console, and pick its property. It then shows up here with all the others."
          : "Websites come from Site audit. Add one there and connect Google in the third step."}
        action={<span className="flex flex-wrap justify-center gap-2">
          {!ready && isAdmin(u) && <LinkButton href="/settings">Open Settings</LinkButton>}
          {ready && all.without.slice(0, 5).map((s) => <LinkButton key={s.id} variant="secondary" href={`/gmb/site-audit/${s.id}?tab=settings`}>{s.domain}</LinkButton>)}
          {!all.without.length && <LinkButton href="/gmb/site-audit/new" variant={ready ? "primary" : "secondary"}><Icon name="plus" size={16} /> Add a website</LinkButton>}
        </span>} /></Card>
      </div>
    );
  }
  const asked = Number(one(sp, "fresh"));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label="Days" className="pgx-seg">{RANGES.map((r) => <Link key={r} scroll={false} href={hrefOf({ tab: "gsc", by, range: r === 28 ? undefined : String(r) })} aria-current={!custom && range.days === r ? "true" : undefined}>{RANGE_LABEL[r]}</Link>)}</nav>
        <Form action={PATH} scroll={false} className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <input type="hidden" name="tab" value="gsc" /><OwnerInput owners={owners} />
          <Input type="date" name="from" required key={`f${range.from}`} defaultValue={range.from} max={today} aria-label="From" className="h-8 w-36" /> to
          <Input type="date" name="to" required key={`t${range.to}`} defaultValue={range.to} max={today} aria-label="To" className="h-8 w-36" />
          <button className={buttonClass("secondary", "sm")}>Show dates</button>
        </Form>
      </div>
      <OwnerFilter owners={owners} path={PATH} params={{ tab: "gsc", range: range.days === 28 || custom ? undefined : String(range.days), from: range.from, to: range.to }} />
      {range.error && <Notice tone="amber">{range.error}</Notice>}
      <Suspense key={JSON.stringify([range, by, asked])} fallback={<PanelSkeleton rows={8} />}>
        <SiteNumbers sites={sites} range={range} today={today} fresh={justAsked(asked)} showOwner={!!owners?.all} />
      </Suspense>
      {without.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">Without a Search Console property:
          {without.slice(0, 12).map((s) => <Link key={s.id} href={`/gmb/site-audit/${s.id}?tab=settings`} className={buttonClass("secondary", "sm")}>{s.domain}</Link>)}{without.length > 12 && `and ${without.length - 12} more`}
        </p>
      )}
    </div>
  );
}

async function SiteNumbers({ sites, range, today, fresh, showOwner }: { sites: Awaited<ReturnType<typeof listSites>>["sites"]; range: ReturnType<typeof rangeOf>; today: string; fresh: boolean; showOwner: boolean }) {
  if (!sites.length) return <Card><EmptyState title="No websites here" description="This user has no website with a Search Console property." /></Card>;
  const results = await readSites(sites, range, today, fresh);
  const ok = results.filter((r): r is Extract<SiteResult, { error: "" }> => !!r.data);
  const back = ok.length > 0 && ok.every((r) => r.data.before);
  const now = addUp(ok.map((r) => ({ clicks: r.data.now.clicks, impressions: r.data.now.impressions, position: r.data.now.position ?? 0 })));
  const before = back ? addUp(ok.map((r) => ({ clicks: r.data.before!.clicks, impressions: r.data.before!.impressions, position: r.data.before!.position ?? 0 }))) : null;
  // sites can end a day apart: added up by place in the window, named by the first site's days
  const daily = (k: "clicks" | "impressions") => (ok[0]?.data.daily ?? []).map((d, i) => ({ day: d.day, value: ok.reduce((a, r) => a + (r.data.daily[i]?.[k] ?? 0), 0) }));
  const n = (to: number) => <CountUp to={to} separator="," duration={0.9} />;
  const pct = (r: number) => `${(r * 100).toFixed(1)}%`;
  const against = `the ${range.days} days before`;
  const tile = "rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]";
  const d = before && deltaOf(now.clicks, before.clicks);
  return (
    <div className="space-y-5">
      {ok.length > 0 && <>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(["clicks", "impressions"] as const).map((k) => {
            const c = before && deltaOf(now[k], before[k]);
            return (
              <div key={k} className={tile}>
                <p className="flex items-center gap-1.5 text-sm font-medium text-slate-600"><Icon name={k === "clicks" ? "click" : "eye"} size={16} />{k === "clicks" ? "Clicks" : "Impressions"}</p>
                <p className="mt-1 font-mono text-[1.75rem] font-semibold leading-tight tabular-nums text-slate-900">{n(now[k])}</p>
                <p className="text-xs text-slate-500">{c ? <><span className={c.good ? "font-semibold text-emerald-700 dark:text-emerald-400" : "font-semibold text-red-700 dark:text-red-400"}>{c.up ? "Up" : "Down"} {c.text}</span> against {against}</> : before ? `${before[k].toLocaleString("en-US")} in ${against}` : "Google has no earlier numbers"}</p>
                <Sparkline data={daily(k)} label={k === "clicks" ? "Clicks by day" : "Impressions by day"} className="mt-3" />
              </div>
            );
          })}
          <div className={tile}>
            <p className="flex items-center gap-1.5 text-sm font-medium text-slate-600"><Icon name="target" size={16} />Click rate</p>
            <p className="mt-1 font-mono text-[1.75rem] font-semibold leading-tight tabular-nums text-slate-900">{pct(now.rate)}</p>
            <p className="text-xs text-slate-500">{before ? `${pct(before.rate)} in ${against}` : "Google has no earlier numbers"}</p>
            <p className="mt-3 text-xs leading-5 text-slate-500">How many of the people who saw a result clicked on it.</p>
          </div>
          <div className={tile}>
            <p className="flex items-center gap-1.5 text-sm font-medium text-slate-600"><Icon name="lists" size={16} />Average position</p>
            <p className="mt-1 font-mono text-[1.75rem] font-semibold leading-tight tabular-nums text-slate-900">{now.position ?? "–"}</p>
            <PositionChange now={now.position} before={before?.position} />
            <p className="mt-3 text-xs leading-5 text-slate-500">1 is the top of Google. Pages that are seen more count for more.</p>
          </div>
        </div>
        {before && <p className="text-sm text-slate-700">Clicks {d ? `are ${d.up ? "up" : "down"} ${d.text}` : "are about the same"} across {ok.length === 1 ? ok[0].domain : `${ok.length} websites`}: {now.clicks.toLocaleString("en-US")} against {before.clicks.toLocaleString("en-US")} in {against}.</p>}
      </>}
      <SitesTable sites={results} owners={showOwner} />
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-500"><span>{range.from ? `${dayText(range.from)} to ${dayText(range.to)}. ` : ""}Google publishes these numbers two to three days late{range.from ? "" : ", so the days end on the last one it has filled in"}. PitchGix keeps them for an hour.{sites.length > MOST_SITES && ` Showing the first ${MOST_SITES} of ${sites.length} websites.`}</span><RefreshSites /></p>
    </div>
  );
}

// ---------- alerts ----------

const SHOW = [["", "All"], ["status", "Suspensions and status"], ["drop", "Numbers that fell"]] as const;

async function Alerts({ u, sp }: { u: CurrentUser; sp: Params }) {
  const days = alertDaysOf(one(sp, "days")), kind = SHOW.find(([k]) => k === one(sp, "kind"))?.[0] ?? "";
  const owners = await ownersFor(u, sp.by), a = await listAlerts(viewAs(u, owners), days), now = a.now;
  await nameOwners(owners, [...a.now, ...a.history].map((x) => x.owner));
  const history = a.history.filter((x) => !kind || (x.kind === "drop") === (kind === "drop"));
  const by = owners?.param || undefined, dayParam = days === 180 ? undefined : String(days);
  const name = (id: string | null) => (owners?.all ? <span className="block text-xs font-normal text-slate-500">Added by <UserName id={id} name={owners.nameOf(id)} /></span> : null);

  if (!a.watched && !a.history.length) return (
    <div className="space-y-5">
    <OwnerFilter owners={owners} path={PATH} params={{ tab: "alerts", days: dayParam }} />
    <Card><EmptyState title="No Google profile is being watched yet"
      description={gbpEnabled() ? "Connect the Google account that manages your profiles. PitchGix then looks at each one every hour, and tells you when Google suspends it or when its calls and views fall."
        : `PitchGix will look at every connected profile once an hour, and tell you when Google suspends it or when its calls and views fall. ${isAdmin(u) ? "It starts after Google approves PitchGix for its Business Profile API." : "It is not switched on yet."}`}
      action={(gbpEnabled() || isAdmin(u)) && <LinkButton href="/gmb/businesses/google">{gbpEnabled() ? "Connect a Google account" : "See what is left to do"}</LinkButton>} /></Card>
    </div>
  );
  return (
    <div className="space-y-5">
      <OwnerFilter owners={owners} path={PATH} params={{ tab: "alerts", days: dayParam, kind }} />
      <Card title="Needs a look now" description="Profiles that Google suspended, or that PitchGix can no longer reach.">
        {now.length ? (
          <ul className="divide-y divide-line">
            {now.map((x) => (
              <li key={x.id} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">{x.name}<Badge dot tone={STATUS[x.status].rank === 3 ? "red" : "amber"}>{STATUS[x.status].label}</Badge></p>
                  <p className="mt-0.5 text-sm text-slate-600">{STATUS[x.status].tip}{x.since && ` Since ${dayText(x.since)}.`}</p>{name(x.owner)}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <Link href={`/gmb/businesses/${x.id}`} className={buttonClass("secondary", "sm")}>Open</Link>
                  <InlineAction action={stopWatching} fields={{ id: x.id }} label="Stop watching" confirm={{ title: `Stop watching ${x.name}?`, message: "PitchGix no longer reads this profile on Google. The business and its scans, audits and reviews stay. You can add the profile back on Business accounts.", confirmLabel: "Stop watching", tone: "danger" }} />
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="flex items-center gap-2 text-sm text-slate-700"><Icon name="check" size={16} className="text-emerald-600" />{a.watched ? `All ${a.watched === 1 ? "is well with the profile" : `${a.watched} profiles are fine`} PitchGix watches.` : "No profile is being watched now."}</p>}
      </Card>
      <section aria-label="What happened" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">What happened in the last {days} days</h2>
          <div className="flex flex-wrap gap-2">
            <nav aria-label="Kind" className="pgx-seg">{SHOW.map(([k, label]) => <Link key={k || "all"} scroll={false} href={hrefOf({ tab: "alerts", by, days: dayParam, kind: k })} aria-current={k === kind ? "true" : undefined}>{label}</Link>)}</nav>
            <DaysSwitch days={days} params={{ tab: "alerts", by, kind }} windows={ALERT_WINDOWS} usual={180} />
          </div>
        </div>
        <Card padded={false}>
          {history.length ? (
            <Table>
              <thead><tr><Th>Date</Th><Th>Business</Th><Th>What happened</Th></tr></thead>
              <tbody>{history.map((x) => (
                <tr key={x.id}>
                  <Td className="whitespace-nowrap align-top">{dayText(x.at)}</Td>
                  <Td className="min-w-32 align-top font-medium"><Link href={`/gmb/businesses/${x.clientId}`} className="text-slate-900 hover:text-brand-700">{x.name}</Link>{name(x.owner)}</Td>
                  <Td className="min-w-56 align-top"><Badge dot tone={x.kind === "back" ? "green" : x.kind === "suspended" ? "red" : "amber"}>{x.title}</Badge><p className="mt-1 text-sm text-slate-600">{x.detail}</p></Td>
                </tr>
              ))}</tbody>
            </Table>
          ) : <EmptyState title="Nothing happened" description="No suspension, no lost profile and no big fall in these days." />}
        </Card>
        <p className="text-xs text-slate-500">PitchGix looks at each profile every hour and reads its numbers twice a day. A fall counts from 30%, the last 7 days against the average week of the 4 weeks before. Small numbers are left out.</p>
      </section>
    </div>
  );
}

// ---------- the page ----------

async function Body({ searchParams }: { searchParams: Promise<Params> }) {
  const u = await requireAnyTool(BUSINESS_TOOLS);
  const sp = await searchParams, sites = u.tools.includes("gmb_site_audit");
  const tabs = [["", "Businesses"], ...(sites ? [["gsc", "Search Console"]] : []), ["alerts", "Google alerts"]] as [string, string][];
  const tab = tabs.find(([k]) => k === one(sp, "tab"))?.[0] ?? "";
  return (
    <div className="space-y-5">
      <nav aria-label="Birdeye view" className="pgx-seg">{tabs.map(([k, label]) => <Link key={k || "gbp"} href={hrefOf({ tab: k })} aria-current={k === tab ? "page" : undefined}>{label}</Link>)}</nav>
      <Suspense key={tab} fallback={<PanelSkeleton rows={9} />}>
        {tab === "gsc" ? <Console u={u} sp={sp} /> : tab === "alerts" ? <Alerts u={u} sp={sp} /> : <Businesses u={u} sp={sp} />}
      </Suspense>
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/birdeye">) {
  return (
    <>
      <PageHeader eyebrow="Businesses" title={<>Birdeye <BrandGradient>view</BrandGradient></>} description="Every business side by side, so you see at once which one needs you." />
      <Suspense fallback={<PanelSkeleton rows={9} />}><Body searchParams={searchParams} /></Suspense>
    </>
  );
}
