"use client";
// A picture of the real tool in a guide. A press shows it at full size.
import Image from "next/image";
import { useRef } from "react";
import { Icon } from "@/components/icons";

export function ShotFigure({ src, width, height, alt, caption }: { src: string; width: number; height: number; alt: string; caption: string }) {
  const full = useRef<HTMLDialogElement>(null);
  return (
    // pictures are taken at 1.5 times their size on screen: a narrow one stays narrow
    <figure className="mt-4" style={{ maxWidth: width / 1.5 }}>
      <button type="button" onClick={() => full.current?.showModal()} aria-label={`Show full size: ${alt}`}
        className="group relative block w-full cursor-zoom-in overflow-hidden rounded-xl border border-[var(--pgx-card-border)] bg-slate-50 shadow-[var(--pgx-card-shadow)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
        <Image src={src} width={width} height={height} alt={alt} sizes="(min-width: 1024px) 780px, 100vw" className="h-auto w-full" />
        <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-2.5 py-1 text-xs font-medium text-slate-700 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Icon name="expand" size={13} />Full size
        </span>
      </button>
      <figcaption className="mt-2 text-[0.8125rem] leading-5 text-slate-500">{caption}</figcaption>
      {/* a press anywhere closes it, and so does Escape */}
      <dialog ref={full} aria-label={alt} onClick={() => full.current?.close()} className="m-auto max-h-[94vh] max-w-[96vw] cursor-zoom-out overflow-auto rounded-xl border border-[var(--pgx-card-border)] bg-surface p-0 backdrop:bg-slate-950/70">
        <button type="button" aria-label="Close" className="sticky left-full top-3 z-10 mr-3 grid size-9 place-items-center rounded-lg border border-slate-300 bg-surface text-slate-700 shadow-sm"><Icon name="x" size={17} /></button>
        <Image src={src} width={width} height={height} alt={alt} sizes="96vw" className="-mt-9 h-auto max-w-none" style={{ width: `min(96vw, ${width}px)` }} />
      </dialog>
    </figure>
  );
}
