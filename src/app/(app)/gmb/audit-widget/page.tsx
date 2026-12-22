// The audit widget: the user's forms, and every request that came through them.
import { Suspense } from "react";
import Link from "next/link";
import { and, count, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned } from "@/lib/scope";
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

async function Widgets() {
  const u = await requireTool(TOOL);
  const widgets = await db.select().from(t.auditWidgets).where(owned(u, t.auditWidgets.ownerId)).orderBy(desc(t.auditWidgets.createdAt)).limit(50);
  if (!widgets.length) return (
    <GlowCard>
      <EmptyState title="No audit forms yet" description="Make a form, paste its code on your website, and every visitor who asks for a free audit becomes a request here."
        action={<Link href="/gmb/audit-widget/new" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-btn px-3.5 text-sm font-semibold text-white hover:bg-btn-hover"><Icon name="plus" size={15} /> New form</Link>} />
    </GlowCard>
  );
  const ids = widgets.map((w) => w.id);
  const live = and(inArray(t.auditRequests.widgetId, ids), ne(t.auditRequests.stage, "blocked"));
  const [all, today] = await Promise.all([
    db.select({ id: t.auditRequests.widgetId, n: count() }).from(t.auditRequests).where(live).groupBy(t.auditRequests.widgetId),
    db.select({ id: t.auditRequests.widgetId, n: count() }).from(t.auditRequests).where(and(live, gte(t.auditRequests.createdAt, sql`now() - interval '1 day'`))).groupBy(t.auditRequests.widgetId),
  ]);
  const total = new Map(all.map((r) => [r.id, r.n])), day = new Map(today.map((r) => [r.id, r.n]));
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {widgets.map((w) => (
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
              <Link href={`/gmb/audit-widget/${w.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-btn px-3 text-xs font-semibold text-white hover:bg-btn-hover"><Icon name="settings" size={14} /> Settings</Link>
              <a href={`/embed/audit/${w.publicKey}?preview=1`} target="_blank" rel="noopener" className={btn}>Preview</a>
              <InlineAction action={toggleWidget} fields={{ id: w.id }} label={w.active ? "Switch off" : "Switch on"} />
              <InlineAction action={deleteWidget} fields={{ id: w.id }} label="Delete" variant="ghost"
                confirm={{ title: `Delete “${w.name}”?`, message: "The form stops working on every website, and its requests are deleted. The businesses and their audits stay.", confirmLabel: "Delete", tone: "danger" }} />
            </div>
          </GlowCard>
        </li>
      ))}
    </ul>
  );
}

async function Leads({ searchParams }: { searchParams: Search }) {
  const u = await requireTool(TOOL);
  const sp = await searchParams;
  const pick = typeof sp.widget === "string" && UUID.test(sp.widget) ? sp.widget : null;
  const widgets = await db.select({ id: t.auditWidgets.id, name: t.auditWidgets.name, autoSend: t.auditWidgets.autoSendReport, mailbox: t.auditWidgets.mailboxId })
    .from(t.auditWidgets).where(owned(u, t.auditWidgets.ownerId)).orderBy(t.auditWidgets.name);
  const byId = new Map(widgets.map((w) => [w.id, w]));
  const rows = await db.select().from(t.auditRequests)
    .where(and(owned(u, t.auditRequests.ownerId), pick ? eq(t.auditRequests.widgetId, pick) : undefined))
    .orderBy(desc(t.auditRequests.createdAt)).limit(200);
  const audits = u.tools.includes("gmb_audit"), deep = u.tools.includes("gmb_deep_audit");
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-medium ${on ? "border-brand-500 bg-brand-50 text-brand-700" : "border-line text-slate-600 hover:border-brand-400"}`;
  return (
    <section className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Audit requests</h2>
        {widgets.length > 1 && (
          <nav aria-label="Filter by form" className="flex flex-wrap gap-1.5">
            <Link href="/gmb/audit-widget" className={chip(!pick)}>All forms</Link>
            {widgets.map((w) => <Link key={w.id} href={`/gmb/audit-widget?widget=${w.id}`} className={chip(pick === w.id)}>{w.name}</Link>)}
          </nav>
        )}
      </div>
      {!rows.length ? (
        <GlowCard><EmptyState title="No requests yet" description="When a visitor asks for an audit on your website, the person, the business and what they asked for show here, and you get a notification." /></GlowCard>
      ) : (
        <GlowCard className="overflow-hidden">
          <Table>
            <thead><tr><Th>Person</Th><Th>Business and request</Th><Th>Score</Th><Th>Status</Th><Th>Where from</Th><Th className="text-right">Actions</Th></tr></thead>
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
                    <Td>
                      <p className="font-medium text-slate-900">{r.name}</p>
                      <a href={`mailto:${r.email}`} className="text-xs text-brand-700 hover:underline">{r.email}</a>
                      {r.phone && <p className="text-xs text-slate-500">{r.phone}</p>}
                    </Td>
                    <Td>
                      <div className="flex min-w-64 max-w-md items-start gap-2.5">
                        <BizPhoto name={r.business.name} photo={r.business.photo} size={32} />
                        <div className="min-w-0 text-xs leading-5 text-slate-600">
                          <p className="truncate text-sm font-medium text-slate-900">{r.business.name}</p>
                          {r.business.address && <p className="truncate">{r.business.address}</p>}
                          <p className="mt-1 flex flex-wrap gap-1">{o.keywords.map((k) => <span key={k} className="rounded-full border border-line px-2 py-0.5 text-slate-700">{k}</span>)}</p>
                          <p className="mt-1">{areaLabel(o.unit, o.spacingKm)} area · {WIDGET_GOALS.find((g) => g.id === o.goal)?.label}</p>
                          {o.competitors.length > 0 && <p>vs {o.competitors.map((c) => c.name).join(", ")}{beat ? ` (to beat: ${beat.name})` : ""}</p>}
                          {r.business.website && <a href={r.business.website} target="_blank" rel="noopener noreferrer" className="block truncate text-brand-700 hover:underline">{r.business.website.replace(/^https?:\/\/(www\.)?/, "")}</a>}
                          {o.notes && <p className="mt-1 rounded-lg border border-line bg-surface-2 px-2 py-1 text-slate-700">“{o.notes}”</p>}
                        </div>
                      </div>
                    </Td>
                    <Td>
                      {r.score != null ? <p className="tabular-nums"><span className="text-base font-semibold text-slate-900">{r.score}</span> <span className="text-xs text-slate-500">{gradeOf(r.score)}</span></p>
                        : r.auditId && r.tier === "free" && ["pending", "queued", "rejected"].includes(r.stage) ? <span className="text-xs text-slate-500">Scoring…</span> : <span className="text-xs text-slate-400">–</span>}
                      {r.auditScore != null && <p className="text-xs text-slate-500">Full audit {r.auditScore}</p>}
                      <p className="text-[11px] text-slate-500">{r.tier === "full" ? "Full audit" : ["pending", "queued", "rejected"].includes(r.stage) ? "Quick score" : "Free report"}</p>
                    </Td>
                    <Td>
                      <Badge tone={s.tone} dot title={s.hint}>{s.label}</Badge>
                      <p className="mt-1 max-w-52 text-xs leading-5 text-slate-500">{REASONS[r.reason] ?? s.hint}</p>
                      {r.error && <p className="mt-1 max-w-52 text-xs text-red-600">{r.error}</p>}
                    </Td>
                    <Td>
                      <p className="text-xs text-slate-700">{w?.name ?? "Deleted form"}</p>
                      {r.referrer && <p className="max-w-44 truncate text-xs text-slate-500" title={r.referrer}>{r.referrer.replace(/^https?:\/\//, "")}</p>}
                      <p className="text-xs text-slate-500">{dayText(r.createdAt)}</p>
                    </Td>
                    <Td className="text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {report && done && <Link href={report} className={btn}>Open report</Link>}
                        {done && w?.mailbox && <InlineAction action={sendLeadReport} fields={{ id: r.id }} label={r.stage === "delivered" ? "Send again" : "Send the report"} variant={r.stage === "delivered" ? "ghost" : "primary"} />}
                        {canRun && deep && (
                          <InlineAction action={runFullAudit} fields={{ id: r.id }} label={r.stage === "pending" || r.stage === "queued" ? "Approve" : r.stage === "failed" ? "Retry" : "Run the full audit"} variant={r.stage === "pending" ? "primary" : "secondary"}
                            confirm={{ title: `Run the full audit of ${r.business.name}?`, message: `It maps ${o.keywords.length * 49} points (49 for each search) and uses that many grid credits. The report is emailed to ${r.email} when it is done${w?.autoSend ? "" : ", once you press Send the report"}.`, confirmLabel: "Run it" }} />
                        )}
                        {["pending", "queued", "rejected"].includes(r.stage) && w?.mailbox && <InlineAction action={sendFreeReport} fields={{ id: r.id }} label="Send the free report" variant="secondary"
                          confirm={{ title: `Send ${r.business.name} the free report?`, message: `The free report (profile, website, speed and the rank of their competitors at their address) is emailed to ${r.email}. No grid credits are used.`, confirmLabel: "Send it" }} />}
                        {(r.stage === "pending" || r.stage === "queued") && <InlineAction action={rejectLead} fields={{ id: r.id }} label="Reject" />}
                        <InlineAction action={deleteLead} fields={{ id: r.id }} label="Delete" variant="ghost"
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
        actions={<Link href="/gmb/audit-widget/new" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-btn px-3.5 text-sm font-semibold text-white hover:bg-btn-hover"><Icon name="plus" size={15} /> New form</Link>} />
      <Suspense fallback={<PanelSkeleton rows={4} />}><Widgets /></Suspense>
      <Suspense fallback={<PanelSkeleton rows={6} />}><Leads searchParams={searchParams} /></Suspense>
    </div>
  );
}
