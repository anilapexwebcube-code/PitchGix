// One keyword's ranking history as CSV, newest day first.
import { connection } from "next/server";
import { requireTool } from "@/lib/auth";
import { samePage } from "@/lib/gmb/rank/rules";
import { keywordHistory } from "@/lib/gmb/rank/store";

// Leading = + - @ would start a formula in Excel: prefix a quote
const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  await connection();
  const u = await requireTool("gmb_rank_alerts");
  const k = await keywordHistory(u, new URL(req.url).searchParams.get("keyword") ?? "");
  if (!k) return Response.json({ error: "That keyword is not in your list." }, { status: 404 });
  const rows = k.days.map((d, i) => {
    const page = d.pages[0]?.page ?? "", before = k.days[i - 1]?.pages[0]?.page ?? "";
    return [d.day, d.position, d.clicks, d.impressions, page, page && before && !samePage(page, before) ? "Yes" : ""];
  }).reverse();
  const name = k.keyword.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "keyword";
  return new Response("\ufeff" + [["Date", "Position", "Clicks", "Impressions", "Page", "Page changed"], ...rows].map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}-ranking-history.csv"`, "cache-control": "private, no-store" },
  });
}
