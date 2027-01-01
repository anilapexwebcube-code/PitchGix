// Shared UI primitives (server-safe: no hooks here; Stat renders the client GlowCard from premium.tsx).
import Link from "next/link";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { GlowCard } from "./premium";
import { Icon, InlineIcon } from "./icons";
import { ColumnTable } from "./column-table";
import { sortHref, type Dir, type SortState } from "@/lib/sort";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "danger" | "danger-solid" | "ghost";
const btnBase = "pgx-press inline-flex items-center justify-center gap-1.5 rounded-[var(--pgx-r-ctl)] font-medium disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 whitespace-nowrap";
const btnVariant: Record<Variant, string> = {
  primary: "bg-btn text-btn-fg shadow-[var(--pgx-btn-shadow)] hover:bg-btn-hover hover:shadow-[var(--pgx-btn-shadow-hover)]",
  secondary: "bg-surface text-slate-700 border border-slate-300 shadow-[0_1px_2px_rgb(15_23_42/.05)] hover:bg-slate-50 hover:border-slate-400",
  danger: "bg-red-50 text-red-700 border border-red-200 hover:bg-red-600 hover:text-white hover:border-red-600 focus-visible:outline-red-500",
  "danger-solid": "bg-[#dc2626] text-white hover:bg-[#b91c1c] hover:shadow-[0_6px_16px_-6px_rgb(220_38_38/.55)] focus-visible:outline-red-500",
  ghost: "bg-slate-100 text-slate-700 border border-line hover:bg-slate-200 hover:text-slate-900",
};
const btnSize = { sm: "h-8 px-3 text-xs", md: "h-9 px-2.5 text-sm" };

export function buttonClass(variant: Variant = "primary", size: "sm" | "md" = "md") {
  return cx(btnBase, btnVariant[variant], btnSize[size]);
}

export function Button({ variant = "primary", size = "md", className, ...p }: ComponentProps<"button"> & { variant?: Variant; size?: "sm" | "md" }) {
  return <button {...p} className={cx(buttonClass(variant, size), className)} />;
}

export function LinkButton({ variant = "primary", size = "md", className, ...p }: ComponentProps<typeof Link> & { variant?: Variant; size?: "sm" | "md" }) {
  return <Link {...p} className={cx(buttonClass(variant, size), className)} />;
}

const field = "block rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-3 text-sm text-slate-900 shadow-[0_1px_2px_rgb(15_23_42/.04)] transition-[border-color,box-shadow] placeholder:text-slate-500 hover:border-slate-400 focus:border-brand-500 focus:outline-none focus:ring-3 focus:ring-brand-100 disabled:bg-slate-50";
// Default size only when the caller gives none: two width (or height) classes on one element
// do not override each other by order, so "w-full" would silently win over a passed "w-48".
const sized = (c: string | undefined, h: string) => cx(
  !/(^|\s)(sm:|md:|lg:)?w-/.test(c ?? "") && "w-full",
  h && !/(^|\s)h-/.test(c ?? "") && h,
);
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input {...p} className={cx(field, sized(className, "h-9"), className)} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea {...p} className={cx(field, sized(className, ""), "py-2", className)} />;
// The key: after a save React resets the form, and a <select> goes back to the option it first had, not to the one
// just saved (the next save would then undo it). A new saved value makes a new <select>, which starts on it.
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select key={String(p.defaultValue ?? "")} {...p} className={cx(field, sized(className, "h-9"), "pr-8", className)} />;

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Check({ name, label, description, defaultChecked, value = "on" }: { name: string; label: ReactNode; description?: ReactNode; defaultChecked?: boolean; value?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="mt-0.5" />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {description && <span className="block text-xs text-slate-500">{description}</span>}
      </span>
    </label>
  );
}

