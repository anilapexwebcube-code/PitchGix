"use client";
// Small parts the Reviews pages share: a dialog, a time in the reader's own time zone, the list of problems
// under a text, and a hook that runs a server action and says how it went.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import type { Problems } from "@/lib/gmb/reviews/rules";

const never = () => () => {};

/** A date and time as the reader's own clock shows it. The server prints UTC, and the browser corrects it. */
export function LocalTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(never, () => format(iso), () => format(iso, "UTC"));
  return <time dateTime={iso}>{text}</time>;
}
const format = (iso: string, timeZone?: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone }).format(new Date(iso));

/** "12 Dec 2026"; "about 12 Dec 2026" when Google Maps only said "2 weeks ago". */
export const reviewDay = (at: string | null, exact: boolean) => (at ? `${exact ? "" : "about "}${new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(at))}` : "");

type Result = { ok: true } | { ok: false; error: string };

/** Runs a server action: `busy` names what is running, errors come up as a toast. Returns the answer when it worked. */
export function useRun() {
  const [busy, setBusy] = useState("");
  const run = useCallback(async <T extends Result>(name: string, work: () => Promise<T>, done?: string): Promise<Extract<T, { ok: true }> | null> => {
    setBusy(name);
    try {
      const r = await work();
      if (!r.ok) { toast.error(r.error); return null; }
      if (done) toast.success(done);
      return r as Extract<T, { ok: true }>;
    } catch { toast.error("We couldn't reach the server. Check your connection and try again."); return null; } finally { setBusy(""); }
  }, []);
  return { busy, run };
}

export async function copyText(text: string, done = "Copied.") {
  try { await navigator.clipboard.writeText(text); toast.success(done); return true; } catch { toast.error("Your browser did not allow copying. Select the text and copy it yourself."); return false; }
}

export function ProblemList({ problems, className }: { problems: Problems; className?: string }) {
  if (!problems.blocking.length && !problems.warnings.length) return null;
  return (
    <ul className={cx("space-y-1 text-xs leading-5", className)}>
      {problems.blocking.map((m) => <li key={m} className="flex gap-1.5 text-red-700 dark:text-red-300"><Icon name="alert" size={13} className="mt-0.5 shrink-0" />{m}</li>)}
      {problems.warnings.map((m) => <li key={m} className="flex gap-1.5 text-amber-800 dark:text-amber-300"><Icon name="alert" size={13} className="mt-0.5 shrink-0" />{m}</li>)}
    </ul>
  );
}

export function Dialog({ title, description, onClose, children, wide }: { title: string; description?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={cx("pgx-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-0 text-slate-900 shadow-2xl", wide ? "max-w-4xl" : "max-w-2xl")}>
      <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4">
        <div><h2 className="text-base font-semibold">{title}</h2>{description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}</div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500"><Icon name="x" size={18} /></button>
      </header>
      <div className="overflow-x-clip p-5">{children}</div>
    </dialog>
  );
}
