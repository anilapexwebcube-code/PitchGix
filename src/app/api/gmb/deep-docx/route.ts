// A finished deep audit as a Word file: text and tables from the report, the keyword maps as
// pictures taken by headless Chrome from the signed print copy.
import { connection } from "next/server";
import { elementPngs } from "@/lib/pdf";
import { getSettings } from "@/lib/settings";
import { deepFile, deepForDownload, deepPrintLink } from "@/lib/gmb/deep/access";
import { deepDocx } from "@/lib/gmb/deep/docx";

export const maxDuration = 60;

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const l = await deepForDownload(url);
  if (!l) return Response.json({ error: "This audit is not finished, or this link does not open it." }, { status: 404 });
  // the map pictures are a bonus: the file is still made without them
  let maps: (Uint8Array | null)[] = [];
  try {
    maps = await elementPngs(deepPrintLink(url.origin, l.deep.id), l.results.map((_, i) => `#deep-map-${i}`));
  } catch (e) {
    console.error("deep docx maps", e);
  }
  try {
    const s = await getSettings();
    const file = await deepDocx(l, s.companyName || s.appName, maps);
    return new Response(new Uint8Array(file), { headers: { "content-type": DOCX, "content-disposition": deepFile(l, "docx"), "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("deep docx", e);
    return Response.json({ error: "The Word file could not be made. Try again." }, { status: 500 });
  }
}
