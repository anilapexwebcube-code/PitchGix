"use client";
// What Google shows at one grid point: the list that opens over the map when a pin is clicked.
import { useMemo } from "react";
import { cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { bandColor, mapsLink } from "@/lib/gmb/grid/stats";
import { OK, type KeywordData } from "@/lib/gmb/grid/types";

/** The other businesses found at a point, to mark them on the map. */
export function useOthersAt(data: KeywordData, point: number | null) {
  return useMemo(() => {
    const here = point != null ? data.points[point] : null;
    if (here?.s !== OK) return undefined;
    return here.list.map((b, i) => ({ biz: data.biz[b], rank: i + 1 })).filter((x) => x.rank !== here.rank);
  }, [data, point]);
}

/** `rival` = index in data.biz of the business this map is about; left out on the map of the scanned business. */
export function PointPanel({ data, point, rival, onClose }: { data: KeywordData; point: number; rival?: number; onClose: () => void }) {
  const here = data.points[point], measured = here.s === OK;
  const mine = measured && here.rank != null ? here.list[here.rank - 1] : -1;
  const place = rival == null ? here.rank : here.list.indexOf(rival) + 1 || null;
  const who = rival == null ? "You" : data.biz[rival].name;
  const title = !measured ? "This point was not measured"
    : place != null ? `${who} ${rival == null ? "rank" : "ranks"} #${place} here` : `${who} ${rival == null ? "are" : "is"} not in the top 20 here`;
  return (
    <div role="region" aria-label={title} className="absolute inset-x-3 bottom-3 z-10 flex max-h-[60%] flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_16px_40px_-12px_rgb(30_41_90/.45)] ring-1 ring-black/5 @md:left-auto @md:right-3 @md:top-3 @md:max-h-none @md:w-72 @3xl:w-80">
      <div className="flex items-start justify-between gap-3 bg-surface-2 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500">{measured ? `The top ${here.list.length} on Google Maps from this spot` : "Google did not answer for it."}</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900"><Icon name="x" size={16} /></button>
      </div>
      <ol className="pgx-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {here.list.map((b, i) => {
          const x = data.biz[b], c = bandColor(i + 1);
          return (
            <li key={b} className={cx("flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs", b === mine ? "bg-brand-50" : b === rival && "bg-violet-50")}>
              <span className="grid size-5 shrink-0 place-items-center rounded-md text-[0.625rem] font-bold" style={{ background: c.fill, color: c.text }}>{i + 1}</span>
              <a href={mapsLink(x)} target="_blank" rel="noopener noreferrer" title={x.name}
                className={cx("min-w-0 flex-1 truncate hover:underline", b === mine ? "font-semibold text-brand-700" : b === rival ? "font-semibold text-violet-700" : "text-slate-800")}>{x.name}{b === mine && " (You)"}</a>
              <span className="shrink-0 tabular-nums text-slate-600">{x.rating != null ? `${x.rating}★ (${x.reviews ?? 0})` : "No reviews"}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
