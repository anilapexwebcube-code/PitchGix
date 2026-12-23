// Small pieces shared by the site audit pages and its client report.
import { CountUp } from "@/components/premium";
import { cx } from "@/components/ui";
import { SEVERITY } from "@/lib/site-audit/catalogue";
import type { Severity } from "@/lib/site-audit/types";
export { detailText, pathOf } from "@/lib/site-audit/detail";

export type Tone = "green" | "amber" | "red" | "neutral";
/** Health bands: 80 and up healthy, 60 and up needs work, below 60 poor. */
export const healthTone = (s: number | null | undefined): Tone => s == null ? "neutral" : s >= 80 ? "green" : s >= 60 ? "amber" : "red";
export const TONE_LABEL: Record<Tone, string> = { green: "Healthy", amber: "Needs improvement", red: "Poor health", neutral: "Not assessed" };
const TONE_COLOR: Record<Tone, string> = { green: "#10b981", amber: "#f59e0b", red: "#ef4444", neutral: "var(--pgx-track)" };
/** Grade bands for the nine area cards: 90 good, 70 fair, 50 needs work. */
export function gradeBand(s: number | null): { label: string; color: string; chip: string } {
  if (s == null) return { label: "Not measured", color: "var(--pgx-track)", chip: "bg-slate-100 text-slate-600" };
  if (s >= 90) return { label: "Good", color: "#10b981", chip: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" };
  if (s >= 70) return { label: "Fair", color: "#3b82f6", chip: "bg-blue-50 text-blue-700 ring-1 ring-blue-200" };
  if (s >= 50) return { label: "Needs work", color: "#f59e0b", chip: "bg-amber-50 text-amber-800 ring-1 ring-amber-200" };
  return { label: "Poor", color: "#ef4444", chip: "bg-red-50 text-red-700 ring-1 ring-red-200" };
}

export function HealthRing({ score, size = 56, stroke = 4.5, color, label }: { score: number | null; size?: number; stroke?: number; color?: string; label: string }) {
  const v = score == null ? 0 : Math.max(0, Math.min(1, score / 100));
  const c = color ?? TONE_COLOR[healthTone(score)];
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
        <circle cx="24" cy="24" r="20" fill="none" strokeWidth={stroke} style={{ stroke: "var(--pgx-track)" }} />
        {v > 0 && <circle className="pgx-ring" cx="24" cy="24" r="20" fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray="126"
          strokeDashoffset={Math.round(126 * (1 - v))} transform="rotate(-90 24 24)" style={{ stroke: c }} />}
      </svg>
      <span className={cx("absolute inset-0 grid place-items-center font-mono font-semibold tabular-nums text-slate-900", size >= 120 ? "text-4xl" : size >= 80 ? "text-2xl" : "text-sm")} aria-hidden>
        {score == null ? "–" : <CountUp to={score} duration={1.1} />}
      </span>
    </span>
  );
}

const SEV_CLASS: Record<Severity, string> = {
  critical: "bg-red-600 text-white",
  high: "bg-orange-100 text-orange-800 ring-1 ring-orange-300 dark:bg-orange-500/15 dark:text-orange-300",
  medium: "bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300",
  low: "bg-slate-100 text-slate-700 ring-1 ring-[var(--pgx-card-border)]",
};
export const SEV_DOT: Record<Severity, string> = { critical: "#dc2626", high: "#f97316", medium: "#f59e0b", low: "#94a3b8" };

export function SevBadge({ sev }: { sev: Severity | null }) {
  if (!sev) return <span title="The evidence for this one is disputed, so it is left out of the counts." className="inline-flex shrink-0 items-center rounded-full bg-slate-100 px-2 py-0.5 text-[0.6875rem] font-semibold text-slate-600 ring-1 ring-[var(--pgx-card-border)]">Disputed</span>;
  return <span title={SEVERITY[sev].means} className={cx("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold", SEV_CLASS[sev])}>{SEVERITY[sev].label}</span>;
}

/** "a few seconds ago", "3 min ago", "2 days ago" */
export function ago(d: Date | string | null | undefined): string {
  if (!d) return "";
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const days = Math.round(s / 86400);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

