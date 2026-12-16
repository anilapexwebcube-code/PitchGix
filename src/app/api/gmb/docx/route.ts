// The Business Profile audit as a Word file: the team (signed in, ?audit=<id>) or the client
// (?token=<share token>). Text and tables come from the audit; the map grid is a picture taken
// from the signed print copy of the report by headless Chrome.
import { connection } from "next/server";
import { elementPngs } from "@/lib/pdf";
import { printLink } from "@/lib/gmb/print-link";
import { attachment, auditForDownload } from "@/lib/gmb/report-access";
import { auditDocx } from "@/lib/gmb/docx";
import { previousAudit } from "@/lib/gmb/audits";
import { getSettings } from "@/lib/settings";

export const maxDuration = 60;

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const found = await auditForDownload(url);
  if (!found.ok) return Response.json({ error: found.error }, { status: found.status });
  const { audit, client } = found.row;
  const [previous, s] = await Promise.all([previousAudit(audit), getSettings()]);
  // the map picture is a bonus: the file is still made without it
  let map: Uint8Array | null = null;
  if (audit.results.grid?.ok) {
    try {
      [map] = await elementPngs(printLink(url.origin, audit.id), ["#grid-map"]);
    } catch (e) {
      console.error("gmb docx map", e);
    }
  }
  let file: Buffer;
  try {
    file = await auditDocx(audit, client, previous, s.companyName || s.appName, map);
  } catch (e) {
    console.error("gmb docx", e);
    return Response.json({ error: `The Word file could not be made: ${(e as Error).message || "unknown error"}. Try again.` }, { status: 500 });
  }
  return new Response(new Uint8Array(file), {
    headers: { "content-type": DOCX, "content-disposition": attachment(client.name, audit.finishedAt ?? audit.createdAt, "docx"), "cache-control": "private, no-store" },
  });
}
