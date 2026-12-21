import { Suspense } from "react";
import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { owned } from "@/lib/scope";
import { gridLabel } from "@/lib/gmb/grid/geo";
import { Badge, EmptyState, LinkButton, PageHeader, PanelSkeleton, cx } from "@/components/ui";
import { BrandGradient, GlowCard, GlowLink } from "@/components/premium";
import { Icon } from "@/components/icons";
import { dayText } from "@/components/gmb/business-parts";

export const metadata = { title: "Deep audits" };

async function List() {
  const u = await requireTool("gmb_deep_audit");
  const rows = await db.select({
    id: t.gmbDeepAudits.id, name: t.gmbDeepAudits.name, rivals: t.gmbDeepAudits.rivals, createdAt: t.gmbDeepAudits.createdAt, finishedAt: t.gmbDeepAudits.finishedAt,
    client: t.gmbClients.name, address: t.gmbClients.address, scanId: t.gmbDeepAudits.scanId, auditId: t.gmbDeepAudits.auditId,
  }).from(t.gmbDeepAudits).innerJoin(t.gmbClients, eq(t.gmbClients.id, t.gmbDeepAudits.clientId))
    .where(and(owned(u, t.gmbDeepAudits.createdBy))).orderBy(desc(t.gmbDeepAudits.createdAt)).limit(100);
  const scanIds = rows.map((r) => r.scanId).filter((x): x is string => !!x);
  const scans = scanIds.length ? await db.select({ id: t.gridScans.id, config: t.gridScans.config }).from(t.gridScans).where(inArray(t.gridScans.id, scanIds)) : [];
  const conf = new Map(scans.map((s) => [s.id, s.config]));
  if (!rows.length) return (
    <GlowCard className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
      <EmptyState title="No deep audits yet" description="Audit a business against its competitors: a rank grid for each keyword, the share of the map pack, a head-to-head and a fix plan."
        action={<LinkButton href="/gmb/deep-audit/new">Start a deep audit</LinkButton>} />
    </GlowCard>
  );
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {rows.map((r) => {
        const c = r.scanId ? conf.get(r.scanId) : undefined;
        return (
          <li key={r.id}>
            <GlowCard near={false} className="h-full rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
              <Link href={`/gmb/deep-audit/${r.id}`} className="flex h-full flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{r.name || r.client}</p>
                    <p className="truncate text-xs text-slate-500">{r.name ? r.client : r.address}</p>
                  </div>
                  {r.finishedAt ? <Badge tone="green">Ready</Badge> : <Badge tone="blue" dot>Running</Badge>}
                </div>
                {c && <p className="flex flex-wrap gap-1.5">{c.keywords.map((k) => <span key={k} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{k}</span>)}</p>}
                <p className={cx("mt-auto flex flex-wrap gap-x-3 text-xs text-slate-500")}>
                  {c && <span>{gridLabel(c)}</span>}
                  <span>{r.rivals.length} {r.rivals.length === 1 ? "competitor" : "competitors"}</span>
                  <span>{dayText(r.createdAt)}</span>
                </p>
              </Link>
            </GlowCard>
          </li>
        );
      })}
    </ul>
  );
}

export default function Page() {
  return (
    <div>
      <PageHeader eyebrow="GBP Audits" title={<><BrandGradient>Deep</BrandGradient> audits</>}
        description="A full local SEO audit against nearby competitors: rank grids for up to five keywords, share of the map pack, a head-to-head, review and category gaps, and a fix plan with the points each fix adds."
        actions={<GlowLink href="/gmb/deep-audit/new"><Icon name="plus" size={16} /> New deep audit</GlowLink>} />
      <Suspense fallback={<PanelSkeleton rows={6} />}><List /></Suspense>
    </div>
  );
}
