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
      <div className="pgx-fit [--fit-top:0px] lg:py-4">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div><h1 className="text-xl font-semibold text-slate-900">{props.grid.business.name}</h1>
          <p className="text-sm text-slate-600">{props.grid.business.address}</p></div>
        <div className="flex gap-2"><Downloads query={`token=${encodeURIComponent(token)}`} /></div>
      </header>
      <GridReport {...props} />
      </div>
      <footer className="mt-6 border-t border-line py-4 lg:mt-0 text-xs text-slate-500">Prepared by {s.companyName || s.appName}. Each number on the map is the place this business holds on Google Maps for someone searching from there.</footer>
    </>
  );
}

export default function Page({ params }: PageProps<"/r/grid/[token]">) {
  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:py-0">
      <Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} /></Suspense>
    </main>
  );
}
