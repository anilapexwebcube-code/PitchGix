// A grid scan as the client sees it: read-only, opened from the shared link without signing in.
import { Suspense } from "react";
import { connection } from "next/server";
import { reportMeta } from "@/lib/report-brand/meta";
import { reportBy } from "@/lib/report-brand/store";
import { sharedScan } from "@/lib/gmb/grid/access";
import { reportProps } from "@/lib/gmb/grid/report-data";
import { Downloads } from "@/components/gmb/grid/downloads";
import { GridReport } from "@/components/gmb/grid/report";
import { BrandMark, BrandStyle, OfferBlock, PreparedBy } from "@/components/report-brand";
import { linkWall, noReport } from "@/components/share/link-wall";
import { PanelSkeleton } from "@/components/ui";

export const generateMetadata = async ({ params }: PageProps<"/r/grid/[token]">) => reportMeta("Map rank report", "grid", { token: (await params).token });

async function Body({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const row = await sharedScan(token);
  if (!row) return noReport();
  const by = await reportBy(row.scan.createdBy);
  const wall = await linkWall(token, by);
  if (wall) return wall;
  const props = await reportProps(row);
  return (
    <>
      <BrandStyle by={by} />
      <div className="pgx-fit [--fit-top:0px] lg:py-4">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">{by.own && (by.logo || by.name) && <BrandMark by={by} className="text-slate-900" />}
          <div><h1 className="text-xl font-semibold text-slate-900">{props.grid.business.name}</h1>
            <p className="text-sm text-slate-600">{props.grid.business.address}</p></div></div>
        <div className="flex gap-2"><Downloads query={`token=${encodeURIComponent(token)}`} /></div>
      </header>
      <GridReport {...props} />
      </div>
      <OfferBlock by={by} kind="grid" className="my-6" />
      <footer className="mt-6 border-t border-line py-4 lg:mt-0 text-xs text-slate-500"><PreparedBy by={by} /> Each number on the map is the place you hold on Google Maps for someone searching from there.</footer>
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
