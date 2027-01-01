// The audit widget: the user's forms, and every request that came through them.
import { Suspense } from "react";
import Link from "next/link";
import { and, count, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool, type CurrentUser } from "@/lib/auth";
import { byOwner, nameOwners, ownersFor } from "@/lib/owners";
import { emptyFor } from "@/components/list-bar";
import { AddedBy, OwnerCell, OwnerFilter } from "@/components/owner";
import { InlineAction } from "@/components/forms";
import { Badge, EmptyState, PageHeader, PanelSkeleton, Table, Td, Th } from "@/components/ui";
import { BrandGradient, GlowCard } from "@/components/premium";
import { Icon } from "@/components/icons";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { dayText } from "@/components/gmb/business-parts";
import { gradeOf } from "@/lib/gmb/deep/analysis";
import { MODES, REASONS, STAGES, WIDGET_GOALS, areaLabel } from "@/lib/gmb/widget/types";
import { deleteLead, deleteWidget, rejectLead, runFullAudit, sendFreeReport, sendLeadReport, toggleWidget } from "./actions";

export const metadata = { title: "Audit widget" };

const TOOL = "gmb_audit_widget";
type Search = Promise<Record<string, string | string[] | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const btn = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-medium text-slate-700 hover:border-brand-400";

/** The admin's choice; a link to another user's form opens that user's requests. */
async function choice(u: CurrentUser, sp: Awaited<Search>) {
  const id = !sp.by && u.role === "admin" && typeof sp.widget === "string" && UUID.test(sp.widget) ? sp.widget : null;
  const owner = id ? (await db.select({ id: t.auditWidgets.ownerId }).from(t.auditWidgets).where(eq(t.auditWidgets.id, id)))[0]?.id : null;
  return ownersFor(u, sp.by ?? owner);
}

