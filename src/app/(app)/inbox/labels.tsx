"use client";
// Labels: the coloured tag, the form that makes or changes one, and the menu that puts them on conversations.
import { useState, useTransition } from "react";
import { MenuHead, MenuItem, MenuLine, Pop } from "@/components/pop";
import { toast } from "@/components/toast";
import { buttonClass, cx } from "@/components/ui";
import { LABEL_COLORS, lookOf, type Label } from "@/lib/webmail/shared";
import { labelAction, saveLabelAction } from "./mail-actions";

export function LabelTag({ label }: { label: Label }) {
  const c = lookOf(label.color);
  return <span className="inline-flex max-w-44 shrink-0 items-center truncate rounded border border-black/25 px-1.5 py-px text-xs font-medium dark:border-white/40" style={{ background: c.bg, color: c.fg }}><span className="truncate">{label.name}</span></span>;
}

export function LabelForm({ label, inside, labels, ids, wide, close }: { /** its parts side by side, for a page */ wide?: boolean; label?: Label; inside?: string; labels: Label[]; ids?: string[]; close: () => void }) {
  const cut = label ? label.name.lastIndexOf("/") : -1;
  const [name, setName] = useState(label ? label.name.slice(cut + 1) : "");
  const [parent, setParent] = useState(label ? label.name.slice(0, Math.max(0, cut)) : inside ?? "");
  const [color, setColor] = useState(label?.color ?? "blue");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const field = "mt-1 h-9 w-full rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-2.5 text-sm font-normal text-slate-900";
  const save = () => start(async () => {
    const r = await saveLabelAction({ id: label?.id, name: parent ? `${parent}/${name.replace(/\//g, " ")}` : name, color }, ids).catch(() => null);
    if (r?.ok) { toast.success(label ? "Label changed." : ids?.length ? "Label made and added." : "Label made."); close(); } else setError(r?.error || "PitchGix could not be reached. Try again.");
  });
  return (
    <form className={wide ? "grid items-end gap-x-5 gap-y-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto_auto]" : "w-64 space-y-3 p-1.5"} onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (name.trim()) save(); }}>
      <label className="block text-xs font-semibold text-slate-500">{label ? "Label name" : "New label"}<input data-autofocus value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setError(""); }} className={field} /></label>
      <label className="block text-xs font-semibold text-slate-500">Inside
        <select value={parent} onChange={(e) => setParent(e.target.value)} className={field}>
          <option value="">No other label</option>
          {labels.filter((x) => !label || (x.id !== label.id && !x.name.toLowerCase().startsWith(`${label.name.toLowerCase()}/`))).map((x) => <option key={x.id} value={x.name}>{x.name}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className="text-xs font-semibold text-slate-500">Colour</legend>
        <div className={cx("mt-1.5 grid grid-cols-6 gap-1.5", wide && "xl:grid-cols-12")}>
          {LABEL_COLORS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={c === color} onClick={() => setColor(c)} className={cx("h-7 min-w-7 rounded-md border border-black/25 text-xs font-bold dark:border-white/40", c === color && "ring-2 ring-brand-500 ring-offset-1 ring-offset-[var(--pgx-surface)]")} style={{ background: lookOf(c).bg, color: lookOf(c).fg }}>a</button>)}
        </div>
      </fieldset>
      {error && <p role="alert" className="text-xs text-red-700 sm:col-span-full">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !name.trim()} className={cx(buttonClass("primary", "sm"), "flex-1")}>{busy ? "Saving…" : label ? "Save" : "Create"}</button>
        <button type="button" onClick={close} className={buttonClass("secondary", "sm")}>Cancel</button>
      </div>
    </form>
  );
}

/** Ticks the labels of the chosen conversations on and off. `on` = labels that all of them have. */
export function LabelMenu({ ids, labels, on, className, trigger, onChange }: { ids: string[]; labels: Label[]; on: string[]; className: string; trigger: React.ReactNode; onChange?: (label: Label, on: boolean) => void }) {
  const [making, setMaking] = useState(false), [find, setFind] = useState("");
  const [, start] = useTransition();
  const toggle = (l: Label) => {
    const next = !on.includes(l.id);
    onChange?.(l, next);
    start(async () => {
      const r = await labelAction(ids, l.id, next).catch(() => null);
      if (!r?.ok) { onChange?.(l, !next); toast.error(r?.error || "PitchGix could not be reached. Try again."); }
    });
  };
  const shown = labels.filter((l) => l.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <Pop label="Labels" menu={false} className={className} trigger={trigger} panel="w-auto" onOpen={() => { setMaking(!labels.length); setFind(""); }}>
      {(close) => making ? <LabelForm labels={labels} ids={ids} close={close} /> : (
        <div className="w-60">
          <MenuHead>Label as</MenuHead>
          {labels.length > 7 && <input data-autofocus value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search labels" placeholder="Search labels" className="mb-1 h-8 w-full rounded-lg border border-slate-300 bg-surface px-2.5 text-sm" />}
          {shown.map((l) => <MenuItem key={l.id} swatch={lookOf(l.color).bg} active={on.includes(l.id)} onClick={() => toggle(l)}>{l.name}</MenuItem>)}
          <MenuLine />
          <MenuItem icon="plus" onClick={() => setMaking(true)}>Create new label</MenuItem>
        </div>
      )}
    </Pop>
  );
}
