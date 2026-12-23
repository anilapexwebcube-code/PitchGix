// Small pieces of the Businesses hub. Server-safe: no hooks.
import { bandColor } from "@/lib/gmb/grid/stats";
import { cx } from "@/components/ui";
import { CountUp } from "@/components/premium";
import { InlineIcon } from "@/components/icons";

/** "4.8 ★ (120)" in Google's own colours, or nothing. */
export function Rating({ rating, reviews, className }: { rating: number | null; reviews: number | null; className?: string }) {
  if (rating == null) return null;
  return (
    <span className={cx("inline-flex items-center gap-1 text-xs text-slate-600", className)}>
      <span className="font-semibold text-slate-800">{rating.toFixed(1)}</span>
      <svg width="12" height="12" viewBox="0 0 20 20" aria-hidden className="text-amber-400"><path fill="currentColor" d="M10 1.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6L10 15l-5.4 3 1.2-6L1.3 7.8l6.1-.7z" /></svg>
      {reviews != null && <span className="tabular-nums">({reviews.toLocaleString("en-IN")})</span>}
      <span className="sr-only">stars{reviews != null ? `, ${reviews} reviews` : ""}</span>
    </span>
  );
}

/** Map score out of 50 as a ring, with the number inside. */
export function ScoreRing({ score, max = 50, size = 64, label }: { score: number | null; max?: number; size?: number; label: string }) {
  const v = score == null ? 0 : Math.max(0, Math.min(1, score / max));
  const color = score == null ? "var(--pgx-track)" : v >= 0.6 ? "#10b981" : v >= 0.3 ? "#f59e0b" : "#ef4444";
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
        <circle cx="24" cy="24" r="20" fill="none" strokeWidth="4.5" style={{ stroke: "var(--pgx-track)" }} />
        {v > 0 && <circle className="pgx-ring" cx="24" cy="24" r="20" fill="none" strokeWidth="4.5" strokeLinecap="round" strokeDasharray="126"
          strokeDashoffset={Math.round(126 * (1 - v))} transform="rotate(-90 24 24)" style={{ stroke: color }} />}
      </svg>
      <span className="absolute inset-0 grid place-items-center font-mono text-sm font-semibold tabular-nums text-slate-900" aria-hidden>
        {score == null ? "–" : <CountUp to={score} duration={1.1} />}
      </span>
    </span>
  );
}

/** The average rank with its colour dot: "20+" when the business is not in Google's top 20. */
export function RankValue({ avg, className }: { avg: number | null; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums text-slate-900", className)}>
      {avg != null && <span className="size-2.5 rounded-full" style={{ background: bandColor(Math.round(avg)).fill }} aria-hidden />}
      {avg == null ? "–" : avg > 20.5 ? "20+" : avg}
    </span>
  );
}

/** A small line of the average rank over time; up is better (#1 at the top). */
export function RankSparkline({ values, width = 120, height = 32, label }: { values: (number | null)[]; width?: number; height?: number; label: string }) {
  const pts = values.map((v) => (v == null ? 21 : Math.min(21, v)));
  if (pts.length < 2) return <span className="text-xs text-slate-400">One scan so far</span>;
  const x = (i: number) => 3 + (i * (width - 6)) / (pts.length - 1);
  const y = (v: number) => 3 + ((v - 1) / 20) * (height - 6);
  const d = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const better = pts[pts.length - 1] < pts[0], worse = pts[pts.length - 1] > pts[0];
  const stroke = better ? "#10b981" : worse ? "#ef4444" : "var(--pgx-chart)";
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="overflow-visible">
      <path d={d} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1])} r="3" fill={stroke} />
    </svg>
  );
}

/**
 * "+6" in green or "−4" in red; nothing when there is no change to show. With `rank`, a lower number is
 * better, so it shows an up arrow and "5 places" when the business moved up.
 */
export function Delta({ from, to, rank = false }: { from: number | null; to: number | null; rank?: boolean }) {
  if (from == null || to == null) return null;
  const d = Math.round((to - from) * 10) / 10;
  if (d === 0) return <span className="text-xs font-semibold text-slate-500">No change</span>;
  const good = rank ? d < 0 : d > 0, n = Math.abs(d);
  const text = rank ? <><span className="sr-only">{good ? "Up " : "Down "}</span><InlineIcon name={good ? "sortUp" : "sortDown"} className="mr-0.5" />{n} {n === 1 ? "place" : "places"}</> : `${d > 0 ? "+" : "−"}${n}`;
  return <span className={cx("whitespace-nowrap text-xs font-semibold", good ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400")}>{text}</span>;
}

/** "20 Dec 2026": a date without the time. */
export const dayText = (d: Date | string | null | undefined, timeZone = "Asia/Kolkata") =>
  d ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone }).format(new Date(d)) : "–";