async function Widgets({ searchParams }: { searchParams: Search }) {
  const u = await requireTool(TOOL);
  const owners = await choice(u, await searchParams);
  const widgets = await db.select().from(t.auditWidgets).where(byOwner(u, owners, t.auditWidgets.ownerId)).orderBy(desc(t.auditWidgets.createdAt)).limit(50);
  await nameOwners(owners, widgets.map((w) => w.ownerId));
  if (!widgets.length && !owners?.other) return (
    <div className="space-y-5">
    <OwnerFilter owners={owners} path="/gmb/audit-widget" />
    <GlowCard>
      <EmptyState title="No audit forms yet" description="Make a form, paste its code on your website, and every visitor who asks for a free audit becomes a request here."
        action={<Link href="/gmb/audit-widget/new" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-btn px-3.5 text-sm font-semibold text-btn-fg hover:bg-btn-hover"><Icon name="plus" size={15} /> New form</Link>} />
    </GlowCard>
    </div>
  );
  const ids = widgets.map((w) => w.id);
  const live = and(inArray(t.auditRequests.widgetId, ids), ne(t.auditRequests.stage, "blocked"));
  const [all, today] = await Promise.all([
    db.select({ id: t.auditRequests.widgetId, n: count() }).from(t.auditRequests).where(live).groupBy(t.auditRequests.widgetId),
    db.select({ id: t.auditRequests.widgetId, n: count() }).from(t.auditRequests).where(and(live, gte(t.auditRequests.createdAt, sql`now() - interval '1 day'`))).groupBy(t.auditRequests.widgetId),
  ]);
  const total = new Map(all.map((r) => [r.id, r.n])), day = new Map(today.map((r) => [r.id, r.n]));
  const cards = (list: typeof widgets) => (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {list.map((w) => (
        <li key={w.id}>
          <GlowCard className="flex h-full flex-col gap-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/gmb/audit-widget/${w.id}`} className="block truncate font-semibold text-slate-900 hover:text-brand-700">{w.name}</Link>
                <p className="text-xs text-slate-500">{MODES.find((m) => m.id === w.approvalMode)?.label}</p>
              </div>
              {w.active ? <Badge tone="green" dot>Live</Badge> : <Badge tone="gray" dot>Off</Badge>}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-xl border border-line bg-surface-2 px-3 py-2"><dt className="text-xs text-slate-500">Requests</dt><dd className="font-semibold tabular-nums text-slate-900">{total.get(w.id) ?? 0}</dd></div>
              <div className="rounded-xl border border-line bg-surface-2 px-3 py-2"><dt className="text-xs text-slate-500">Today</dt><dd className="font-semibold tabular-nums text-slate-900">{day.get(w.id) ?? 0} of {w.dailyLimit}</dd></div>
            </dl>
            <p className="flex flex-wrap gap-1.5 text-xs">
              <Badge tone={w.autoSendReport ? "green" : "gray"}>{w.autoSendReport ? "Sends reports on its own" : "You send each report"}</Badge>
              <Badge tone={w.notifyOwner ? "blue" : "gray"}>{w.notifyOwner ? "Emails you each request" : "No request emails"}</Badge>
              {!w.mailboxId && <Badge tone="amber">No mailbox picked</Badge>}
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-1.5">
              <Link href={`/gmb/audit-widget/${w.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-btn px-3 text-xs font-semibold text-btn-fg hover:bg-btn-hover"><Icon name="settings" size={14} /> Settings</Link>
              <a href={`/embed/audit/${w.publicKey}?preview=1`} target="_blank" rel="noopener" className={btn}>Preview</a>
              <InlineAction action={toggleWidget} fields={{ id: w.id }} label={w.active ? "Switch off" : "Switch on"} />
              <InlineAction action={deleteWidget} fields={{ id: w.id }} label="Delete" variant="ghost"
                confirm={{ title: `Delete “${w.name}”?`, message: "The form stops working on every website, and its requests are deleted. The businesses and their audits stay.", confirmLabel: "Delete", tone: "danger" }} />
            </div>
            <AddedBy owners={owners} id={w.ownerId} end={dayText(w.createdAt)} />
          </GlowCard>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="space-y-5">
      <OwnerFilter owners={owners} path="/gmb/audit-widget" />
      {widgets.length ? cards(widgets)
        : <GlowCard><EmptyState title="No audit forms here" {...emptyFor(owners, "", "forms")} /></GlowCard>}
    </div>
  );
}

async function Leads({ searchParams }: { searchParams: Search }) {
  const u = await requireTool(TOOL);
  const sp = await searchParams;
  const pick = typeof sp.widget === "string" && UUID.test(sp.widget) ? sp.widget : null;
  const owners = await choice(u, sp);
  const by = owners?.param ?? "";
  const widgets = await db.select({ id: t.auditWidgets.id, name: t.auditWidgets.name, autoSend: t.auditWidgets.autoSendReport, mailbox: t.auditWidgets.mailboxId })
    .from(t.auditWidgets).where(byOwner(u, owners, t.auditWidgets.ownerId)).orderBy(desc(t.auditWidgets.createdAt)).limit(50);
  const byId = new Map(widgets.map((w) => [w.id, w]));
  const rows = await db.select().from(t.auditRequests)
    .where(and(byOwner(u, owners, t.auditRequests.ownerId), pick ? eq(t.auditRequests.widgetId, pick) : undefined))
    .orderBy(desc(t.auditRequests.createdAt)).limit(200);
  await nameOwners(owners, rows.map((r) => r.ownerId));
  // in everyone's view a request can belong to a form that is not among the newest
  const rest = [...new Set(rows.map((r) => r.widgetId))].filter((id) => !byId.has(id));
  if (rest.length) for (const w of await db.select({ id: t.auditWidgets.id, name: t.auditWidgets.name, autoSend: t.auditWidgets.autoSendReport, mailbox: t.auditWidgets.mailboxId }).from(t.auditWidgets).where(inArray(t.auditWidgets.id, rest))) byId.set(w.id, w);
  const audits = u.tools.includes("gmb_audit"), deep = u.tools.includes("gmb_deep_audit");
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-medium ${on ? "border-brand-500 bg-brand-50 text-brand-700" : "border-line text-slate-600 hover:border-brand-400"}`;
  return (
    <section className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Audit requests</h2>
        {widgets.length > 1 && !owners?.all && (
          <nav aria-label="Filter by form" className="flex flex-wrap gap-1.5">
            <Link href={`/gmb/audit-widget${by && `?by=${by}`}`} className={chip(!pick)}>All forms</Link>
            {widgets.map((w) => <Link key={w.id} href={`/gmb/audit-widget?widget=${w.id}${by && `&by=${by}`}`} className={chip(pick === w.id)}>{w.name}</Link>)}
          </nav>
        )}
      </div>
      {!rows.length ? (
        <GlowCard><EmptyState title="No requests yet" description="When a visitor asks for an audit on your website, the person, the business and what they asked for show here. The bell tells you too, unless you turned audit requests off in your profile." /></GlowCard>
      ) : (
        <GlowCard className="overflow-hidden">
          <Table>
            <thead><tr><Th>Person</Th><Th>Business and request</Th><Th>Score</Th><Th>Status</Th><Th>Where from</Th>{owners?.all && <Th>Form of</Th>}<Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const w = byId.get(r.widgetId);
                const key = r.stage === "ready" && w && !w.autoSend ? "toSend" : r.stage;
                const s = STAGES[key];
                const o = r.options, beat = o.competitors.find((c) => c.placeId === o.beat);
                const report = r.tier === "full" && r.deepId ? (deep ? `/gmb/deep-audit/${r.deepId}` : null) : r.auditId && audits ? `/gmb/audit/report/${r.auditId}` : null;
                const done = r.stage === "ready" || r.stage === "delivered";
                const canRun = r.stage !== "blocked" && r.stage !== "running" && !(r.tier === "full" && done);
                return (
                  <tr key={r.id} className="align-top">
                    <Td className="align-top">
                      <div className="w-36">
                        <p className="font-medium text-slate-900">{r.name}</p>
                        <a href={`mailto:${r.email}`} className="block truncate text-xs text-brand-700 hover:underline" title={r.email}>{r.email}</a>
                        {r.phone && <a href={`tel:${r.phone}`} className="block text-xs text-slate-600 hover:underline">{r.phone}</a>}
                      </div>
                    </Td>
                    <Td className="align-top">
                      <div className="flex min-w-60 items-start gap-3">
                        <div className="min-w-0 flex-1 text-xs leading-5 text-slate-600">
                          <div className="flex items-center gap-2">
                            <BizPhoto name={r.business.name} photo={r.business.photo} size={36} />
                            <div className="flex flex-wrap items-baseline gap-x-2">
                              <p className="line-clamp-2 text-sm font-semibold text-slate-900">{r.business.name}</p>
                              {r.business.website && <a href={r.business.website} target="_blank" rel="noopener noreferrer" className="shrink-0 text-[0.6875rem] text-brand-700 hover:underline">{r.business.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a>}
                            </div>
                          </div>
                          {r.business.address && <p className="line-clamp-2 text-slate-500" title={r.business.address}>{r.business.address}</p>}
                          <div className="mt-2 flex flex-wrap items-center gap-1">
                            {o.keywords.map((k) => <span key={k} className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[0.6875rem] font-medium text-slate-700">{k}</span>)}
                            <span className="px-1 text-[0.6875rem] text-slate-500">{areaLabel(o.unit, o.spacingKm)} · {WIDGET_GOALS.find((g) => g.id === o.goal)?.label}</span>
                          </div>
                          {o.competitors.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              <span className="text-[0.6875rem] text-slate-500">vs</span>
                              {o.competitors.map((c) => (
                                <span key={c.placeId} className={"pgx-label inline-flex max-w-48 items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[0.6875rem] " + (c.placeId === beat?.placeId ? "bg-amber-50 font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" : "bg-surface-2 text-slate-700")}>
                                  <span className="truncate">{c.name}</span>{c.placeId === beat?.placeId && <span className="shrink-0 text-[0.625rem] font-semibold uppercase">to beat</span>}
                                </span>
                              ))}
                            </div>
                          )}
                          {o.notes && <p className="mt-1.5 rounded-lg border border-line bg-surface-2 px-2 py-1 text-slate-700">“{o.notes}”</p>}
                        </div>
                      </div>
                    </Td>
                    <Td className="align-top">
                      <ScoreCell r={r} />
                    </Td>
                    <Td className="align-top">
                      <div className="w-40">
                        <Badge tone={s.tone} dot title={s.hint}>{s.label}</Badge>
                        <p className="mt-1.5 text-xs leading-5 text-slate-500">{REASONS[r.reason] ?? s.hint}</p>
                        {r.error && <p className="mt-1 text-xs text-red-600">{r.error}</p>}
                      </div>
                    </Td>
                    <Td className="align-top">
                      <div className="w-32 text-xs leading-5">
                        <p className="font-medium text-slate-700">{w?.name ?? "Deleted form"}</p>
                        <p className="text-slate-500">{dayText(r.createdAt)}</p>
                        {r.referrer && <a href={r.referrer} target="_blank" rel="noopener noreferrer" className="block truncate text-brand-700 hover:underline" title={r.referrer}>{r.referrer.replace(/^https?:\/\/(www\.)?/, "")}</a>}
                      </div>
                    </Td>
                    <OwnerCell owners={owners} id={r.ownerId} className="align-top" />
                    <Td className="align-top">
                      <div className="ml-auto grid w-36 gap-1.5 [&>a]:w-full [&>form]:w-full [&_button]:w-full">
                        {report && done && <Link href={report} className={btn + " justify-center"}>Open report</Link>}
                        {done && w?.mailbox && <InlineAction action={sendLeadReport} fields={{ id: r.id }} label={r.stage === "delivered" ? "Send again" : "Send the report"} variant={r.stage === "delivered" ? "secondary" : "primary"} />}
                        {canRun && deep && (
                          <InlineAction action={runFullAudit} fields={{ id: r.id }} label={r.stage === "pending" || r.stage === "queued" ? "Approve" : r.stage === "failed" ? "Retry" : "Run the full audit"} variant={r.stage === "pending" ? "primary" : "secondary"}
                            confirm={{ title: `Run the full audit of ${r.business.name}?`, message: `It maps ${o.keywords.length * 49} points (49 for each search) and uses that many grid credits and one audit credit. The report is emailed to ${r.email} when it is done${w?.autoSend ? "" : ", once you press Send the report"}.`, confirmLabel: "Run it" }} />
                        )}
                        {["pending", "queued", "rejected"].includes(r.stage) && w?.mailbox && <InlineAction action={sendFreeReport} fields={{ id: r.id }} label="Send the free report" variant="secondary"
                          confirm={{ title: `Send ${r.business.name} the free report?`, message: `The free report (profile, website, speed and the rank of their competitors at their address) is emailed to ${r.email}. No credits are used.`, confirmLabel: "Send it" }} />}
                        {(r.stage === "pending" || r.stage === "queued") && <InlineAction action={rejectLead} fields={{ id: r.id }} label="Reject" />}
                        <InlineAction action={deleteLead} fields={{ id: r.id }} label="Delete"
                          confirm={{ title: "Delete this request?", message: "The request is removed from this list. The business and its audits stay.", confirmLabel: "Delete", tone: "danger" }} />
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </GlowCard>
      )}
    </section>
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/audit-widget">) {
  return (
    <div>
      <PageHeader eyebrow="GBP Audits" title={<>Audit <BrandGradient>widget</BrandGradient></>}
        description="A free audit form for your website. Visitors pick their business, search terms, area and competitors; you get the request, and they get the report by email."
        actions={<Link href="/gmb/audit-widget/new" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-btn px-3.5 text-sm font-semibold text-btn-fg hover:bg-btn-hover"><Icon name="plus" size={15} /> New form</Link>} />
      <Suspense fallback={<PanelSkeleton rows={4} />}><Widgets searchParams={searchParams} /></Suspense>
      <Suspense fallback={<PanelSkeleton rows={6} />}><Leads searchParams={searchParams} /></Suspense>
    </div>
  );
}

/** One clear score: the full audit's when there is one, else the free or quick score, with the grade in colour. */
function ScoreCell({ r }: { r: { score: number | null; auditScore: number | null; tier: string; stage: string; auditId: string | null } }) {
  const waiting = ["pending", "queued", "rejected"].includes(r.stage);
  const main = r.tier === "full" && r.auditScore != null ? r.auditScore : r.score;
  const label = r.tier === "full" ? "Full audit" : waiting ? "Quick score" : "Free report";
  if (main == null) {
    return <p className="text-xs text-slate-500">{r.auditId && (waiting || r.stage === "running") ? "Scoring…" : "–"}<span className="block text-[0.6875rem]">{label}</span></p>;
  }
  const g = gradeOf(main);
  const tone = main >= 80 ? "text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-500/10 dark:border-emerald-500/30"
    : main >= 60 ? "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-500/10 dark:border-amber-500/30"
    : "text-red-700 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-500/10 dark:border-red-500/30";
  return (
    <div className="w-24">
      <div className="flex items-center gap-1.5">
        <span className="text-2xl font-semibold leading-none tabular-nums text-slate-900">{main}</span>
        <span className={"rounded-md border px-1.5 py-0.5 text-xs font-semibold leading-none " + tone}>{g}</span>
      </div>
      <p className="mt-1 text-[0.6875rem] leading-4 text-slate-500">{label}</p>
      {r.tier === "full" && r.auditScore != null && r.score != null && <p className="text-[0.6875rem] leading-4 text-slate-500">Profile alone {r.score}</p>}
    </div>
  );
}
