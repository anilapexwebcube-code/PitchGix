"use client";
// One click: the server makes the PDF (headless Chrome) and the browser saves it.
import { useState } from "react";
import { Button } from "@/components/ui";

export function PdfButton({ href, variant = "secondary" }: { href: string; variant?: "primary" | "secondary" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(href, { cache: "no-store" });
      if (!res.ok || !(res.headers.get("content-type") || "").includes("pdf")) {
        const body = await res.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || `The PDF could not be made (HTTP ${res.status}).`);
      }
      const cd = res.headers.get("content-disposition") || "";
      const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/i.exec(cd)?.[1] || "") || /filename="([^"]+)"/i.exec(cd)?.[1] || "Local SEO audit.pdf";
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The PDF could not be made.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1 print:hidden">
      <Button variant={variant} onClick={download} disabled={busy}>
        {busy ? <><span className="inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> Making the PDF…</> : "Download PDF"}
      </Button>
      {error && <span role="alert" className="max-w-xs text-right text-xs text-red-700">{error}</span>}
    </span>
  );
}
