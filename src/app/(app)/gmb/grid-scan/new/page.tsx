import { Suspense } from "react";
import { requireTool } from "@/lib/auth";
import { UUID } from "@/lib/gmb/grid/access";
import { credits } from "@/lib/gmb/grid/credits";
import { loadScan, ownMailbox } from "@/lib/gmb/grid/run";
import { timeZones, defaultRule } from "@/lib/gmb/grid/zones";
import { getSettings } from "@/lib/settings";
import { PanelSkeleton } from "@/components/ui";
import { ScanHeader } from "../scan-header";
import { GridBuilder } from "../builder";

export const metadata = { title: "New grid scan" };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await requireTool("gmb_grid_scan");
  const from = String((await searchParams).from ?? "");
  const [c, s, mb, old] = await Promise.all([credits(), getSettings(), ownMailbox(u.id), UUID.test(from) ? loadScan(from) : null]);
  return (
    <GridBuilder initial={old?.scan.config ?? null} creditsLeft={c.left} zones={timeZones(s.timezone)} rule={defaultRule(s.timezone)} mailbox={mb?.email ?? null} />
  );
}

export default function Page({ searchParams }: PageProps<"/gmb/grid-scan/new">) {
  return (
    <div className="pgx-fit pgx-grid lg:-mb-16 lg:-mt-7 lg:py-4">
      <ScanHeader title="New grid scan" />
      <Suspense fallback={<PanelSkeleton rows={10} />}><Body searchParams={searchParams} /></Suspense>
    </div>
  );
}
