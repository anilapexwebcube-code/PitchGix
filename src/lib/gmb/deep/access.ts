import "server-only";
// Which deep audit a download may fetch (its owner or an admin), and the short-lived signed address
// headless Chrome opens to make the PDF or the map pictures of the Word file.
import { requireTool } from "@/lib/auth";
import { sign, verify } from "@/lib/crypto";
import { UUID } from "@/lib/gmb/grid/access";
import { deepProgress, loadDeep, type LoadedDeep } from "./run";

export async function deepForDownload(url: URL): Promise<LoadedDeep | null> {
  const u = await requireTool("gmb_deep_audit");
  const id = url.searchParams.get("deep") ?? "";
  const l = UUID.test(id) ? await loadDeep(id, u) : null;
  return l && l.scan && deepProgress(l).done ? l : null;
}

const PURPOSE = "deep-pdf";
export function deepPrintLink(origin: string, id: string): string {
  const exp = Math.floor(Date.now() / 1000) + 300;
  return `${origin}/r/deep-print/${id}?exp=${exp}&sig=${sign(`${id}.${exp}`, PURPOSE)}`;
}
export const deepPrintValid = (id: string, exp: string, sig: string) =>
  UUID.test(id) && /^\d{9,11}$/.test(exp) && Number(exp) >= Date.now() / 1000 && verify(`${id}.${exp}`, PURPOSE, sig);

export function deepFile(l: LoadedDeep, ext: "pdf" | "docx") {
  const name = (l.deep.name || l.client.name).replace(/[\\/:*?"<>|]/g, " ");
  const file = `Deep GBP audit - ${name} - ${l.deep.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}.${ext}`;
  return `attachment; filename="${file.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "")}"; filename*=UTF-8''${encodeURIComponent(file)}`;
}
