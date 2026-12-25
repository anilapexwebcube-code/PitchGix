"use client";
// To, Cc and Bcc: each address becomes a chip, and the user's own contacts are offered while typing.
// A chip is dragged to another line, or moved there from its own menu (keyboard and touch).
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { suggestRecipients } from "@/app/(app)/inbox/compose-actions";
import type { Suggestion } from "@/lib/compose";
import { FIELDS, joinChips as join, parseRecipients, personText, splitRecipients, toChips as cut, type Dragged, type Field } from "@/lib/recipients";
import { Icon } from "./icons";
import { MenuItem, MenuLine, Pop } from "./pop";
import { toast } from "./toast";
import { cx } from "./ui";

const PERSON = "application/x-pgx-person";

/** The value is one line of text, "Ann <ann@site.com>, bob@site.com, ". What comes after the last comma is still being typed. */
export function People({ field, value, onChange, onMove, dragged, onDrag, inputRef, children }: {
  field: Field; value: string; onChange: (v: string) => void; inputRef?: Ref<HTMLInputElement>; children?: ReactNode;
  onMove: (text: string, to: Field, at?: number, from?: Dragged) => void;
  /** the chip of this window that is being dragged */
  dragged: Dragged | null; onDrag: (d: Dragged | null) => void;
}) {
  const id = useId(), label = FIELDS[field];
  const [over, setOver] = useState<number | null>(null);
  const [found, setFound] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(0);
  const asked = useRef(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const { typing, chips } = cut(value);
  const write = (list: string[], rest = "") => onChange(join(list, rest));
  const close = () => { asked.current++; clearTimeout(timer.current); setFound([]); setActive(0); };

  function type(v: string) {
    close();
    // pasted lists, and a comma after an address, become chips
    const next = splitRecipients(v);
    write([...chips, ...next.slice(0, -1).map((x) => x.trim()).filter(Boolean)], next.at(-1) ?? "");
    const q = (next.at(-1) ?? "").trim();
    if (q.length < 2) return;
    const n = asked.current;
    timer.current = setTimeout(() => {
      suggestRecipients(q).then((r) => { if (n === asked.current) setFound(r); }).catch(() => undefined); // typing it by hand still works
    }, 220);
  }
  const done = () => { close(); if (typing.trim()) write([...chips, typing.trim()]); };
  const pick = (s: Suggestion) => { close(); write([...chips, personText(s)]); };

  function keys(e: KeyboardEvent<HTMLInputElement>) {
    if (found.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length); return; }
    if (found.length && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if ((e.key === "Enter" || e.key === "Tab") && !e.ctrlKey && !e.metaKey && typing.trim()) {
      if (e.key === "Enter") e.preventDefault();
      if (found[active] && !parseRecipients(typing).people.length) pick(found[active]); else done();
    } else if (e.key === "Backspace" && !typing && chips.length) { e.preventDefault(); write(chips.slice(0, -1)); }
  }
  // where a dropped chip lands: before the chip whose first half the pointer is on
  const place = (e: DragEvent) => {
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-chip]")];
    const n = all.findIndex((c) => { const r = c.getBoundingClientRect(); return e.clientY < r.bottom && e.clientX < r.left + r.width / 2; });
    return n < 0 ? chips.length : n;
  };
  const edit = (i: number) => { write(chips.filter((_, n) => n !== i), chips[i]); document.getElementById(id)?.focus(); };
  return (
    <div role="group" aria-label={label} className={cx("relative flex min-h-11 shrink-0 items-start gap-2 border-b border-[var(--pgx-card-border)] px-4 transition-colors", dragged && "bg-slate-50", over !== null && "bg-brand-50 ring-2 ring-inset ring-brand-500")}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(PERSON)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setOver(place(e)); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
      onDrop={(e) => { const text = e.dataTransfer.getData(PERSON); setOver(null); if (text) { e.preventDefault(); e.stopPropagation(); onMove(text, field, place(e), dragged ?? undefined); onDrag(null); } }}>
      <label htmlFor={id} className="w-14 shrink-0 pt-3 text-sm text-slate-500">{label}</label>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 py-1.5">
        {chips.map((c, i) => {
          const p = parseRecipients(c), bad = !p.people.length || p.bad.length > 0;
          return (
            <span key={`${c}-${i}`} data-chip draggable title={bad ? `Not an email address: ${c}` : c}
              onDragStart={(e) => { e.dataTransfer.setData(PERSON, c); e.dataTransfer.setData("text/plain", c); e.dataTransfer.effectAllowed = "copyMove"; setTimeout(() => onDrag({ field, i })); }} onDragEnd={() => onDrag(null)} onDoubleClick={() => edit(i)}
              className={cx("relative inline-flex max-w-full cursor-grab items-center rounded-full border py-0.5 pr-1 text-sm active:cursor-grabbing", bad ? "border-red-400 bg-red-50 text-red-700" : "border-slate-300 bg-slate-50 text-slate-800", dragged?.field === field && dragged.i === i && "opacity-40",
                over === i && "before:absolute before:-left-1 before:inset-y-0 before:w-0.5 before:rounded before:bg-brand-500")}>
              <Pop label={`Options for ${c}`} tip={false} className="min-w-0 truncate rounded-full pl-2.5 pr-1 outline-none focus-visible:ring-2 focus-visible:ring-brand-500" trigger={p.people[0]?.name || p.people[0]?.email || c}>
                {(shut) => <>
                  <p className="max-w-64 truncate px-2.5 py-1.5 text-xs text-slate-500">{p.people[0]?.email ?? c}</p>
                  {(Object.keys(FIELDS) as Field[]).filter((f) => f !== field).map((f) => <MenuItem key={f} icon="arrowRight" onClick={() => { shut(); onMove(c, f, undefined, { field, i }); }}>Move to {FIELDS[f]}</MenuItem>)}
                  <MenuLine />
                  <MenuItem icon="compose" onClick={() => { shut(); edit(i); }}>Edit address</MenuItem>
                  <MenuItem icon="copy" onClick={() => { shut(); navigator.clipboard.writeText(p.people[0]?.email ?? c).then(() => toast.success("Address copied."), () => toast.error("The address could not be copied.")); }}>Copy address</MenuItem>
                  <MenuItem icon="x" onClick={() => { shut(); write(chips.filter((_, n) => n !== i)); }}>Remove</MenuItem>
                </>}
              </Pop>
              <button type="button" aria-label={`Remove ${c}`} onClick={() => write(chips.filter((_, n) => n !== i))} className="grid size-5 shrink-0 place-items-center rounded-full hover:bg-slate-200"><Icon name="x" size={12} /></button>
            </span>
          );
        })}
        <input id={id} ref={inputRef} value={typing} onChange={(e) => type(e.target.value)} onKeyDown={keys} onBlur={done}
          className="min-w-32 flex-1 bg-transparent py-1 text-sm text-slate-900 outline-none max-sm:text-base" type="text" inputMode="email" autoComplete="off" autoCapitalize="off" spellCheck={false}
          role="combobox" aria-expanded={found.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={found.length ? `${id}-${active}` : undefined} />
      </div>
      {children && <div className="flex shrink-0 items-center pt-1.5">{children}</div>}
      {found.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label={`Contacts for ${label}`}
          className="absolute inset-x-3 top-full z-20 -mt-1 overflow-hidden rounded-xl border border-[var(--pgx-card-border)] bg-surface py-1 shadow-xl">
          {found.map((s, i) => (
            <li key={s.email} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => pick(s)}
              className={cx("flex cursor-pointer items-center gap-2 px-3 py-2 text-sm", i === active && "bg-brand-50")}>
              <span className="min-w-0 flex-1 truncate text-slate-900">{s.name || s.email}{s.name && <span className="ml-2 text-slate-500">{s.email}</span>}</span>
              {s.blocked && <span className="pgx-label shrink-0 rounded-full px-2 py-0.5 text-xs text-red-700">Do not contact</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
