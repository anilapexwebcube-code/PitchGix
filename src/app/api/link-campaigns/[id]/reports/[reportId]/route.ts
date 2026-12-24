import { z } from "zod";
import { api, body, uuid } from "@/lib/link-building/http";
import { toCsv } from "@/lib/link-building/links";
import { deleteReport, publishReport, readReport } from "@/lib/link-building/reports";

type Ctx = { params: Promise<{ id: string; reportId: string }> };

/** The lines of a report, or the CSV file with ?download=1. Users only get published reports. */
export const GET = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const { id, reportId } = await params, report = await readReport(user, uuid(id), uuid(reportId));
  if (!new URL(request.url).searchParams.has("download")) return report;
  return new Response(toCsv(report.rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${report.name.replace(/[^\w-]+/g, "-")}.csv"`, "Cache-Control": "no-store" },
  });
});
/** Publishes a report for the campaign's user, or takes it back. */
export const PATCH = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const { id, reportId } = await params, { published } = await body(request, z.object({ published: z.boolean() }), 1_000);
  await publishReport(user, uuid(id), uuid(reportId), published);
}, { admin: true });
export const DELETE = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const { id, reportId } = await params;
  await deleteReport(user, uuid(id), uuid(reportId));
}, { admin: true });
