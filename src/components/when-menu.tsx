"use client";
// "When?": the ready-made times and the own date and time of Snooze and Send later. Times are the user's own clock.
import { useState } from "react";
import { MenuHead, MenuItem, MenuLine } from "./pop";
import { buttonClass, cx } from "./ui";

const at = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
const untilDay = (day: number) => ((day - new Date().getDay() + 7) % 7) || 7;
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
export const whenText = (d: Date | string) => new Date(d).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function WhenMenu({ kind, onPick }: { kind: "snooze" | "send"; onPick: (d: Date) => void }) {
  const [own, setOwn] = useState(() => local(at(1, 9)));
  const hour = new Date().getHours();
  const ready: [string, Date][] = kind === "snooze"
    ? [...(hour < 17 ? [["Later today", at(0, 18)] as [string, Date]] : []), ["Tomorrow", at(1, 8)], ["This weekend", at(untilDay(6), 8)], ["Next week", at(untilDay(1), 8)]]
    : [["Tomorrow morning", at(1, 8)], ["Tomorrow afternoon", at(1, 13)], ["Monday morning", at(untilDay(1), 8)]];
  const [late, setLate] = useState(false);
  const pickOwn = () => { const d = new Date(own); if (d.getTime() > Date.now() + 60_000) onPick(d); else setLate(true); };
  return (
    <div className="w-80">
      <MenuHead>{kind === "snooze" ? "Snooze until" : "Send later"}</MenuHead>
      {ready.map(([label, d]) => <MenuItem key={label} icon="clock" note={whenText(d)} onClick={() => onPick(d)}>{label}</MenuItem>)}
      <MenuLine />
      <div className="px-2.5 pb-1.5 pt-1">
        <label className="block text-xs font-semibold text-slate-500">Pick date and time
          <input type="datetime-local" value={own} min={local(new Date())} onChange={(e) => { setOwn(e.target.value); setLate(false); }} onKeyDown={(e) => { if (e.key !== "Escape") e.stopPropagation(); }}
            className="mt-1.5 h-9 w-full rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-2.5 text-sm font-normal text-slate-900" />
        </label>
        {late && <p role="alert" className="mt-1.5 text-xs text-red-700">Pick a time that is still to come.</p>}
        <button type="button" disabled={!own} onClick={pickOwn} className={cx(buttonClass("primary", "sm"), "mt-2 w-full")}>{kind === "snooze" ? "Snooze" : "Schedule"}</button>
      </div>
    </div>
  );
}
