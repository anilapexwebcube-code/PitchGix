// A finished deep audit as a PDF: headless Chrome opens a short-lived signed print copy of the report.
import { connection } from "next/server";
import { pdfFromUrl } from "@/lib/pdf";
import { deepFile, deepForDownload, deepPrintLink } from "@/lib/gmb/deep/access";

export const maxDuration = 60;

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const l = await deepForDownload(url);
  if (!l) return Response.json({ error: "This audit is not finished, or this link does not open it." }, { status: 404 });
  try {
    const pdf = await pdfFromUrl(deepPrintLink(url.origin, l.deep.id), `Deep GBP audit · ${l.deep.name || l.client.name}`);
    return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": deepFile(l, "pdf"), "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("deep pdf", e);
    return Response.json({ error: "The PDF could not be made. Try again." }, { status: 500 });
  }
}
