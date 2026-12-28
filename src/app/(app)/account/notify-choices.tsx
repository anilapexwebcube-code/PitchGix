"use client";
// The Notifications card: a switch per kind, saved the moment it is pressed, and one switch that pauses them all.
import { useState } from "react";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Card, cx } from "@/components/ui";
import { setKind, type NotifyChoice, type NotifyPrefs } from "@/lib/notify-prefs";
import { saveNotifyChoice } from "./actions";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

const Knob = ({ on }: { on: boolean }) => (
  <span aria-hidden className={cx("inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors", on ? "bg-btn" : "bg-slate-300")}>
    <span className={cx("size-4 rounded-full bg-white shadow transition-transform motion-reduce:transition-none", on && "translate-x-4")} />
  </span>
);

export function NotifyChoices({ choices, saved }: { choices: NotifyChoice[]; saved: NotifyPrefs }) {
  const [prefs, setPrefs] = useState(saved);
  const on = choices.filter((c) => !prefs.off.includes(c.kind)).length;

  /** Shows the change at once; when it cannot be saved, only this change goes back. */
  async function save(change: Parameters<typeof saveNotifyChoice>[0], apply: (p: NotifyPrefs) => NotifyPrefs, undo: (p: NotifyPrefs) => NotifyPrefs) {
    setPrefs(apply);
    const r = await saveNotifyChoice(change).catch(() => null);
    if (r?.ok) return;
    setPrefs(undo);
    toast.error(r?.error ?? "Your choice could not be saved. Check your connection and try again.");
  }
  const flip = (c: NotifyChoice) => {
    const next = prefs.off.includes(c.kind);
    void save({ kind: c.kind, on: next }, (p) => setKind(p, c.kind, next), (p) => setKind(p, c.kind, !next));
  };
  const pause = () => {
    const next = !prefs.paused;
    void save({ paused: next }, (p) => ({ ...p, paused: next }), (p) => ({ ...p, paused: !next }));
  };

  return (
    <Card title="Notifications" description="Choose what shows up in your bell. Each change is saved at once, for you only."
      actions={<Badge tone={prefs.paused ? "amber" : on ? "green" : "gray"} dot>{prefs.paused ? "Paused" : `${on} of ${choices.length} on`}</Badge>}>
      <div className="space-y-3">
        <button type="button" role="switch" aria-checked={prefs.paused} aria-labelledby="notify-pause" aria-describedby="notify-pause-text" onClick={pause}
          className={cx("pgx-press flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors", focus,
            prefs.paused ? "border-amber-300 bg-amber-50 dark:border-amber-500/40" : "border-[var(--pgx-card-border)] bg-surface-2 hover:border-slate-400")}>
          <span className={cx("grid size-9 shrink-0 place-items-center rounded-lg", prefs.paused ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-700")}><Icon name="bell" size={17} /></span>
          <span className="min-w-0 flex-1">
            <span id="notify-pause" className="block text-sm font-semibold text-slate-900">Pause notifications</span>
            <span id="notify-pause-text" className="block text-xs text-slate-600">{prefs.paused ? "Nothing below reaches your bell until you turn this off. Your choices are kept." : "For a quiet stretch. Your choices below are kept for when you turn it off."}</span>
          </span>
          <Knob on={prefs.paused} />
        </button>

        {/* the tiles grow, so the last row is always full, however many kinds a team's tools have */}
        <div role="group" aria-label="Kinds of notifications" className={cx("flex flex-wrap gap-3 transition-opacity", prefs.paused && "opacity-55")}>
          {choices.map((c) => {
            const active = !prefs.off.includes(c.kind);
            return (
              <button key={c.kind} type="button" role="switch" aria-checked={active} disabled={prefs.paused} onClick={() => flip(c)}
                aria-labelledby={`notify-${c.kind}`} aria-describedby={`notify-${c.kind}-text`}
                className={cx("pgx-press flex grow basis-72 items-start gap-3 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-4 text-left transition-colors enabled:hover:border-slate-400 disabled:cursor-not-allowed", focus)}>
                <span className={cx("grid size-9 shrink-0 place-items-center rounded-lg transition-colors", active ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-500")}><Icon name={c.icon} size={17} /></span>
                <span className="min-w-0 flex-1">
                  <span id={`notify-${c.kind}`} className="block text-sm font-medium text-slate-900">{c.label}</span>
                  <span id={`notify-${c.kind}-text`} className="mt-0.5 block text-xs text-slate-500">{c.text}</span>
                </span>
                <Knob on={active} />
              </button>
            );
          })}
        </div>

        <p className="flex items-start gap-2 text-xs text-slate-500">
          <Icon name="shield" size={14} className="mt-px shrink-0" />
          <span>Always on: a mailbox that stopped working, an email that did not go out, and snoozed emails that are back.</span>
        </p>
      </div>
    </Card>
  );
}
