// The Reviews list as CSV: one business, or every business the user may open. Signed-in users with the tool only.
import { connection } from "next/server";
import { audit, requireTool } from "@/lib/auth";
import { exportReviews, loadClient } from "@/lib/gmb/reviews/store";
import { showOf } from "@/lib/gmb/reviews/types";

export const maxDuration = 60;

// Leading = + - @ would start a formula in Excel: prefix a quote so a review's text cannot run one
const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";
const STATE: Record<string, string> = { live: "On Google", pending: "Being checked by Google", rejected: "Not published by Google", marked: "Marked as replied" };

export async function GET(req: Request) {
  await connection();
  const u = await requireTool("gmb_reviews");
  const p = new URL(req.url).searchParams, id = p.get("business") ?? "";
  const client = id ? await loadClient(u, id) : null;
  if (id && !client) return Response.json({ error: "That business is not in your list." }, { status: 404 });
  const rows = await exportReviews(u, null, { show: showOf(p.get("show")), business: client?.id });
  await audit(u.id, "reviews.export", client ? { business: client.id } : {});
  const out = [["Business", "Date", "Date is exact", "Reviewer", "Stars", "Review", "Reply", "Reply date", "Reply status", "Edited on", "Deleted on"],
    ...rows.map(({ r, business }) => [business, day(r.reviewedAt), r.dateExact ? "Yes" : "No", r.reviewer, r.stars || "", r.comment, r.reply, day(r.replyAt), STATE[r.replyState] ?? "", day(r.editedAt), day(r.deletedAt)])];
  const name = (client?.name ?? "all-businesses").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "business";
  return new Response("\ufeff" + out.map((x) => x.map(cell).join(",")).join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="reviews-${name}.csv"`, "cache-control": "private, no-store" },
  });
}
