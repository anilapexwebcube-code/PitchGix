// A grid scan as the client sees it: read-only, opened from the shared link without signing in.
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { sharedScan } from "@/lib/gmb/grid/access";
import { reportProps } from "@/lib/gmb/grid/report-data";
import { Downloads } from "@/components/gmb/grid/downloads";
import { GridReport } from "@/components/gmb/grid/report";
import { PanelSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Map rank report", robots: { index: false, follow: false } };

async function Body({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const row = await sharedScan(token);
  if (!row) notFound();
  const [props, s] = await Promise.all([reportProps(row), getSettings()]);
  return (
    <>
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-semibold text-slate-900">{props.grid.business.name}</h1>
          <p className="mt-1 text-sm text-slate-600">{props.grid.business.address}</p></div>
        <div className="flex gap-2"><Downloads query={`token=${encodeURIComponent(token)}`} /></div>
      </header>
      <GridReport {...props} />
      <footer className="mt-8 border-t border-line pt-4 text-xs text-slate-500">Prepared by {s.companyName || s.appName}. Each number on the map is the place this business holds on Google Maps for someone searching from there.</footer>
    </>
  );
}

export default function Page({ params }: PageProps<"/r/grid/[token]">) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} /></Suspense>
    </main>
  );
}
