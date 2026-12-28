import { z } from "zod";
import { api, body, uuid } from "@/lib/link-building/http";
import { toCsv } from "@/lib/link-building/links";
import { deleteReport, publishReport, readReport } from "@/lib/link-building/reports";
import { linksDocx, linksPrintLink, reportById, reportView } from "@/lib/link-building/report-file";
import { LinkError } from "@/lib/link-building/store";
import { pdfFromUrl } from "@/lib/pdf";
import { campaignBy } from "@/lib/report-brand/store";

// starting Chrome and drawing the PDF takes 5 to 20 seconds
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string; reportId: string }> };

/** The lines of a report, or a file: CSV with ?download=1, PDF and Word with ?download=pdf or docx. Users only get published reports. */
export const GET = (request: Request, { params }: Ctx) => api(request, async (user) => {
  const { id, reportId } = await params, report = await readReport(user, uuid(id), uuid(reportId));
  const url = new URL(request.url), as = url.searchParams.get("download");
  if (as === null) return report;
  if (as === "pdf" || as === "docx") {
    // readReport said this person may have it
    const x = await reportById(reportId);
    if (!x) throw new LinkError("This report no longer exists. Reload the page.", 404);
    const v = reportView(x.name, x.rows, x.createdAt);
    const file = as === "pdf" ? await pdfFromUrl(linksPrintLink(url.origin, reportId), `Link building report · ${v.title}`) : await linksDocx(v, await campaignBy(x.ownerId));
    return new Response(new Uint8Array(file), { headers: { "Content-Type": as === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Content-Disposition": `attachment; filename="${x.name.replace(/[^\w-]+/g, "-")}.${as}"`, "Cache-Control": "private, no-store" } });
  }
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
