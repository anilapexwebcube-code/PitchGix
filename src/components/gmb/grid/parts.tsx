"use client";
// Small pieces shared by the grid scan form and report.
import { useId, useState, type ReactNode } from "react";
import { cx, Field, Input, Select } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { FREQUENCY_LABEL, WEEKDAYS, describe } from "@/lib/gmb/grid/schedule";
import { grade } from "@/lib/gmb/grid/stats";
import type { Frequency, ScheduleRule } from "@/lib/gmb/grid/types";

const toneText = {
  excellent: "text-emerald-700", good: "text-lime-700 dark:text-lime-400", medium: "text-amber-700", low: "text-orange-700 dark:text-orange-400",
  poor: "text-rose-700 dark:text-rose-400", none: "text-slate-600",
} as const;
const tonePill = {
  excellent: "bg-emerald-100", good: "bg-lime-100 dark:bg-lime-400/15", medium: "bg-amber-100", low: "bg-orange-100 dark:bg-orange-400/15",
  poor: "bg-rose-100", none: "bg-slate-200",
} as const;
export const gradeText = (avg: number | null) => toneText[grade(avg).band];
export const avgText = (avg: number | null) => (avg == null ? "–" : avg > 20.5 ? "20+" : String(avg));
/** "Strong", "Medium"… for an average rank, in its colour. */
export const GradePill = ({ avg }: { avg: number | null }) => <span className={cx("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold", gradeText(avg), tonePill[grade(avg).band])}>{grade(avg).label}</span>;

/**
 * A row that can be picked: no hard outline, a soft tint when it is on. "you" is the scanned business,
 * always in warm amber with a bar on its left (stronger while its map is shown alone); "rival" is the
 * business picked to compare, in violet; "on" is any other picked row.
 */
export const pickRow = (on: "on" | "you" | "you-on" | "rival" | false) => cx("rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-brand-500",
  on === "on" ? "border-brand-200 bg-brand-50"
  : on === "you" || on === "you-on" ? cx("shadow-[inset_4px_0_0_#f59e0b]", on === "you-on"
    ? "border-amber-400 bg-amber-100 dark:border-amber-400/60 dark:bg-amber-400/20"
    : "border-amber-200 bg-amber-50 hover:bg-amber-100 dark:border-amber-400/25 dark:bg-amber-400/10 dark:hover:bg-amber-400/15")
  : on === "rival" ? "border-violet-400 bg-violet-100 shadow-[0_6px_16px_-8px_rgb(124_58_237/.5)] dark:border-violet-400/60 dark:bg-violet-500/20"
  : "border-transparent bg-surface-2 hover:bg-slate-100");

const LETTER = ["#4f46e5", "#0e7490", "#c026d3", "#c2410c", "#0f766e", "#e11d48", "#7c3aed", "#2563eb"];

/** The profile picture of a business on Google, or its first letter when it has none. */
export function BizPhoto({ name, photo, size = 40 }: { name: string; photo?: string; size?: number }) {
  const [bad, setBad] = useState(false);
  const box = { width: size, height: size };
  if (photo && !bad) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a small picture from Google's own server
      <img src={photo} alt="" width={size} height={size} referrerPolicy="no-referrer" style={box} className="shrink-0 rounded-xl bg-white object-cover ring-1 ring-black/10"
        // it may have failed before this script ran
        ref={(el) => { if (el?.complete && !el.naturalWidth) setBad(true); }} onError={() => setBad(true)} />
    );
  }
  const letter = name.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() ?? "?", hue = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % LETTER.length;
  return <span aria-hidden className="grid shrink-0 place-items-center rounded-xl font-semibold text-white" style={{ ...box, background: LETTER[hue], fontSize: size * 0.42 }}>{letter}</span>;
}

/** A row of choices where one is on. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: {
  label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx("flex rounded-[var(--pgx-r-ctl)] bg-slate-100 p-1", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={cx("flex-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[0.8125rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500",
            o.value === value ? "bg-btn text-btn-fg shadow-sm" : "text-slate-600 hover:text-slate-900")}>{o.label}</button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (on: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <button id={id} type="button" role="switch" aria-checked={checked} aria-labelledby={`${id}-l`} onClick={() => onChange(!checked)}
        className={cx("mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500", checked ? "bg-btn" : "bg-slate-300")}>
        <span className={cx("size-4 rounded-full bg-white shadow transition-transform", checked && "translate-x-4")} />
      </button>
      <span className="min-w-0">
        <label id={`${id}-l`} htmlFor={id} className="block cursor-pointer text-sm font-medium text-slate-800">{label}</label>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </div>
  );
}

/** Square icon button drawn on top of a map. */
export function MapButton({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className="grid size-9 place-items-center rounded-lg bg-surface text-slate-700 shadow-[0_2px_8px_rgb(15_23_42/.22)] hover:bg-slate-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500"><Icon name={icon} size={17} /></button>
  );
}

const FREQ = (Object.keys(FREQUENCY_LABEL) as Frequency[]).map((value) => ({ value, label: FREQUENCY_LABEL[value] }));

/** How often, on which day, at what time and in which time zone. */
export function RuleFields({ rule, onChange, zones }: { rule: ScheduleRule; onChange: (r: ScheduleRule) => void; zones: string[] }) {
  const set = (p: Partial<ScheduleRule>) => onChange({ ...rule, ...p });
  return (
    <div className="space-y-3">
      <Segmented label="How often" value={rule.frequency} options={FREQ} onChange={(frequency) => set({ frequency })} />
      {(rule.frequency === "weekly" || rule.frequency === "biweekly") && (
        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">Day of the week</p>
          <div role="group" aria-label="Day of the week" className="grid grid-cols-7 gap-1">
            {WEEKDAYS.map((d, i) => (
              <button key={d} type="button" aria-pressed={rule.weekday === i + 1} onClick={() => set({ weekday: i + 1 })}
                className={cx("rounded-lg py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-brand-500", rule.weekday === i + 1 ? "bg-btn text-btn-fg" : "bg-slate-100 text-slate-600 hover:text-slate-900")}>{d}</button>
            ))}
          </div>
        </div>
      )}
      {rule.frequency === "monthly" && (
        <Field label="Day of the month"><Select value={rule.monthday} onChange={(e) => set({ monthday: Number(e.target.value) })}>{Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Select></Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Time"><Input type="time" required value={rule.time} onChange={(e) => set({ time: e.target.value })} /></Field>
        <Field label="Time zone"><Select value={rule.timezone} onChange={(e) => set({ timezone: e.target.value })}>{zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</Select></Field>
      </div>
      <p className="text-xs text-slate-500">{describe(rule)}. Ranks change with opening hours, so pick a time when the business is open.</p>
    </div>
  );
}

export function EmailSwitch({ checked, onChange, mailbox }: { checked: boolean; onChange: (on: boolean) => void; mailbox: string | null }) {
  return mailbox
    ? <Switch checked={checked} onChange={onChange} label="Email me when a scan is finished" hint={`Sent to you from ${mailbox}. You always get a notification in PitchGix.`} />
    : <p className="text-xs text-slate-500">You get a notification in PitchGix when a scan is finished. Connect your own mailbox to get an email too.</p>;
}
