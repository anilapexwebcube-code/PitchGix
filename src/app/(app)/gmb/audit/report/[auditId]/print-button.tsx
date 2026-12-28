"use client";
// One click: the server makes the PDF (headless Chrome) or the Word file, and the browser saves it.
import { useState } from "react";
import { Button } from "@/components/ui";

const KINDS = {
  pdf: { path: "/api/gmb/pdf", label: "Download PDF", busy: "Making the PDF…", type: "pdf", what: "The PDF" },
  docx: { path: "/api/gmb/docx", label: "Download Word", busy: "Making the Word file…", type: "wordprocessingml", what: "The Word file" },
} as const;

/**
 * PDF and Word buttons for one report. `query` is "audit=<id>" (team) or "token=<share token>" (client link);
 * `paths` points them at another report's routes, such as the deep audit's.
 */
export function ReportDownloads({ query, paths, fallbackName = "Local SEO audit", small }: { query: string; paths?: { pdf: string; docx: string }; fallbackName?: string; /** quiet buttons for a row of a list */ small?: boolean }) {
  const [busy, setBusy] = useState<keyof typeof KINDS | null>(null);
  const [error, setError] = useState("");

  async function download(kind: keyof typeof KINDS) {
    const k = KINDS[kind];
    setBusy(kind);
    setError("");
    try {
      const res = await fetch(`${paths?.[kind] ?? k.path}${query && `?${query}`}`, { cache: "no-store" });
      if (!res.ok || !(res.headers.get("content-type") || "").includes(k.type)) {
        const body = await res.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || `${k.what} could not be made (HTTP ${res.status}).`);
      }
      const cd = res.headers.get("content-disposition") || "";
      const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/i.exec(cd)?.[1] || "") || /filename="([^"]+)"/i.exec(cd)?.[1] || `${fallbackName}.${kind}`;
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : `${k.what} could not be made.`);
    } finally {
      setBusy(null);
    }
  }

  const spin = <span className="inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />;
  return (
    <span className="inline-flex flex-col items-end gap-1 print:hidden">
      <span className="inline-flex gap-2">
        {(["pdf", "docx"] as const).map((kind) => (
          <Button key={kind} size={small ? "sm" : "md"} variant={small ? "ghost" : kind === "pdf" ? "primary" : "secondary"} onClick={() => download(kind)} disabled={busy != null}>
            {busy === kind ? <>{spin} {KINDS[kind].busy}</> : small ? KINDS[kind].label.replace("Download ", "") : KINDS[kind].label}
          </Button>
        ))}
      </span>
      {error && <span role="alert" className="max-w-sm text-right text-xs text-red-700">{error}</span>}
    </span>
  );
}
