"use client";
// Runs the automatic checks of a new audit one by one and refreshes the page as each finishes.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { StepName } from "@/lib/gmb/types";
import { runAuditStep } from "../../actions";

const LABEL: Record<StepName, string> = {
  listing: "Google listing (details, hours, attributes)",
  rank: "Rank at the business address, each search term",
  grid: "Map visibility: 25 points around the address",
  website: "Website, sitemap and structured data",
  ai: "AI and search crawler access",
  speed_mobile: "Mobile speed (Google PageSpeed)",
  speed_desktop: "Desktop speed (Google PageSpeed)",
};

export function AuditRunner({ auditId, pending, steps }: { auditId: string; pending: StepName[]; steps: StepName[] }) {
  const router = useRouter();
  const [left, setLeft] = useState(pending);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      let todo = [...pending];
      // if nothing is left (all steps stored, score not saved yet) one call finishes the audit
      if (!todo.length) todo = [steps[0] ?? "website"];
      while (todo.length) {
        const step = todo[0];
        try {
          const r = await runAuditStep(auditId, step);
          if (!r.ok) { setError(r.error || "The audit could not continue."); return; }
          todo = r.pending;
          setLeft(r.pending);
          if (r.done) break;
        } catch {
          setError("The connection dropped. Reload the page to continue where it stopped.");
          return;
        }
      }
      router.refresh();
    })();
  }, [auditId, pending, steps, router]);

  const all = steps;
  return (
    <div className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)]" aria-live="polite">
      <p className="font-semibold text-slate-900">Running the automatic checks…</p>
      <p className="mt-1 text-sm text-slate-500">Keep this page open. It usually takes one to two minutes.</p>
      <ul className="mt-4 space-y-2 text-sm">
        {all.map((s) => {
          const done = !left.includes(s);
          const current = !done && left[0] === s;
          return (
            <li key={s} className="flex items-center gap-3">
              <span className={done ? "text-emerald-600" : current ? "text-brand-600" : "text-slate-300"} aria-hidden>
                {done ? "✓" : current ? <span className="inline-block size-3 animate-spin rounded-full border-2 border-current border-t-transparent align-middle" /> : "○"}
              </span>
              <span className={done ? "text-slate-700" : current ? "font-medium text-slate-900" : "text-slate-500"}>{LABEL[s]}</span>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
