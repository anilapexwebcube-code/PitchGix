// A finished grid scan as a CSV file, for the team (?scan=<id>) or the client (?token=<share token>).
import { connection } from "next/server";
import { gridFile, scanForDownload } from "@/lib/gmb/grid/access";
import { scanCsv } from "@/lib/gmb/grid/csv";

export async function GET(req: Request) {
  await connection();
  const row = await scanForDownload(new URL(req.url));
  if (!row) return Response.json({ error: "This scan is not finished, or the link no longer works." }, { status: 404 });
  return new Response(scanCsv(row), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": gridFile(row.scan, "csv"), "cache-control": "private, no-store" } });
}
