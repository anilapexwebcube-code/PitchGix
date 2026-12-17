"use client";
// What visitors see instead of the framework's plain error page.
import { useEffect } from "react";
import { Icon } from "./icons";
import { buttonClass } from "./ui";

export function ProblemPage({ error }: { error: unknown }) {
  useEffect(() => { console.error(error); }, [error]);
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <div className="grid min-h-[70vh] place-items-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-8 text-center shadow-[var(--pgx-card-shadow)]">
        <div className="mx-auto mb-4 grid size-11 place-items-center rounded-xl bg-amber-50 text-amber-700"><Icon name="alert" size={20} /></div>
        <h1 className="text-lg font-semibold text-slate-900">Something went wrong</h1>
        <p className="mt-2 text-sm text-slate-600">PitchGix may have been updated while this tab was open. Reload the page to continue.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" className={buttonClass("primary")} onClick={() => window.location.reload()}>Reload page</button>
          <a href="/home" className={buttonClass("secondary")}>Home page</a>
        </div>
        {digest && <p className="mt-5 font-mono text-xs text-slate-500">Error {digest}</p>}
      </div>
    </div>
  );
}
