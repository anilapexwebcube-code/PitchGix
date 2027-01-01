"use client";
// Tags on websites and on keywords: shown, typed, filtered by, and changed on many rows at once.
import { useId, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons";
import { Dialog } from "@/components/gmb/reviews/shared";
import { toast } from "@/components/toast";
import { Badge, buttonClass, cx } from "@/components/ui";
import type { ActionResult } from "@/components/forms";
import { MOST_TAGS, TAG_LENGTH, cleanTags } from "@/lib/gmb/rank/rules";
import { words as count } from "./parts";

export const Tags = ({ tags }: { tags: string[] }) => <>{tags.map((x) => <Badge key={x} tone="violet">{x}</Badge>)}</>;

/** Type and press Enter or a comma. Also used for words, with other limits. */
export function TagInput({ value, onChange, known = [], label, most = MOST_TAGS, length = TAG_LENGTH, placeholder = "Type and press Enter", clean = cleanTags }: {
  value: string[]; onChange: (v: string[]) => void; /** offered while typing */ known?: string[]; label: string; most?: number; length?: number; placeholder?: string; clean?: (raw: string[]) => string[];
}) {
  const [text, setText] = useState(""), id = useId(), offer = known.filter((k) => !value.some((v) => v.toLowerCase() === k.toLowerCase()));
  const add = (raw: string) => { const next = clean([...value, ...raw.split(",")]).slice(0, most); if (next.length > value.length) onChange(next); setText(""); };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); if (text.trim()) add(text); }
    else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
  };
  return (
    <div>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-[var(--pgx-r-ctl)] border border-slate-300 bg-surface px-1.5 py-1 shadow-[0_1px_2px_rgb(15_23_42/.04)] transition-[border-color,box-shadow] hover:border-slate-400 focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-100">
        {value.map((x) => <span key={x} className="inline-flex max-w-full items-center gap-0.5 rounded-md border border-brand-200 bg-brand-50 py-0.5 pl-2 pr-0.5 text-sm text-slate-900"><span className="truncate">{x}</span><button type="button" onClick={() => onChange(value.filter((v) => v !== x))} aria-label={`Remove ${x}`} className="grid size-5 place-items-center rounded text-slate-600 hover:bg-brand-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500"><Icon name="x" size={12} /></button></span>)}
        {value.length < most && <input value={text} maxLength={length} list={offer.length ? id : undefined} onChange={(e) => setText(e.target.value)} onKeyDown={key} onBlur={() => text.trim() && add(text)} aria-label={label} placeholder={value.length ? "" : placeholder} className="h-6 min-w-32 flex-1 bg-transparent px-1.5 text-sm text-slate-900 outline-none placeholder:text-slate-500" />}
      </div>
      {offer.length > 0 && <datalist id={id}>{offer.map((k) => <option key={k} value={k} />)}</datalist>}
    </div>
  );
}

/** "" = everything, "-" = rows without a tag. */
export function TagFilter({ rows, value, onChange }: { rows: { tags: string[] }[]; value: string; onChange: (v: string) => void }) {
  const n = new Map<string, number>();
  for (const r of rows) for (const x of r.tags) n.set(x, (n.get(x) ?? 0) + 1);
  if (!n.size) return null;
  const none = rows.filter((r) => !r.tags.length).length, list: [string, string, number][] = [["", "All tags", rows.length], ...[...n].sort((a, b) => a[0].localeCompare(b[0])).map(([k, c]): [string, string, number] => [k, k, c]), ...(none ? [["-", "No tag", none] as [string, string, number]] : [])];
  return (
    <div role="group" aria-label="Filter by tag" className="flex flex-wrap gap-1.5">{list.map(([k, label, c]) => (
      <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k === value ? "" : k)} className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand-500", k === value ? "border-brand-500 bg-brand-50 text-brand-700" : "border-[var(--pgx-card-border)] bg-surface text-slate-700 hover:bg-slate-50")}>{label}<span className="text-xs tabular-nums opacity-70">{c}</span></button>
    ))}</div>
  );
}
export const tagged = (r: { tags: string[] }, tag: string) => !tag || (tag === "-" ? !r.tags.length : r.tags.includes(tag));

