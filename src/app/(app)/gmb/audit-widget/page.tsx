import { Suspense } from "react";
import Link from "next/link";
import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned } from "@/lib/scope";
import { InlineAction } from "@/components/forms";
import { Badge, EmptyState, PageHeader, PanelSkeleton, Table, Td, Th } from "@/components/ui";
import { BrandGradient, GlowCard } from "@/components/premium";
import { Icon } from "@/components/icons";
import { BizPhoto } from "@/components/gmb/grid/parts";
import { dayText } from "@/components/gmb/business-parts";
import { createWidget, deleteLead, rejectLead, sendLeadReport, toggleWidget } from "./actions";

export const metadata = { title: "Audit widget" };

const TOOL = "gmb_audit_widget";

async function Widgets() {
  const u = await requireTool(TOOL);
  const widgets = await db.select().from(t.auditWidgets).where(owned(u, t.auditWidgets.ownerId)).orderBy(desc(t.auditWidgets.createdAt)).limit(50);
  if (!widgets.length) return (
    <GlowCard>
      <EmptyState title="No audit forms yet" description="Make a form, paste its code on your website, and every visitor who asks for a free audit becomes a lead here."
        action={<InlineAction action={createWidget} label={<><Icon name="plus" size={15} /> New form</>} variant="primary" />} />
    </GlowCard>
  );
  const ids = widgets.map((w) => w.id);
  const since = sql`now() - interval '1 day'`;
  const [all, today] = await Promise.all([
    db.select({ id: t.auditRequests.widgetId, n: count() }).from(t.auditRequests).where(inArray(t.auditRequests.widgetId, ids)).groupBy(t.auditRequests.widgetId),
    db.select({ id: t.auditRequests.widgetId, n: count() }).from(t.auditRequests).where(and(inArray(t.auditRequests.widgetId, ids), gte(t.auditRequests.createdAt, since))).groupBy(t.auditRequests.widgetId),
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
                <p className="text-xs text-slate-500">{w.mode === "instant" ? "Shows the short report at once" : "You review each request first"}</p>
              </div>
              {w.active ? <Badge tone="green" dot>Live</Badge> : <Badge tone="gray" dot>Paused</Badge>}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-xl border border-line bg-surface-2 px-3 py-2"><dt className="text-xs text-slate-500">Leads</dt><dd className="font-semibold tabular-nums text-slate-900">{total.get(w.id) ?? 0}</dd></div>
              <div className="rounded-xl border border-line bg-surface-2 px-3 py-2"><dt className="text-xs text-slate-500">Last 24 hours</dt><dd className="font-semibold tabular-nums text-slate-900">{day.get(w.id) ?? 0} of {w.dailyLimit}</dd></div>
            </dl>
            <div className="mt-auto flex flex-wrap gap-2">
              <Link href={`/gmb/audit-widget/${w.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-btn px-3 text-xs font-semibold text-white hover:bg-btn-hover"><Icon name="settings" size={14} /> Settings and code</Link>
              <InlineAction action={toggleWidget} fields={{ id: w.id }} label={w.active ? "Pause" : "Resume"} />
            </div>
          </GlowCard>
        </li>
      ))}
    </ul>
  );
}

const DECISION = { new: { tone: "blue", text: "New" }, sent: { tone: "green", text: "Report sent" }, rejected: { tone: "gray", text: "Rejected" } } as const;

async function Leads() {
  const u = await requireTool(TOOL);
  const rows = await db.select({ r: t.auditRequests, widget: t.auditWidgets.name, mailbox: t.auditWidgets.mailboxId })
    .from(t.auditRequests).innerJoin(t.auditWidgets, eq(t.auditWidgets.id, t.auditRequests.widgetId))
    .where(owned(u, t.auditRequests.ownerId)).orderBy(desc(t.auditRequests.createdAt)).limit(200);
  const deep = u.tools.includes("gmb_deep_audit"), audits = u.tools.includes("gmb_audit");
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Audit requests</h2>
        <p className="text-xs text-slate-500">{rows.length ? `${rows.length} most recent` : ""}</p>
      </div>
      {!rows.length ? (
        <GlowCard><EmptyState title="No requests yet" description="When a visitor asks for an audit on your website, the person, their business and the score show here, and you get a notification." /></GlowCard>
      ) : (
        <GlowCard className="overflow-hidden">
          <Table>
            <thead><tr><Th>Business</Th><Th>Person</Th><Th>Searches</Th><Th>Score</Th><Th>Status</Th><Th>From</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {rows.map(({ r, widget, mailbox }) => {
                const d = DECISION[r.decision];
                return (
                  <tr key={r.id}>
                    <Td>
                      <div className="flex min-w-56 items-center gap-2.5">
                        <BizPhoto name={r.business.name} photo={r.business.photo} size={32} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{r.business.name}</p>
                          <p className="truncate text-xs text-slate-500">{r.business.category}</p>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <p className="font-medium text-slate-900">{r.name}</p>
                      <a href={`mailto:${r.email}`} className="text-xs text-brand-700 hover:underline">{r.email}</a>
                      {r.phone && <p className="text-xs text-slate-500">{r.phone}</p>}
                    </Td>
                    <Td><p className="flex max-w-56 flex-wrap gap-1">{r.keywords.length ? r.keywords.map((k) => <span key={k} className="rounded-full border border-line px-2 py-0.5 text-xs">{k}</span>) : <span className="text-xs text-slate-400">None</span>}</p></Td>
                    <Td>{r.status === "ready" ? <span className="font-semibold tabular-nums text-slate-900">{r.score ?? "–"}</span> : r.status === "failed" ? <Badge tone="red">Failed</Badge> : <Badge tone="amber" dot>Checking</Badge>}</Td>
                    <Td><Badge tone={d.tone}>{d.text}</Badge></Td>
                    <Td><p className="text-xs text-slate-700">{widget}</p><p className="text-xs text-slate-500">{dayText(r.createdAt)}</p></Td>
                    <Td className="text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {r.auditId && audits && <Link href={`/gmb/audit/report/${r.auditId}`} className="inline-flex h-8 items-center rounded-lg border border-line px-2.5 text-xs font-medium text-slate-700 hover:border-brand-400">Report</Link>}
                        {deep && <Link href={`/gmb/deep-audit/new?request=${r.id}`} className="inline-flex h-8 items-center rounded-lg border border-line px-2.5 text-xs font-medium text-slate-700 hover:border-brand-400">Full audit</Link>}
                        {r.status === "ready" && mailbox && r.decision !== "sent" && <InlineAction action={sendLeadReport} fields={{ id: r.id }} label="Send report" variant="primary" />}
                        {r.decision === "new" && <InlineAction action={rejectLead} fields={{ id: r.id }} label="Reject" />}
                        <InlineAction action={deleteLead} fields={{ id: r.id }} label="Delete" variant="ghost"
                          confirm={{ title: "Delete this request?", message: "The lead is removed from this list. The business and its audit stay.", confirmLabel: "Delete", tone: "danger" }} />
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

export default function Page() {
  return (
    <div>
      <PageHeader eyebrow="GBP Audits" title={<>Audit <BrandGradient>widget</BrandGradient></>}
        description="A free audit form for your own website. Visitors pick their business and get a short report; every request reaches you here as a lead, ready for the full audit."
        actions={<InlineAction action={createWidget} label={<><Icon name="plus" size={15} /> New form</>} variant="primary" />} />
      <Suspense fallback={<PanelSkeleton rows={4} />}><Widgets /></Suspense>
      <Suspense fallback={<PanelSkeleton rows={6} />}><Leads /></Suspense>
    </div>
  );
}
