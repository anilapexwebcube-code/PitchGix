// A finished site audit as a Word file, built with the docx package.
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { siteFile, siteForDownload } from "@/lib/site-audit/access";
import { siteDocx } from "@/lib/site-audit/docx";

export const maxDuration = 60;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const l = await siteForDownload(url);
  if (!l) return Response.json({ error: "This audit is not finished, or this link does not open it." }, { status: 404 });
  try {
    const s = await getSettings();
    const file = await siteDocx(l, s.companyName || s.appName);
    return new Response(new Uint8Array(file), { headers: { "content-type": DOCX, "content-disposition": siteFile(l, "docx"), "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("site docx", e);
    return Response.json({ error: "The Word file could not be made. Try again." }, { status: 500 });
  }
}
