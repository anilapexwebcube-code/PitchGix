// The top of the map pages. It is kept low, because the map below it fills the rest of the screen.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { CreditsText } from "./credits-line";
import { InlineIcon } from "@/components/icons";

export function ScanHeader({ title, note, actions, by }: { title: string; note?: string; actions?: ReactNode; by?: ReactNode }) {
  return (
    <header className="shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <Link href="/gmb/grid-scan" className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-800"><InlineIcon name="arrowLeft" />All scans</Link>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">{by}<Suspense fallback={null}><CreditsText /></Suspense></span>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="truncate text-xl font-bold leading-tight tracking-[-0.02em] text-slate-900" title={title}>{title}</h1>
          {note && <p className="truncate text-[0.8125rem] text-slate-500" title={note}>{note}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