/** What can be done with the ticked rows. Stays in view at the bottom while something is ticked. */
export function BulkBar({ picked, one, known, onClear, onTags, onDelete, deleteText, children }: {
  picked: { id: string; tags: string[] }[]; /** "keyword" */ one: string; known: string[]; onClear: () => void;
  onTags: (add: string[], drop: string[]) => Promise<ActionResult>; onDelete: () => Promise<ActionResult>; deleteText: string; children?: React.ReactNode;
}) {
  const [open, setOpen] = useState<"" | "tags" | "delete">(""), [add, setAdd] = useState<string[]>([]), [drop, setDrop] = useState<string[]>([]), [busy, setBusy] = useState(false);
  if (!picked.length) return null;
  const has = [...new Set(picked.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b));
  const go = async (work: () => Promise<ActionResult>) => {
    setBusy(true);
    const r = await work().catch(() => null);
    setBusy(false);
    if (r?.ok) { toast.success(r.message ?? "Done."); setOpen(""); setAdd([]); setDrop([]); onClear(); } else toast.error(r?.error ?? "We couldn't reach the server. Try again.");
  };
  return (
    <div data-corner="bar" className="sticky bottom-4 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-brand-500 bg-surface px-4 py-3 shadow-xl">
      <p className="mr-auto text-sm font-semibold text-slate-900" role="status">{count(picked.length, one)} ticked</p>
      {children}
      <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setOpen("tags")}><Icon name="tag" size={14} />Change tags</button>
      <button type="button" className={buttonClass("danger", "sm")} onClick={() => setOpen("delete")}>Delete</button>
      <button type="button" className={buttonClass("ghost", "sm")} onClick={onClear}>Clear</button>
      {open === "tags" && (
        <Dialog title={`Tags of ${count(picked.length, one)}`} onClose={() => setOpen("")}>
          <div className="space-y-5">
            <div><p className="mb-1.5 text-sm font-medium text-slate-800">Add</p><TagInput value={add} onChange={setAdd} known={known} label="Tags to add" /></div>
            {has.length > 0 && <div><p className="mb-1.5 text-sm font-medium text-slate-800">Take away</p><div className="flex flex-wrap gap-1.5">{has.map((x) => { const on = drop.includes(x); return <button key={x} type="button" aria-pressed={on} onClick={() => setDrop(on ? drop.filter((d) => d !== x) : [...drop, x])} className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium", on ? "border-red-300 bg-red-50 text-red-800 line-through" : "border-[var(--pgx-card-border)] text-slate-700 hover:bg-slate-50")}><Icon name="x" size={12} />{x}</button>; })}</div></div>}
            <div className="flex justify-end gap-2 border-t border-line pt-4"><button type="button" className={buttonClass("secondary")} onClick={() => setOpen("")}>Cancel</button><button type="button" disabled={busy || (!add.length && !drop.length)} className={buttonClass()} onClick={() => go(() => onTags(add, drop))}>{busy ? "Saving…" : "Change tags"}</button></div>
          </div>
        </Dialog>
      )}
      {open === "delete" && (
        <Dialog title={`Delete ${count(picked.length, one)}?`} description={deleteText} onClose={() => setOpen("")}>
          <div className="flex justify-end gap-2"><button type="button" className={buttonClass("secondary")} onClick={() => setOpen("")}>Cancel</button><button type="button" disabled={busy} className={buttonClass("danger")} onClick={() => go(onDelete)}>{busy ? "Deleting…" : `Delete ${count(picked.length, one)}`}</button></div>
        </Dialog>
      )}
    </div>
  );
}
