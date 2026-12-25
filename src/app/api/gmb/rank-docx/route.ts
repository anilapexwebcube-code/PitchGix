// The rankings report as a Word file, built with the docx package.
import { connection } from "next/server";
import { rankDocx } from "@/lib/gmb/rank/docx";
import { buildReport, rankFile, reportForDownload } from "@/lib/gmb/rank/report";

export const maxDuration = 60;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function GET(req: Request) {
  await connection();
  const l = await reportForDownload(new URL(req.url));
  if (!l) return Response.json({ error: "This link does not open a report, or it was opened too often. Try again in an hour." }, { status: 404 });
  try {
    const r = await buildReport(l.tr, l.days), file = await rankDocx(r);
    return new Response(new Uint8Array(file), { headers: { "content-type": DOCX, "content-disposition": rankFile(r, "docx"), "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("rank docx", e);
    return Response.json({ error: "The Word file could not be made. Try again." }, { status: 500 });
  }
}
