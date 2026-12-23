// Map rank grid scans: the user's own scans (an admin: everyone's), and the ones that run on a schedule.
import Form from "next/form";
import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import type { Viewer } from "@/lib/scope";
import { byOwner, ownersOf, type Owners } from "@/lib/owners";
import { OwnerCell, OwnerFilter, OwnerInput } from "@/components/owner";
import { gridLabel } from "@/lib/gmb/grid/geo";
import { describe } from "@/lib/gmb/grid/schedule";
import { bandColor } from "@/lib/gmb/grid/stats";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { InlineAction } from "@/components/forms";
import { Badge, Card, EmptyState, Input, LinkButton, Notice, PageHeader, PanelSkeleton, Table, Td, Th, buttonClass, cx, fmtDate } from "@/components/ui";
import { Icon } from "@/components/icons";
import { CreditsLine } from "./credits-line";
import { deleteAction, rerunAction, scheduleAction } from "./actions";

export const metadata = { title: "Map rank grid scan" };
// "Run again" and "Run now" only start a scan here; the report page does the searching
type Search = Promise<Record<string, string | string[] | undefined>>;
const LIMIT = 200;

const Keywords = ({ list }: { list: string[] }) => (
  <span className="flex flex-wrap gap-1">{list.map((k) => <span key={k} className="rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-700">{k}</span>)}</span>
);

