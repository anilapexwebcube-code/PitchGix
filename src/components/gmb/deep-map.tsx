"use client";
// One keyword of a deep audit on a real, zoomable map. Click a pin to see the top 20 at that spot.
import { useMemo, useState } from "react";
import type { GridConfig, KeywordData } from "@/lib/gmb/grid/types";
import { myRanks } from "@/lib/gmb/grid/stats";
import { RankMap } from "./grid/rank-map";
import { PointPanel } from "./grid/point-panel";

export function DeepKeywordMap({ grid, data, keyword }: { grid: GridConfig; data: KeywordData; keyword: string }) {
  const [point, setPoint] = useState<number | null>(null);
  const ranks = useMemo(() => myRanks(data), [data]);
  return (
    <RankMap grid={grid} ranks={ranks} selected={point} onSelect={setPoint} className="h-[420px]"
      label={`Map of ${grid.points.length} points around ${grid.business.name}, coloured by rank for ${keyword}. Select a pin to see the top 20 there.`}>
      {point != null && <PointPanel data={data} point={point} onClose={() => setPoint(null)} />}
    </RankMap>
  );
}
