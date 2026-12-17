"use client";
// Drives a running scan while this page is open, and shows how far it is. When the page is closed the cron carries on.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { InlineAction } from "@/components/forms";
import type { Progress } from "@/lib/gmb/grid/run";
import { stepAction, stopAction } from "../actions";

const finished = (p: Progress) => p.keywords.filter((k) => k.done >= k.total).length;

export function ScanRunner({ id, keywords, start }: { id: string; keywords: string[]; start: Progress }) {
  const router = useRouter();
  const [p, setP] = useState(start);
  const [offline, setOffline] = useState(false);
  const ready = useRef(finished(start));

  useEffect(() => {
    let gone = false;
    (async () => {
      let before = -1, misses = 0;
      while (!gone) {
        let next: Progress | null;
        try { next = await stepAction(id); misses = 0; setOffline(false); }
        catch { if (gone) return; setOffline(true); await new Promise((r) => setTimeout(r, Math.min(30_000, 2000 * 2 ** misses++))); continue; }
        if (gone) return;
        if (!next) { router.refresh(); return; }
        setP(next);
        // a keyword is ready: show its map while the others are still scanned
        if (next.status === "done" || finished(next) > ready.current) { ready.current = finished(next); router.refresh(); }
        if (next.status === "done") return;
        const n = next.keywords.reduce((s, k) => s + k.done, 0);
        // someone else is working on it, or Google asked for a pause: look again later
        await new Promise((r) => setTimeout(r, next.wait ? Math.min(next.wait, 15) * 1000 : n === before ? 3000 : 50));
        before = n;
      }
    })();
    return () => { gone = true; };
  }, [id, router]);

  const done = p.keywords.reduce((s, k) => s + k.done, 0), total = p.keywords.reduce((s, k) => s + k.total, 0) || 1, pct = Math.floor((done / total) * 100);
  const now = p.keywords.findIndex((k) => k.done < k.total);
  return (
    <div className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-slate-900">Scanning the grid</p>
          <p className="mt-1 text-sm text-slate-600" aria-live="polite">
            {offline ? "The connection dropped. Trying again…" : p.wait ? `Google asked for a short break. The scan goes on by itself in about ${Math.max(1, Math.ceil(p.wait / 60))} min.`
              : now >= 0 ? `Searching Google Maps for “${keywords[now]}” from ${p.keywords[now].total} points.` : "Finishing…"}
          </p>
        </div>
        <InlineAction action={stopAction} fields={{ id }} label="Stop scan" variant="danger"
          confirm={{ title: "Stop this scan?", message: "The points searched so far are kept. The rest are marked as not measured.", confirmLabel: "Stop scan", tone: "danger" }} />
      </div>
      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Scan progress">
        <div className="h-full rounded-full bg-btn transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 flex justify-between text-xs tabular-nums text-slate-500"><span>{done} of {total} searches</span><span>{pct}%</span></p>
      <p className="mt-1 text-xs text-slate-500">You can leave this page: the scan goes on in the background, more slowly.</p>
    </div>
  );
}
