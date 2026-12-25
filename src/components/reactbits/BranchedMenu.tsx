'use client';

// From React Bits (https://reactbits.dev, BranchedMenu, TS + Tailwind), MIT + Commons Clause.
// PitchGix: changed for the side menu. The active row has its own text and fill colours. Rows are links (real pages, open in a new tab, prefetch), the active
// row comes from the page instead of a click, icons are any ReactNode (no @hugeicons packages), a row can
// carry a badge, a section can have a button above its rows, and the demo items are gone. No trunk line or trunk marker (PitchGix); branches, traced line and folding as before.

import React, { useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';

export interface BranchedMenuChild {
  href: string;
  label: string;
  icon?: ReactNode;
  /** a count or dot after the label */
  badge?: ReactNode;
  active?: boolean;
  /** names for screen readers and the tooltip when the label alone is not enough */
  ariaLabel?: string;
}

export interface BranchedMenuItem {
  key: string;
  label: string;
  /** shown between the section name and its rows */
  top?: ReactNode;
  children: BranchedMenuChild[];
}

export interface BranchedMenuProps {
  items: BranchedMenuItem[];
  color?: string;
  accentColor?: string;
  lineColor?: string;
  /** rows that are not active, and the section names (default: a faint `color`) */
  mutedColor?: string;
  /** the active row's text and fill */
  activeColor?: string;
  activeFill?: string;
  rowHeight?: number;
  indent?: number;
  trunk?: number;
  radius?: number;
  lineWidth?: number;
  fontSize?: number;
  drawDuration?: number;
  foldDuration?: number;
  className?: string;
}

const PAD = 4;

const Chevron = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

const BranchedMenu: React.FC<BranchedMenuProps> = ({
  items,
  color = '#e2e8f0',
  accentColor = '#6ea8ff',
  lineColor = 'rgb(255 255 255 / 0.14)',
  mutedColor = `color-mix(in srgb, ${color} 62%, transparent)`,
  activeColor = accentColor,
  activeFill = `color-mix(in srgb, ${accentColor} 12%, transparent)`,
  rowHeight = 34,
  indent = 30,
  trunk = 10,
  radius = 8,
  lineWidth = 1.5,
  fontSize = 14,
  drawDuration = 400,
  foldDuration = 300,
  className = ''
}) => {
  // every section starts open; a folded one stays folded while the menu is on screen
  const [closed, setClosed] = useState<Set<string>>(() => new Set());

  const toggle = (key: string) => {
    const next = new Set(closed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setClosed(next);
  };

  const r = Math.max(0, Math.min(radius, rowHeight / 2 - 2, indent - trunk - 8));
  const endX = Math.max(trunk, indent - 6);
  const rowY = (k: number) => PAD + k * rowHeight + rowHeight / 2;
  const branch = (k: number) => `M ${trunk} ${rowY(k) - r} A ${r} ${r} 0 0 0 ${trunk + r} ${rowY(k)} H ${endX}`;
  const reach = (k: number) => `M ${trunk} 0 V ${rowY(k) - r} A ${r} ${r} 0 0 0 ${trunk + r} ${rowY(k)} H ${endX}`;
  const length = (k: number) => rowY(k) - r + (Math.PI * r) / 2 + (endX - trunk - r);

  return (
    <div
      className={`relative box-border flex w-full flex-col pl-1 leading-[1.2] tracking-[-0.01em] [color:var(--bm-ink)] [font-family:inherit] [font-size:var(--bm-font)] ${className}`}
      style={
        {
          '--bm-ink': color,
          '--bm-accent': accentColor,
          '--bm-line': lineColor,
          '--bm-font': `${fontSize / 16}rem`,
          '--bm-row': `${rowHeight}px`,
          '--bm-indent': `${indent}px`,
          '--bm-line-w': lineWidth,
          '--bm-draw': `${drawDuration}ms`,
          '--bm-muted': mutedColor,
          '--bm-on': activeColor,
          '--bm-on-fill': activeFill,
          '--bm-fold': `${foldDuration}ms`
        } as CSSProperties
      }
    >
      {items.map(item => {
        const kids = item.children;
        const isOpen = !closed.has(item.key);
        const bodyH = PAD * 2 + kids.length * rowHeight;
        const bodyId = `bm-${item.key}`;
        return (
          <div key={item.key} className="group/section flex flex-col" data-open={isOpen ? '' : undefined}>
            <button
              type="button"
              className="m-0 flex cursor-pointer items-center justify-between gap-2 rounded-md border-0 bg-transparent py-2 pr-2 text-left text-[0.6875rem] font-semibold uppercase tracking-[0.07em] outline-none [color:var(--bm-muted)] [font-family:inherit] [-webkit-tap-highlight-color:transparent] [transition:color_200ms_ease] hover:[color:var(--bm-ink)] focus-visible:[outline:1px_solid_color-mix(in_srgb,var(--bm-ink)_40%,transparent)] focus-visible:[outline-offset:3px]"
              aria-expanded={isOpen}
              aria-controls={bodyId}
              onClick={() => toggle(item.key)}
            >
              {item.label}
              <span className="inline-flex opacity-60 group-data-[open]/section:rotate-180 motion-safe:transition-transform motion-safe:duration-200" aria-hidden="true">
                <Chevron />
              </span>
            </button>
            <div className="grid [grid-template-rows:0fr] [transition:grid-template-rows_var(--bm-fold)_cubic-bezier(0.23,1,0.32,1)] group-data-[open]/section:[grid-template-rows:1fr] motion-reduce:transition-none">
              <div className="min-h-0 overflow-hidden">
                {item.top ? <div className="pt-1 pr-0.5 pb-1.5 pl-0.5" inert={!isOpen}>{item.top}</div> : null}
                <div id={bodyId} className="relative box-border py-1" style={{ height: bodyH }} inert={!isOpen}>
                  <svg
                    className="pointer-events-none absolute top-0 left-0 overflow-visible opacity-0 [transition:opacity_200ms_ease] group-data-[open]/section:opacity-100 group-data-[open]/section:[transition:opacity_250ms_ease_100ms]"
                    width={indent}
                    height={bodyH}
                    aria-hidden="true"
                  >
                    <path
                      className="fill-none [stroke:var(--bm-line)] [stroke-width:var(--bm-line-w)] [stroke-linecap:round] [stroke-linejoin:round]"
                      d={`M ${trunk} 0 V ${rowY(kids.length - 1) - r}`}
                    />
                    {kids.map((kid, k) => (
                      <path
                        key={kid.href}
                        className="fill-none [stroke:var(--bm-line)] [stroke-width:var(--bm-line-w)] [stroke-linecap:round] [stroke-linejoin:round]"
                        d={branch(k)}
                      />
                    ))}
                    {kids.map((kid, k) => (
                      <path
                        key={kid.href}
                        className="fill-none [stroke:var(--bm-accent)] [stroke-width:var(--bm-line-w)] [stroke-linecap:round] [stroke-linejoin:round] [transition:stroke-dashoffset_var(--bm-draw)_cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
                        d={reach(k)}
                        style={{ strokeDasharray: length(k), strokeDashoffset: kid.active ? 0 : length(k) }}
                      />
                    ))}
                  </svg>
                  {kids.map(kid => (
                    <Link
                      key={kid.href}
                      href={kid.href}
                      aria-current={kid.active ? 'page' : undefined}
                      aria-label={kid.ariaLabel}
                      data-active={kid.active ? '' : undefined}
                      className="relative isolate m-0 box-border flex w-full items-center gap-2.5 rounded-lg border-0 bg-transparent py-0 pr-2 text-left no-underline outline-none [height:var(--bm-row)] [padding-left:calc(var(--bm-indent)+8px)] before:absolute before:-z-10 before:inset-y-px before:left-[var(--bm-indent)] before:right-0 before:rounded-lg before:bg-current before:opacity-0 before:transition-opacity hover:before:opacity-[0.07] data-[active]:before:opacity-100! data-[active]:before:[background:var(--bm-on-fill)] motion-safe:active:[&>span]:scale-[0.97] [&>span]:transition-transform [color:var(--bm-muted)] [-webkit-tap-highlight-color:transparent] [transition:color_200ms_ease] hover:[color:var(--bm-ink)] data-[active]:font-medium data-[active]:[color:var(--bm-on)]! focus-visible:[outline:1px_solid_color-mix(in_srgb,var(--bm-ink)_40%,transparent)] focus-visible:[outline-offset:-1px]"
                    >
                      {kid.icon ? <span className="inline-flex flex-none" aria-hidden="true">{kid.icon}</span> : null}
                      <span className="min-w-0 flex-1 truncate">{kid.label}</span>
                      {kid.badge}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default BranchedMenu;