export function Card({ title, description, actions, children, className, padded = true, lift }: {
  title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; padded?: boolean; lift?: boolean;
}) {
  return (
    <section className={cx("rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]", !padded && "overflow-clip", lift && "pgx-lift", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            {title && <h2 className="text-[0.9375rem] font-semibold text-slate-900">{title}</h2>}
            {description && <p className="mt-0.5 text-[0.8125rem] text-slate-500">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

/** A Card whose body opens and closes from a "Show / Hide" button in its header (no script needed). */
export function CollapsibleCard({ title, description, children, defaultOpen = false, className, id }: {
  title: ReactNode; description?: ReactNode; children?: ReactNode; defaultOpen?: boolean; className?: string; id?: string;
}) {
  return (
    <details id={id} open={defaultOpen} className={cx("group scroll-mt-20 rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]", className)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-5 py-4 group-open:rounded-b-none group-open:border-b group-open:border-line [&::-webkit-details-marker]:hidden">
        <div>
          <h2 className="text-[0.9375rem] font-semibold text-slate-900">{title}</h2>
          {description && <p className="mt-0.5 text-[0.8125rem] text-slate-500">{description}</p>}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-surface px-3 py-1.5 text-[0.8125rem] font-medium text-slate-700 hover:border-slate-300 hover:text-slate-900">
          <span className="group-open:hidden">Show details</span>
          <span className="hidden group-open:inline">Hide details</span>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" className="transition-transform group-open:rotate-180" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
        </span>
      </summary>
      <div className="p-5">{children}</div>
    </details>
  );
}

/** `by`: who added the item, shown to admins only (see components/owner.tsx). */
export function PageHeader({ title, description, actions, back, eyebrow, by }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string }; eyebrow?: ReactNode; by?: ReactNode }) {
  return (
    <div className="mb-6">
      {back && <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-slate-800"><InlineIcon name="arrowLeft" />{back.label}</Link>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {eyebrow && <p className="mb-1 text-[0.8125rem] text-slate-500">{eyebrow}</p>}
          <h1 className="text-[1.625rem] font-bold leading-tight tracking-[-0.02em] text-slate-900">{title}</h1>
          {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
          {by && <div className="mt-2 empty:hidden">{by}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

type Tone = "gray" | "green" | "blue" | "amber" | "red" | "violet";
const tones: Record<Tone, string> = {
  gray: "bg-slate-100 text-slate-700",
  green: "bg-emerald-50 text-emerald-700",
  blue: "bg-sky-50 text-sky-700",
  amber: "bg-amber-50 text-amber-800",
  red: "bg-red-50 text-red-700",
  violet: "bg-violet-50 text-violet-700",
};
const dots: Record<Tone, string> = {
  gray: "bg-slate-400", green: "bg-emerald-500", blue: "bg-sky-500", amber: "bg-amber-500", red: "bg-red-500", violet: "bg-violet-500",
};
export function Badge({ tone = "gray", children, title, dot }: { tone?: Tone; children: ReactNode; title?: string; dot?: boolean }) {
  return (
    <span title={title} className={cx("pgx-label inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", tones[tone])}>
      {dot && <span className={cx("size-1.5 rounded-full", dots[tone])} aria-hidden />}{children}
    </span>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  active: "green", sent: "blue", completed: "gray", draft: "gray", paused: "amber", error: "red", failed: "red",
  bounced: "red", unsubscribed: "amber", replied: "violet", stopped: "gray", skipped: "gray", invalid: "red",
};
export const StatusBadge = ({ status, title }: { status: string; title?: string }) =>
  <Badge tone={STATUS_TONE[status] || "gray"} title={title} dot>{status.replace(/_/g, " ")}</Badge>;

/** Pass `id` to let people resize and hide columns (saved per browser under that id). */
export function Table({ children, id }: { children: ReactNode; id?: string }) {
  const table = <table className="pgx-table w-full text-left text-sm">{children}</table>;
  return id ? <ColumnTable id={id}>{table}</ColumnTable> : <div className="relative overflow-x-auto">{table}</div>;
}
const thClass = "pgx-th whitespace-nowrap border-b border-[var(--pgx-card-border)] bg-[var(--pgx-thead)] text-xs font-semibold uppercase text-[var(--pgx-thead-fg)]";
export const Th = ({ children, className }: { children?: ReactNode; className?: string }) =>
  <th scope="col" className={cx(thClass, "px-4 py-2.5", className)}>{children}<span className="pgx-grip" aria-hidden /></th>;

/** A heading that sorts the table in one click; clicking it again flips the order. */
export function SortTh({ children, k, s, first = "asc", className }: { children: ReactNode; k: string; s: SortState; first?: Dir; className?: string }) {
  const on = s.key === k;
  const right = className?.includes("text-right");
  return (
    <th scope="col" aria-sort={on ? (s.dir === "asc" ? "ascending" : "descending") : undefined} className={cx(thClass, className)}>
      <Link href={sortHref(s, k, first)} scroll={false} title={`Sort by ${typeof children === "string" ? children.toLowerCase() : "this column"}`}
        className={cx("group/sort flex items-center gap-1 px-4 py-2.5 hover:text-slate-900", right && "flex-row-reverse", on && "text-brand-700")}>
        {children}
        <Icon name={on ? (s.dir === "asc" ? "sortUp" : "sortDown") : "sortBoth"} size={12} strokeWidth={2.4}
          className={cx("shrink-0", on ? "opacity-100" : "opacity-0 group-hover/sort:opacity-60 group-focus-visible/sort:opacity-60")} />
      </Link>
      <span className="pgx-grip" aria-hidden />
    </th>
  );
}
export const Td = ({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) =>
  <td colSpan={colSpan} className={cx("border-b border-line px-4 py-3 align-middle text-slate-700", className)}>{children}</td>;

export function EmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon name="sparkle" size={20} /></div>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

type RingColor = "brand" | "violet" | "green" | "amber" | "red";
const RING: Record<RingColor, string> = { brand: "var(--pgx-chart)", violet: "#8b5cf6", green: "#10b981", amber: "#f59e0b", red: "#ef4444" };

/** A gauge ring, 0 to 1 filled. */
export function Ring({ value, color = "brand", size = 56, label }: { value: number; color?: RingColor; size?: number; label?: string }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="shrink-0">
      <circle cx="24" cy="24" r="20" fill="none" strokeWidth="5" style={{ stroke: "var(--pgx-track)" }} />
      {v > 0 && <circle className="pgx-ring" cx="24" cy="24" r="20" fill="none" strokeWidth="5" strokeLinecap="round" strokeDasharray="126"
        strokeDashoffset={Math.round(126 * (1 - v))} transform="rotate(-90 24 24)" style={{ stroke: RING[color] }} />}
    </svg>
  );
}

/** KPI card: label, big number, a short note; with `ring` a gauge on the left. */
export function Stat({ label, value, sub, tone, ring, ringColor, ringLabel, delta, className, style }: {
  label: string; value: ReactNode; sub?: ReactNode; tone?: "default" | "good" | "bad";
  ring?: number; ringColor?: RingColor; ringLabel?: string; delta?: { text: string; good: boolean; up?: boolean } | null; className?: string; style?: CSSProperties;
}) {
  return (
    <GlowCard near={false} style={{ "--spotlight-card-border": "var(--pgx-kpi-border)", "--spotlight-card-shadow": "0 1px 2px rgb(15 23 42 / .04)", ...style } as CSSProperties}
      className={cx("pgx-lift pgx-rise flex items-center gap-4 p-5", className)}>
      {ring !== undefined && <Ring value={ring} color={ringColor} label={ringLabel} />}
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-[.06em] text-slate-500">{label}</p>
        <p className={cx("mt-1 font-mono text-[1.75rem] font-semibold leading-[1.15] tracking-[-0.03em] tabular-nums", tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-red-600" : "text-slate-900")}>{value}</p>
        {(sub || delta) && (
          <p className="mt-1 text-xs text-slate-500">
            {delta && <span className={cx("mr-1 font-semibold", delta.good ? "text-emerald-700" : "text-red-700")}>{delta.up !== undefined && <><span className="sr-only">{delta.up ? "Up " : "Down "}</span><InlineIcon name={delta.up ? "sortUp" : "sortDown"} className="mr-0.5" /></>}{delta.text}</span>}{sub}
          </p>
        )}
      </div>
    </GlowCard>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("pgx-shimmer rounded-lg", className)} />;
}

export function PanelSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-5 shadow-[var(--pgx-card-shadow)]">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-5 w-full" />)}
    </div>
  );
}

export function Notice({ tone = "blue", children }: { tone?: "blue" | "amber" | "red" | "green"; children: ReactNode }) {
  const c = { blue: "border-sky-200 bg-sky-50 text-sky-900", amber: "border-amber-200 bg-amber-50 text-amber-900", red: "border-red-200 bg-red-50 text-red-800", green: "border-emerald-200 bg-emerald-50 text-emerald-900" }[tone];
  return <div className={cx("rounded-xl border px-4 py-3 text-sm", c)}>{children}</div>;
}

export const pct = (n: number, d: number) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : "-");

export function fmtDate(d: Date | string | null | undefined, tz?: string) {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz });
}
