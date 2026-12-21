"use client";
// Drives a running deep audit while this page is open: the checks and the map scan take turns.
// When the page is closed, the map scan goes on in the background; the checks wait for the page.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShimmerText } from "@/components/premium";
import type { DeepProgress } from "@/lib/gmb/deep/run";
import type { StepName } from "@/lib/gmb/types";
import { stepDeep } from "../actions";

const LABEL: Record<StepName, string> = {
  listing: "Google listing", rank: "Rank at the address", grid: "Small grid", website: "Website and structured data",
  ai: "AI crawler access", speed_mobile: "Mobile speed", speed_desktop: "Desktop speed",
};

export function DeepRunner({ id, start }: { id: string; start: DeepProgress }) {
  const router = useRouter();
  const [p, setP] = useState(start);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let gone = false;
    (async () => {
      let turn: "checks" | "scan" = "checks", misses = 0, keywordsDone = -1;
      while (!gone) {
        let next: DeepProgress | null;
        try { next = await stepDeep(id, turn); misses = 0; setOffline(false); }
        catch { if (gone) return; setOffline(true); await new Promise((r) => setTimeout(r, Math.min(30_000, 2000 * 2 ** misses++))); continue; }
        if (gone) return;
        if (!next) { router.refresh(); return; }
        setP(next);
        const k = next.scan ? next.scan.keywords.filter((x) => x.done >= x.total).length : -1;
        if (next.done) { router.refresh(); return; }
        // a keyword's map is ready: show it while the rest is measured
        if (k > keywordsDone && keywordsDone >= 0) router.refresh();
        keywordsDone = Math.max(keywordsDone, k);
        turn = turn === "checks" ? "scan" : "checks";
        if (next.scan?.wait) await new Promise((r) => setTimeout(r, Math.min(next.scan!.wait, 15) * 1000));
      }
    })();
    return () => { gone = true; };
  }, [id, router]);

  const c = p.checks, checksDone = c ? c.steps.length - c.pending.length : 0, checksTotal = c?.steps.length ?? 0;
  const s = p.scan, scanDone = s ? s.keywords.reduce((a, k) => a + k.done, 0) : null, scanTotal = s ? s.keywords.reduce((a, k) => a + k.total, 0) : null;
  const rows = [
    { label: "Profile, website, speed and AI checks", done: checksDone, total: checksTotal, now: c?.pending[0] ? LABEL[c.pending[0]] : null },
    { label: "Competitor listings and websites", done: p.rivals.read, total: p.rivals.total, now: null },
    ...(s ? [{ label: "Google Maps rank grid", done: scanDone!, total: scanTotal!, now: s.wait ? `Google asked for a short pause (${Math.ceil(s.wait / 60)} min)` : null }] : []),
  ];
  return (
    <div className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)]" aria-live="polite">
      <p className="font-semibold text-slate-900"><ShimmerText>Measuring everything…</ShimmerText></p>
      <p className="mt-1 text-sm text-slate-600">{offline ? "The connection dropped. Trying again…" : "Keep this page open for the checks. The report below fills in as each part finishes."}</p>
      <ul className="mt-4 space-y-3">
        {rows.filter((r) => r.total > 0).map((r) => {
          const pct = Math.floor((r.done / r.total) * 100);
          return (
            <li key={r.label} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-slate-800">{r.label}{r.now && r.done < r.total ? <span className="text-slate-500"> · {r.now}</span> : null}</span>
                <span className="tabular-nums text-slate-500">{r.done >= r.total ? "Done" : `${r.done} of ${r.total}`}</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={r.label}>
                <div className={r.done >= r.total ? "h-full rounded-full bg-emerald-500" : "h-full rounded-full bg-btn transition-[width] duration-500"} style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
