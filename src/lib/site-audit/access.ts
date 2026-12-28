import "server-only";
// Which finished site audit a download may fetch (its owner or an admin, or anyone with its client link),
// and the short-lived signed address headless Chrome opens to make the PDF.
import { eq } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { sign, verify } from "@/lib/crypto";
import { isUuid } from "@/lib/scope";
import { loadProject } from "./run";
import { linkOpen } from "@/lib/share-links/visit";

export async function loadDone(runId: string) {
  const [run] = await db.select().from(t.siteRuns).where(eq(t.siteRuns.id, runId));
  if (!run || run.status !== "done") return null;
  const [project] = await db.select().from(t.siteProjects).where(eq(t.siteProjects.id, run.projectId));
  return project ? { run, project } : null;
}
export type DoneRun = NonNullable<Awaited<ReturnType<typeof loadDone>>>;

export async function siteForDownload(url: URL): Promise<DoneRun | null> {
  const token = url.searchParams.get("token");
  if (token) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
    const [row] = await db.select({ id: t.siteRuns.id }).from(t.siteRuns).where(eq(t.siteRuns.shareToken, token)).limit(1);
    if (!row || !(await linkOpen(token)) || !(await consumeRateLimit(`site-share-file:${row.id}`, { max: 20, windowMin: 60, lockMin: 60 }))) return null;
    return loadDone(row.id);
  }
  const u = await requireTool("gmb_site_audit");
  const id = url.searchParams.get("run") ?? "";
  if (!isUuid(id)) return null;
  const l = await loadDone(id);
  return l && (await loadProject(l.project.id, u)) ? l : null;
}

const PURPOSE = "site-pdf";
export function sitePrintLink(origin: string, id: string): string {
  const exp = Math.floor(Date.now() / 1000) + 300;
  return `${origin}/r/site-print/${id}?exp=${exp}&sig=${sign(`${id}.${exp}`, PURPOSE)}`;
}
export const sitePrintValid = (id: string, exp: string, sig: string) =>
  isUuid(id) && /^\d{9,11}$/.test(exp) && Number(exp) >= Date.now() / 1000 && verify(`${id}.${exp}`, PURPOSE, sig);

export function siteFile(l: DoneRun, ext: string) {
  const name = (l.project.settings.businessName || l.project.domain).replace(/[\\/:*?"<>|]/g, " ");
  const file = `Site audit - ${name} - ${(l.run.finishedAt ?? l.run.createdAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}.${ext}`;
  return `attachment; filename="${file.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "")}"; filename*=UTF-8''${encodeURIComponent(file)}`;
}
