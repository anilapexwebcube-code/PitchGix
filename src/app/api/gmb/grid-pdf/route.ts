// A finished grid scan as a PDF: headless Chrome opens a short-lived signed print copy of the report.
import { connection } from "next/server";
import { pdfFromUrl } from "@/lib/pdf";
import { gridFile, gridPrintLink, scanForDownload } from "@/lib/gmb/grid/access";

export const maxDuration = 60;

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const row = await scanForDownload(url);
  if (!row) return Response.json({ error: "This scan is not finished, or the link no longer works." }, { status: 404 });
  try {
    const pdf = await pdfFromUrl(gridPrintLink(url.origin, row.scan.id), `Map rank grid · ${row.scan.config.business.name}`);
    return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": gridFile(row.scan, "pdf"), "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("grid pdf", e);
    return Response.json({ error: "The PDF could not be made. Try again." }, { status: 500 });
  }
}
