"use client";
// Tells the teammate whether this browser has the PitchGix extension (it answers a ping).
import { useEffect, useState } from "react";
import { Notice } from "@/components/ui";

export function ExtensionStatus({ latest }: { latest: string }) {
  const [v, setV] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const id = Math.random().toString(36).slice(2);
    const h = (e: MessageEvent) => {
      const m = e.data as Record<string, unknown> | null;
      if (e.source === window && m && m.source === "pgx-ext" && m.type === "pong" && m.id === id) setV(String(m.version || "1"));
    };
    window.addEventListener("message", h);
    const timer = setTimeout(() => setV((x) => (x === undefined ? null : x)), 1200);
    window.postMessage({ source: "pgx-page", type: "ping", id }, location.origin);
    return () => { window.removeEventListener("message", h); clearTimeout(timer); };
  }, []);
  if (v === undefined) return <p className="text-xs text-slate-500">Looking for the extension in this browser…</p>;
  if (!v) return <Notice tone="amber">Not found in this browser yet. After installing, refresh this page.</Notice>;
  const older = v.split(".").map(Number).some((n, i, a) => {
    const l = latest.split(".").map(Number);
    return a.slice(0, i).every((x, j) => x === l[j]) && n < (l[i] ?? 0);
  });
  return older
    ? <Notice tone="amber">Version {v} is installed; {latest} is out. Download it again, replace the folder, and click the reload icon on the extension in chrome://extensions.</Notice>
    : <Notice tone="green">Installed in this browser (version {v}), the latest.</Notice>;
}
