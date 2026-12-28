import "server-only";
// Which audit a download link may fetch: its owner or an admin (signed in, ?audit=<id>) or the client (?token=<share token>).
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import type { Viewer } from "@/lib/scope";
import { loadAudit } from "./audits";
import { linkOpen } from "@/lib/share-links/visit";

const LINK_CLOSED = "This link has ended or asks for its password. Load the page again.";

export type ReportFile = { ok: true; row: NonNullable<Awaited<ReturnType<typeof loadAudit>>> } | { ok: false; error: string; status: number };

export async function auditForDownload(url: URL): Promise<ReportFile> {
  const token = url.searchParams.get("token");
  let auditId = url.searchParams.get("audit") ?? "";
  let viewer: Viewer | null = null;
  if (token) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return { ok: false, error: "This report link is not valid.", status: 404 };
    const [row] = await db.select({ id: t.gmbAudits.id }).from(t.gmbAudits)
      .where(and(eq(t.gmbAudits.shareToken, token), eq(t.gmbAudits.status, "done"))).limit(1);
    if (!row) return { ok: false, error: "This report link no longer works.", status: 404 };
    if (!(await linkOpen(token))) return { ok: false, error: LINK_CLOSED, status: 403 };
    auditId = row.id;
  } else {
    viewer = await requireTool("gmb_audit");
    if (!/^[0-9a-f-]{36}$/i.test(auditId)) return { ok: false, error: "Bad request.", status: 400 };
  }
  // signed in: only an audit of the user's own client (an admin's: any); by token: the one shared audit
  const row = await loadAudit(auditId, viewer);
  if (!row) return { ok: false, error: "This audit was not found.", status: 404 };
  if (row.audit.status !== "done") return { ok: false, error: "This audit is not finished yet.", status: 404 };
  return { ok: true, row };
}

/** "Local SEO audit - Name - 2026-12-17.pdf" as a download header. */
export function attachment(name: string, finished: Date, ext: "pdf" | "docx") {
  const date = finished.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const file = `Local SEO audit - ${name} - ${date}.${ext}`;
  const ascii = file.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file)}`;
}
