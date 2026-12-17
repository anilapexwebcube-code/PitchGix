"use client";
// Small pieces shared by the grid scan form and report.
import { useId, type ReactNode } from "react";
import { cx, Field, Input, Select } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { FREQUENCY_LABEL, WEEKDAYS, describe } from "@/lib/gmb/grid/schedule";
import type { Frequency, ScheduleRule } from "@/lib/gmb/grid/types";

/** A row of choices where one is on. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: {
  label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx("flex rounded-[10px] bg-slate-100 p-1", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={cx("flex-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500",
            o.value === value ? "bg-btn text-white shadow-sm" : "text-slate-600 hover:text-slate-900")}>{o.label}</button>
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
      className="grid size-9 place-items-center rounded-lg border border-slate-300 bg-surface text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-brand-500"><Icon name={icon} size={17} /></button>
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
                className={cx("rounded-lg py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-brand-500", rule.weekday === i + 1 ? "bg-btn text-white" : "bg-slate-100 text-slate-600 hover:text-slate-900")}>{d}</button>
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
