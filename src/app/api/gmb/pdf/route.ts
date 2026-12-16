// One-click PDF of a Business Profile audit: the team (signed in, ?audit=<id>) or the client
// (?token=<share token>). Headless Chrome opens a short-lived signed copy of the client report.
import { connection } from "next/server";
import { pdfFromUrl } from "@/lib/pdf";
import { printLink } from "@/lib/gmb/print-link";
import { attachment, auditForDownload } from "@/lib/gmb/report-access";

// starting Chrome and drawing the report takes 5–20 seconds
export const maxDuration = 60;

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const found = await auditForDownload(url);
  if (!found.ok) return Response.json({ error: found.error }, { status: found.status });
  const { audit, client } = found.row;
  let pdf: Uint8Array;
  try {
    pdf = await pdfFromUrl(printLink(url.origin, audit.id), `Local SEO audit · ${client.name}`);
  } catch (e) {
    console.error("gmb pdf", e);
    return Response.json({ error: `The PDF could not be made: ${(e as Error).message || "unknown error"}. Try again.` }, { status: 500 });
  }
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "content-disposition": attachment(client.name, audit.finishedAt ?? audit.createdAt, "pdf"), "cache-control": "private, no-store" },
  });
}
