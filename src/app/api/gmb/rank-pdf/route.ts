// The rankings report as a PDF: headless Chrome opens a short-lived signed print copy of it.
import { connection } from "next/server";
import { pdfFromUrl } from "@/lib/pdf";
import { buildReport, rankFile, rankPrintLink, reportForDownload } from "@/lib/gmb/rank/report";

export const maxDuration = 60;

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url), l = await reportForDownload(url);
  if (!l) return Response.json({ error: "This link does not open a report, or it was opened too often. Try again in an hour." }, { status: 404 });
  try {
    // read first, so the print copy finds Google's numbers already saved
    const r = await buildReport(l.tr, l.days), pdf = await pdfFromUrl(rankPrintLink(url.origin, l.tr.id, l.days), `Google rankings · ${r.title}`);
    return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": rankFile(r, "pdf"), "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("rank pdf", e);
    return Response.json({ error: "The PDF could not be made. Try again." }, { status: 500 });
  }
}
