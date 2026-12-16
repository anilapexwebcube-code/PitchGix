// One-click PDF of a Business Profile audit: the team (signed in, ?audit=<id>) or the client
// (?token=<share token>). Headless Chrome opens a short-lived signed copy of the client report.
import { connection } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { loadAudit } from "@/lib/gmb/audits";
import { pdfFromUrl } from "@/lib/pdf";
import { printLink } from "@/lib/gmb/print-link";

// starting Chrome and drawing the report takes 5–20 seconds
export const maxDuration = 60;

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  let auditId = url.searchParams.get("audit") ?? "";
  if (token) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return fail("This report link is not valid.", 404);
    const [row] = await db.select({ id: t.gmbAudits.id }).from(t.gmbAudits)
      .where(and(eq(t.gmbAudits.shareToken, token), eq(t.gmbAudits.status, "done"))).limit(1);
    if (!row) return fail("This report link no longer works.", 404);
    auditId = row.id;
  } else {
    await requireTool("gmb_audit");
    if (!/^[0-9a-f-]{36}$/i.test(auditId)) return fail("Bad request.", 400);
  }
  const row = await loadAudit(auditId);
  if (!row || row.audit.status !== "done") return fail("This audit is not finished yet.", 404);

  const target = printLink(url.origin, auditId);
  const name = row.client.name;
  let pdf: Uint8Array;
  try {
    pdf = await pdfFromUrl(target, `Local SEO audit · ${name}`);
  } catch (e) {
    console.error("gmb pdf", e);
    return fail(`The PDF could not be made: ${(e as Error).message || "unknown error"}. Try again.`, 500);
  }
  const date = (row.audit.finishedAt ?? row.audit.createdAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const file = `Local SEO audit - ${name} - ${date}.pdf`;
  const ascii = file.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "");
  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file)}`,
      "cache-control": "private, no-store",
    },
  });
}
