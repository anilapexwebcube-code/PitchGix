import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getLook } from "@/lib/look/store";
import { GMB_TOOLS, hasBusinesses, homeFor } from "@/lib/tools";
import { Badge, PageHeader, PanelSkeleton } from "@/components/ui";
import { Icon } from "@/components/icons";

export const metadata = { title: "GMB Tools" };

const STATUS = { live: null, building: "Being built", planned: "Planned" } as const;

async function Body() {
  const u = await requireUser();
  const mine = GMB_TOOLS.filter((x) => u.tools.includes(x.key));
  if (mine.length === 0) redirect(homeFor(u.tools));
  const { labels } = await getLook();
  return (
    <>
    {hasBusinesses(u.tools) && (
      <Link href="/gmb/businesses" className="pgx-press mb-4 flex items-center gap-4 rounded-2xl border border-brand-200 bg-brand-50 p-5 transition-colors hover:border-brand-400 dark:border-brand-400/30 dark:bg-brand-400/10">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-btn text-btn-fg"><Icon name="home" size={22} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-900">Businesses</span>
          <span className="block text-sm text-slate-600">Every business you look after on one page: its map score, rank by keyword, scans and audits.</span>
        </span>
        <Icon name="chevronRight" size={18} className="text-brand-700" />
      </Link>
    )}
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {mine.map((x) => (
        <li key={x.key}>
          <Link href={x.href} className="pgx-press flex h-full flex-col gap-3 rounded-2xl border border-slate-200 bg-surface p-5 transition-colors hover:border-brand-300">
            <span className="flex items-center justify-between gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={x.icon} size={20} /></span>
              {STATUS[x.status] && <Badge tone={x.status === "planned" ? "gray" : "amber"}>{STATUS[x.status]}</Badge>}
            </span>
            <span className="font-semibold text-slate-900">{labels[x.href] ?? x.label}</span>
            <span className="text-sm text-slate-600">{x.description}</span>
          </Link>
        </li>
      ))}
    </ul>
    </>
  );
}

export default function GmbPage() {
  return (
    <>
      <PageHeader title="GMB Tools" description="Tools for looking after Google Business Profiles. You see the ones your team has access to." />
      <Suspense fallback={<PanelSkeleton rows={4} />}><Body /></Suspense>
    </>
  );
}
