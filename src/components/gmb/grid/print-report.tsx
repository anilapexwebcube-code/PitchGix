// The PDF of a grid scan: one part per keyword with its map, numbers, advice and AI summary.
import { BANDS, grade, myRanks, rankStats } from "@/lib/gmb/grid/stats";
import { gridLabel } from "@/lib/gmb/grid/geo";
import { InsightsView } from "./insights-view";
import type { ReportProps } from "./report";
import { BizPhoto } from "./parts";
import { StaticRankMap } from "./static-map";

export function PrintReport({ grid, date, keywords, preparedBy }: Pick<ReportProps, "grid" | "date" | "keywords"> & { preparedBy: string }) {
  return (
    <div className="space-y-8 text-slate-700">
      <header className="border-b border-line pb-4">
        <p className="text-xs text-slate-500">Map rank grid scan · {date}{preparedBy && ` · Prepared by ${preparedBy}`}</p>
        <h1 className="mt-2 flex items-center gap-3 text-2xl font-semibold text-slate-900"><BizPhoto name={grid.business.name} photo={grid.business.photo} size={44} />{grid.business.name}</h1>
        <p className="mt-1 text-sm">{grid.business.address || "Address hidden on Google"}</p>
        <p className="mt-1 text-sm">{gridLabel(grid)}: each pin is the place you hold on Google Maps for someone searching from there.</p>
      </header>
      {keywords.map((k, i) => {
        const ranks = myRanks(k.data), s = rankStats(ranks);
        return (
          <section key={k.id} className={i ? "break-before-page space-y-4" : "space-y-4"}>
            <div className="flex items-baseline justify-between gap-4"><h2 className="text-lg font-semibold text-slate-900">{k.keyword}</h2>
              <p className="text-sm">Average rank <b className="text-slate-900">{s.avg == null ? "–" : s.avg > 20.5 ? "20+" : s.avg}</b> · {grade(s.avg).label}</p></div>
            <StaticRankMap grid={grid} ranks={ranks} />
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
              {BANDS.map((b) => <li key={b.key} className="flex items-center gap-1.5"><span className="size-3 rounded-full" style={{ background: b.fill }} />{b.key === "none" ? b.label : `#${b.range}`}: {s.bands[b.key]}</li>)}
              {grid.skipped.length > 0 && <li>Hollow: skipped, on water or in a park</li>}
            </ul>
            <InsightsView grid={grid} keyword={k.keyword} data={k.data} print />
            {k.ai && (
              <div className="space-y-2 rounded-2xl border border-line p-5 text-sm"><h3 className="font-semibold text-slate-900">Summary</h3><p>{k.ai.summary}</p>
                <ol className="list-decimal space-y-1.5 pl-5">{k.ai.recommendations.map((r) => <li key={r.title} className="break-inside-avoid"><b className="text-slate-900">{r.title}.</b> {r.text}</li>)}</ol></div>
            )}
          </section>
        );
      })}
    </div>
  );
}
