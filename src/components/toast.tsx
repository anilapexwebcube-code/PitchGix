"use client";
// Small corner messages ("Saved", "Reply sent") that leave by themselves.
import { useEffect, useState } from "react";

type Toast = { id: number; text: string; tone: "ok" | "error" };
const EVENT = "pgx-toast";
let seq = 0;

/** Shows a corner message from anywhere on the client. */
export function toast(text: string, tone: Toast["tone"] = "ok") {
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: { id: ++seq, text, tone } }));
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<Toast>).detail;
      setItems((xs) => [...xs.slice(-2), t]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), Math.min(10_000, (t.tone === "error" ? 6000 : 3200) + t.text.length * 40));
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2">
      {items.map((t) => (
        <div key={t.id} className="pgx-toast pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl border border-white/10 bg-[#0f172a] px-4 py-2.5 text-sm text-white shadow-[0_14px_28px_-10px_rgb(2_6_23/.55)]">
          <span className={`grid size-5 shrink-0 place-items-center rounded-full ${t.tone === "ok" ? "bg-emerald-500" : "bg-[#dc2626]"}`} aria-hidden>
            {t.tone === "ok"
              ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
              : <span className="text-xs font-bold">!</span>}
          </span>
          {t.text}
        </div>
      ))}
    </div>
  );
}