async function Body({ searchParams }: { searchParams: Search }) {
  const u = await requireTool("gmb_grid_scan");
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim().slice(0, 100), scheduled = sp.tab === "scheduled";
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const match = <C extends typeof t.gridScans.config | typeof t.gridSchedules.config>(config: C) =>
    q ? sql`(${config}->'business'->>'name' ILIKE ${like} OR (${config}->'keywords')::text ILIKE ${like})` : undefined;

  const owners = scheduled ? await ownersOf(u, sp.by, t.gridSchedules, t.gridSchedules.createdBy) : await ownersOf(u, sp.by, t.gridScans, t.gridScans.createdBy);
  // the other tab keeps the picked user (it shows everyone when that user has nothing there)
  const by = owners?.param ? `by=${owners.param}` : "";
  const [[scans], [plans]] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int`, done: sql<number>`(count(*) filter (where ${t.gridScans.status} = 'done'))::int` }).from(t.gridScans).where(byOwner(u, owners, t.gridScans.createdBy)),
    db.select({ n: sql<number>`count(*)::int` }).from(t.gridSchedules).where(byOwner(u, owners, t.gridSchedules.createdBy)),
  ]);
  const tab = (href: string, on: boolean, label: string, n: number) => (
    <Link href={href} aria-current={on ? "page" : undefined} className={cx("-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium", on ? "border-brand-600 text-brand-700" : "border-transparent text-slate-600 hover:text-slate-900")}>{label} <span className="tabular-nums text-slate-500">{n}</span></Link>
  );

  return (
    <div className="space-y-4">
      <CreditsLine />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line">
        <nav aria-label="Scans" className="flex">{tab(`/gmb/grid-scan${by && `?${by}`}`, !scheduled, "Scans", scans.n)}{tab(`/gmb/grid-scan?tab=scheduled${by && `&${by}`}`, scheduled, "Scheduled", plans.n)}</nav>
        <Form action="/gmb/grid-scan" className="flex flex-wrap items-center gap-2 pb-2" role="search">
          {scheduled && <input type="hidden" name="tab" value="scheduled" />}
          <OwnerInput owners={owners} />
          <Input name="q" type="search" defaultValue={q} key={q} placeholder="Business or keyword" aria-label="Search by business or keyword" className="w-56 min-w-0" />
          <button className={buttonClass("secondary")}>Search</button>
          {!scheduled && <span className="whitespace-nowrap text-xs text-slate-500">{scans.done} finished</span>}
        </Form>
      </div>
      <OwnerFilter owners={owners} path="/gmb/grid-scan" params={{ tab: scheduled ? "scheduled" : undefined, q }} label={scheduled ? "Scheduled by" : "Run by"} />
      {scheduled ? <Schedules where={match(t.gridSchedules.config)} q={q} viewer={u} owners={owners} /> : <Scans where={match(t.gridScans.config)} q={q} viewer={u} owners={owners} />}
    </div>
  );
}

async function Scans({ where, q, viewer, owners }: { where: ReturnType<typeof sql> | undefined; q: string; viewer: Viewer; owners: Owners | null }) {
  const rows = await db.select({ id: t.gridScans.id, config: t.gridScans.config, status: t.gridScans.status, at: t.gridScans.createdAt, shared: sql<boolean>`${t.gridScans.shareToken} is not null`, scheduleId: t.gridScans.scheduleId, ownerId: t.gridScans.createdBy })
    .from(t.gridScans).where(and(where, byOwner(viewer, owners, t.gridScans.createdBy))).orderBy(desc(t.gridScans.createdAt)).limit(LIMIT);
  if (!rows.length) {
    return <Card>{q ? <EmptyState title={`No scan matches “${q}”`} description="Search by the business name or by a keyword." />
      : owners?.by ? <EmptyState title="No scans here" description="This user has not run a scan." />
      : <EmptyState title="No scans yet" description="Pick a business and a keyword, and see its Google Maps rank from every point around it." action={<LinkButton href="/gmb/grid-scan/new">New scan</LinkButton>} />}</Card>;
  }
  const results = await db.select({ scanId: t.gridResults.scanId, avg: t.gridResults.avgRank, done: t.gridResults.done }).from(t.gridResults).where(inArray(t.gridResults.scanId, rows.map((r) => r.id)));
  return (
    <Card padded={false}>
      <Table>
        <thead><tr><Th className="text-right">Average rank</Th><Th>Business</Th><Th>Keywords</Th><Th>Grid</Th><Th>Status</Th><Th>Date</Th>{owners && <Th>Run by</Th>}<Th><span className="sr-only">Actions</span></Th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const mine = results.filter((x) => x.scanId === r.id), avgs = mine.flatMap((x) => (x.avg != null ? [x.avg] : []));
            const avg = avgs.length ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 10) / 10 : null;
            const total = r.config.points.length * r.config.keywords.length, done = mine.reduce((a, x) => a + x.done, 0);
            return (
              <tr key={r.id} className="hover:bg-surface-2">
                <Td className="text-right"><span className="inline-flex items-center gap-2 font-semibold tabular-nums text-slate-900">{avg != null && <span className="size-2.5 rounded-full" style={{ background: bandColor(Math.round(avg)).fill }} aria-hidden />}{avg == null ? "–" : avg > 20.5 ? "20+" : avg}</span></Td>
                <Td><Link href={`/gmb/grid-scan/${r.id}`} className="flex items-center gap-3 font-medium text-slate-900 hover:text-brand-700"><BizPhoto name={r.config.business.name} photo={r.config.business.photo} size={32} />{r.config.business.name}</Link></Td>
                <Td className="min-w-48"><Keywords list={r.config.keywords} /></Td>
                <Td className="whitespace-nowrap text-xs">{gridLabel(r.config)}</Td>
                <Td><span className="flex flex-wrap gap-1">{r.status === "done" ? <Badge tone="green" dot>Finished</Badge> : <Badge tone="amber" dot>{Math.floor((done / total) * 100)}%</Badge>}{r.scheduleId && <Badge>Scheduled</Badge>}{r.shared && <Badge tone="blue">Shared</Badge>}</span></Td>
                <Td className="whitespace-nowrap">{fmtDate(r.at, "Asia/Kolkata")}</Td>
                <OwnerCell owners={owners} id={r.ownerId} />
                <Td><span className="flex justify-end gap-2">
                  <InlineAction action={rerunAction} fields={{ id: r.id }} label="Run again" pendingText="Starting…"
                    confirm={{ title: "Run the same grid again?", message: `A new scan of ${r.config.business.name} with the same points and keywords. It uses ${total} grid credits.`, confirmLabel: "Run again" }} />
                  <InlineAction action={deleteAction} fields={{ id: r.id }} label="Delete" variant="danger"
                    confirm={{ title: "Delete this scan?", message: `The scan of ${r.config.business.name} and its client link are deleted. This cannot be undone.`, confirmLabel: "Delete scan", tone: "danger" }} />
                </span></Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      {rows.length === LIMIT && <p className="px-4 py-3 text-xs text-slate-500">The newest {LIMIT} are shown. Search to find older ones.</p>}
    </Card>
  );
}

async function Schedules({ where, q, viewer, owners }: { where: ReturnType<typeof sql> | undefined; q: string; viewer: Viewer; owners: Owners | null }) {
  const last = db.selectDistinctOn([t.gridScans.scheduleId], { scheduleId: t.gridScans.scheduleId, id: t.gridScans.id.getSQL().mapWith(String).as("last_id") })
    .from(t.gridScans).where(sql`${t.gridScans.scheduleId} is not null`).orderBy(t.gridScans.scheduleId, desc(t.gridScans.createdAt)).as("last");
  const rows = await db.select({ s: t.gridSchedules, lastId: last.id }).from(t.gridSchedules)
    .leftJoin(last, eq(last.scheduleId, t.gridSchedules.id))
    .where(and(where, byOwner(viewer, owners, t.gridSchedules.createdBy))).orderBy(desc(t.gridSchedules.active), t.gridSchedules.nextRunAt).limit(LIMIT);
  if (!rows.length) {
    return <Card>{q ? <EmptyState title={`No schedule matches “${q}”`} /> : owners?.by ? <EmptyState title="Nothing is scheduled by this user" /> : <EmptyState title="Nothing is scheduled" description="Open a finished scan and press Schedule, or choose “On a schedule” when you make a new scan." />}</Card>;
  }
  return (
    <Card padded={false}>
      <Table>
        <thead><tr><Th>Business</Th><Th>Keywords</Th><Th>Runs</Th><Th>Next run</Th><Th>Last scan</Th>{owners && <Th>Scheduled by</Th>}<Th><span className="sr-only">Actions</span></Th></tr></thead>
        <tbody>
          {rows.map(({ s, lastId }) => (
            <tr key={s.id} className="hover:bg-surface-2">
              <Td><span className="font-medium text-slate-900">{s.config.business.name}</span><span className="block text-xs text-slate-500">{gridLabel(s.config)}</span></Td>
              <Td className="min-w-48"><Keywords list={s.config.keywords} /></Td>
              <Td>{describe(s.rule)}{s.emailMe && <span className="block text-xs text-slate-500">Email when finished</span>}</Td>
              <Td className="whitespace-nowrap">{s.active ? fmtDate(s.nextRunAt, s.rule.timezone) : <Badge tone="amber">Paused</Badge>}{s.lastError && <span className="mt-1 block max-w-64 whitespace-normal text-xs text-red-700">{s.lastError}</span>}</Td>
              <Td className="whitespace-nowrap">{lastId ? <Link href={`/gmb/grid-scan/${lastId}`} className="font-medium text-brand-700 hover:underline">{fmtDate(s.lastRunAt, s.rule.timezone)}</Link> : "Not yet"}</Td>
              <OwnerCell owners={owners} id={s.createdBy} />
              <Td><span className="flex justify-end gap-2">
                <InlineAction action={scheduleAction} fields={{ id: s.id, op: "run" }} label="Run now" pendingText="Starting…" />
                <InlineAction action={scheduleAction} fields={{ id: s.id, op: s.active ? "pause" : "resume" }} label={s.active ? "Pause" : "Resume"} />
                <InlineAction action={scheduleAction} fields={{ id: s.id, op: "delete" }} label="Delete" variant="danger"
                  confirm={{ title: "Delete this schedule?", message: `${s.config.business.name} is no longer scanned by itself. Finished scans are kept.`, confirmLabel: "Delete schedule", tone: "danger" }} />
              </span></Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/grid-scan">) {
  return (
    <>
      <PageHeader eyebrow="GMB Tools" title="Map rank grid scan" description="See where a business ranks on Google Maps from every point around it."
        actions={<LinkButton href="/gmb/grid-scan/new"><Icon name="plus" size={16} /> New scan</LinkButton>} />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body searchParams={searchParams} /></Suspense>
      <noscript><Notice>Turn on JavaScript to run a scan.</Notice></noscript>
    </>
  );
}
