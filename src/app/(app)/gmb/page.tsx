import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { GMB_TOOLS, homeFor } from "@/lib/tools";
import { Badge, PageHeader, PanelSkeleton } from "@/components/ui";
import { Icon } from "@/components/icons";

export const metadata = { title: "GMB tools" };

const STATUS = { live: null, building: "Being built", planned: "Planned" } as const;

async function Body() {
  const u = await requireUser();
  const mine = GMB_TOOLS.filter((x) => u.tools.includes(x.key));
  if (mine.length === 0) redirect(homeFor(u.tools));
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {mine.map((x) => (
        <li key={x.key}>
          <Link href={x.href} className="pgx-press flex h-full flex-col gap-3 rounded-2xl border border-slate-200 bg-surface p-5 transition-colors hover:border-brand-300">
            <span className="flex items-center justify-between gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={x.icon} size={20} /></span>
              {STATUS[x.status] && <Badge tone={x.status === "planned" ? "gray" : "amber"}>{STATUS[x.status]}</Badge>}
            </span>
            <span className="font-semibold text-slate-900">{x.label}</span>
            <span className="text-sm text-slate-600">{x.description}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function GmbPage() {
  return (
    <>
      <PageHeader title="GMB tools" description="Tools for looking after Google Business Profiles. You see the ones your team has access to." />
      <Suspense fallback={<PanelSkeleton rows={4} />}><Body /></Suspense>
    </>
  );
}
