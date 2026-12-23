"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";

/** CSV and PDF. `query` is "scan=<id>" (team) or "token=<share token>" (client link). */
export function Downloads({ query }: { query: string }) {
  const [busy, setBusy] = useState(false);
  async function pdf() {
    setBusy(true);
    try {
      const res = await fetch(`/api/gmb/grid-pdf?${query}`, { cache: "no-store" });
      if (!res.ok || !res.headers.get("content-type")?.includes("pdf")) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error || "The PDF could not be made. Try again.");
      const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/i.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "") || "Map rank grid.pdf";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) { toast.error(e instanceof Error ? e.message : "The PDF could not be made. Try again."); }
    finally { setBusy(false); }
  }
  return (
    <>
      <a href={`/api/gmb/grid-csv?${query}`} download className="pgx-press inline-flex h-9 items-center rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">CSV</a>
      <Button type="button" variant="secondary" disabled={busy} onClick={pdf}>{busy ? "Making the PDF…" : "PDF"}</Button>
    </>
  );
}
