// A finished scan as a CSV file: one row per keyword, point and business found there.
import { OK } from "./types";
import type { LoadedScan } from "./run";

/** Quotes a value; text that a spreadsheet would run as a formula gets a leading apostrophe. */
const cell = (v: string | number | null | undefined) => {
  const s = v == null ? "" : typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function scanCsv({ scan, results }: LoadedScan): string {
  const me = scan.config.business.name;
  const rows: (string | number | null)[][] = [["Business", "Scan date", "Keyword", "Point", "Latitude", "Longitude", "Our rank", "Position", "Found business", "Category", "Rating", "Reviews", "Address"]];
  const date = scan.createdAt.toISOString().slice(0, 10);
  for (const r of results) {
    r.data.points.forEach((p, i) => {
      const at = scan.config.points[i];
      const head = [me, date, r.keyword, i + 1, at.lat, at.lng, p.s !== OK ? "not measured" : p.rank ?? "20+"];
      if (!p.list.length) rows.push([...head, null, null, null, null, null, null]);
      p.list.forEach((k, pos) => { const b = r.data.biz[k]; rows.push([...head, pos + 1, b.name, b.category, b.rating, b.reviews, b.address]); });
    });
  }
  return "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
