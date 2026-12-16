import "server-only";
// Which audit a download link may fetch: the team (signed in, ?audit=<id>) or the client (?token=<share token>).
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { loadAudit } from "./audits";

export type ReportFile = { ok: true; row: NonNullable<Awaited<ReturnType<typeof loadAudit>>> } | { ok: false; error: string; status: number };

export async function auditForDownload(url: URL): Promise<ReportFile> {
  const token = url.searchParams.get("token");
  let auditId = url.searchParams.get("audit") ?? "";
  if (token) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return { ok: false, error: "This report link is not valid.", status: 404 };
    const [row] = await db.select({ id: t.gmbAudits.id }).from(t.gmbAudits)
      .where(and(eq(t.gmbAudits.shareToken, token), eq(t.gmbAudits.status, "done"))).limit(1);
    if (!row) return { ok: false, error: "This report link no longer works.", status: 404 };
    auditId = row.id;
  } else {
    await requireTool("gmb_audit");
    if (!/^[0-9a-f-]{36}$/i.test(auditId)) return { ok: false, error: "Bad request.", status: 400 };
  }
  const row = await loadAudit(auditId);
  if (!row || row.audit.status !== "done") return { ok: false, error: "This audit is not finished yet.", status: 404 };
  return { ok: true, row };
}

/** "Local SEO audit - Name - 2026-12-17.pdf" as a download header. */
export function attachment(name: string, finished: Date, ext: "pdf" | "docx") {
  const date = finished.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const file = `Local SEO audit - ${name} - ${date}.${ext}`;
  const ascii = file.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file)}`;
}
