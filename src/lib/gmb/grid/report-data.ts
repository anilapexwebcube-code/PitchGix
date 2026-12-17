import "server-only";
// Turns a stored scan into what the report shows.
import type { ReportProps } from "@/components/gmb/grid/report";
import { earlierScans, photoOf, type LoadedScan } from "./run";
import { myRanks, rankStats, ranksBefore } from "./stats";

const day = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const dayTime = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export async function reportProps(row: LoadedScan): Promise<ReportProps> {
  const { scan, results } = row;
  const n = scan.config.points.length, earlier = await earlierScans(scan);
  return {
    grid: { ...scan.config, business: { ...scan.config.business, photo: photoOf(row) } }, date: day(scan.createdAt),
    keywords: results.map((r) => ({ id: r.id, keyword: r.keyword, data: r.data, done: scan.status === "done" || r.done === n, ai: r.ai })),
    earlier: earlier.map((e) => ({
      id: e.scan.id, date: dayTime(e.scan.createdAt),
      byKeyword: Object.fromEntries(e.results.map((r) => [r.keyword, { stats: rankStats(myRanks(r.data)), before: ranksBefore(scan.config, e.scan.config, r.data) }])),
    })),
  };
}
