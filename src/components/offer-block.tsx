// The sender's offer at the end of a report. No server code: the preview in their profile draws the same block.
import { offerButton, offerFor, type Offer, type OfferReport } from "@/lib/report-brand/rules";
import { cx } from "./ui";

/** What the sender offers, after everything else in the report. Nothing unless they wrote one for this kind of report. */
export function OfferBlock({ by, kind, className }: { by: { offer: Offer | null }; kind: OfferReport; className?: string }) {
  const o = offerFor(by, kind);
  if (!o) return null;
  return (
    <section aria-label={o.service} className={cx("break-inside-avoid rounded-2xl border border-[var(--pgx-card-border)] bg-brand-50/60 p-6 [print-color-adjust:exact] sm:p-8", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-700">Next step</p><h2 className="mt-1 break-words text-2xl font-semibold text-slate-900">{o.service}</h2></div>
        {o.price && <p className="break-words text-lg font-semibold text-slate-900">{o.price}</p>}
      </div>
      {o.includes.length > 0 && (
        <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm text-slate-800 sm:grid-cols-2">
          {o.includes.map((x, i) => <li key={i} className="flex min-w-0 gap-2"><svg viewBox="0 0 16 16" className="mt-1 size-3.5 shrink-0 text-brand-700" aria-hidden><path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="min-w-0 break-words">{x}</span></li>)}
        </ul>
      )}
      {(o.url || o.contact) && (
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          {o.url && <a href={o.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl bg-btn px-5 text-sm font-semibold text-btn-fg">{offerButton(o)}</a>}
          {o.contact && <p className="min-w-0 break-words text-sm text-slate-700">{o.contact}</p>}
        </div>
      )}
    </section>
  );
}
