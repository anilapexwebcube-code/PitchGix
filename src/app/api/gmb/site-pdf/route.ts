// A finished site audit as a PDF: headless Chrome opens a short-lived signed print copy of the report.
import { connection } from "next/server";
import { pdfFromUrl } from "@/lib/pdf";
import { siteFile, siteForDownload, sitePrintLink } from "@/lib/site-audit/access";

export const maxDuration = 60;

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const l = await siteForDownload(url);
  if (!l) return Response.json({ error: "This audit is not finished, or this link does not open it." }, { status: 404 });
  try {
    const pdf = await pdfFromUrl(sitePrintLink(url.origin, l.run.id), `Site audit · ${l.project.domain}`);
    return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": siteFile(l, "pdf"), "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("site pdf", e);
    return Response.json({ error: "The PDF could not be made. Try again." }, { status: 500 });
  }
}
