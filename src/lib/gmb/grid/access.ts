import "server-only";
// Which scan a download link may fetch: its owner or an admin (signed in, ?scan=<id>) or the client (?token=<share token>).
import { and, eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { sign, verify } from "@/lib/crypto";
import { loadScan, type LoadedScan } from "./run";
import { linkOpen } from "@/lib/share-links/visit";

export const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function sharedScan(token: string): Promise<LoadedScan | null> {
  if (!TOKEN.test(token)) return null;
  const [row] = await db.select({ id: t.gridScans.id }).from(t.gridScans).where(and(eq(t.gridScans.shareToken, token), eq(t.gridScans.status, "done")));
  return row ? loadScan(row.id, null) : null;
}

export async function scanForDownload(url: URL): Promise<LoadedScan | null> {
  const token = url.searchParams.get("token");
  if (token) return (await linkOpen(token)) ? sharedScan(token) : null;
  const u = await requireTool("gmb_grid_scan");
  const id = url.searchParams.get("scan") ?? "";
  const row = UUID.test(id) ? await loadScan(id, u) : null;
  return row?.scan.status === "done" ? row : null;
}

// the short-lived signed address headless Chrome opens to make the PDF
const PURPOSE = "grid-pdf";
export function gridPrintLink(origin: string, id: string): string {
  const exp = Math.floor(Date.now() / 1000) + 300;
  return `${origin}/r/grid-print/${id}?exp=${exp}&sig=${sign(`${id}.${exp}`, PURPOSE)}`;
}
export const gridPrintValid = (id: string, exp: string, sig: string) =>
  UUID.test(id) && /^\d{9,11}$/.test(exp) && Number(exp) >= Date.now() / 1000 && verify(`${id}.${exp}`, PURPOSE, sig);

export function gridFile(scan: LoadedScan["scan"], ext: "pdf" | "csv") {
  const file = `Map rank grid - ${scan.config.business.name.replace(/[\\/:*?"<>|]/g, " ")} - ${scan.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}.${ext}`;
  return `attachment; filename="${file.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "")}"; filename*=UTF-8''${encodeURIComponent(file)}`;
}
