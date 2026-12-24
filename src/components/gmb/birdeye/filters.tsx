"use client";
// The filters above the Birdeye table: ready ones, the user's saved ones, and a builder for new ones.
// The filter in use is remembered in this browser; saved filters belong to the user's account.
import { useSyncExternalStore, useState } from "react";
import { useConfirm } from "@/components/confirm";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Input, buttonClass, cx } from "@/components/ui";
import { saveMyFilters } from "@/app/(app)/gmb/birdeye/actions";
import { GOOGLE_VALUES, MAX_RULES, MAX_SAVED, MEASURES, NAME_MAX, READY, cleanSpec, matches, opsOf, sameSpec, specText } from "@/lib/gmb/birdeye/filters";
import type { BirdRow, FilterSpec, Measure, Rule, SavedFilter } from "@/lib/gmb/birdeye/types";

// ---------- the filter in use ----------

const KEY = "pgx-birdeye-filter";
let memory = ""; // when the browser does not let pages store anything
const listeners = new Set<() => void>();
const read = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return memory; } };
const write = (v: string) => { memory = v; try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* kept in memory */ } listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); window.addEventListener("storage", f); return () => { listeners.delete(f); window.removeEventListener("storage", f); }; };

export type Current = { id: string; spec: FilterSpec } | null;
export function useFilter(): [Current, (c: Current) => void] {
  const raw = useSyncExternalStore(subscribe, read, () => "");
  let current: Current = null;
  try { const x = raw ? (JSON.parse(raw) as { id?: unknown; spec?: unknown }) : null, spec = cleanSpec(x?.spec); if (spec) current = { id: typeof x?.id === "string" ? x.id : "", spec }; } catch { /* not ours */ }
  return [current, (c) => write(c ? JSON.stringify(c) : "")];
}

// ---------- chips ----------

const chip = (on: boolean) => cx("pgx-press inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border px-3 text-[0.8125rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500",
  on ? "border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-400" : "border-[var(--pgx-card-border)] bg-surface text-slate-700 hover:bg-slate-100 hover:text-slate-900");

const field = "h-9 min-w-0 rounded-lg border border-[var(--pgx-card-border)] bg-surface px-2.5 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20";
const starting = (m: Measure): Rule => { const o = opsOf(m)[0]; return { measure: m, op: o.op, value: o.start }; };

export function FilterBar({ rows, saved: first, google, current, pick }: { rows: BirdRow[]; saved: SavedFilter[]; /** a Google profile is connected */ google: boolean; current: Current; pick: (c: Current) => void }) {
  const ask = useConfirm();
  const [saved, setSaved] = useState(first);
  const [draft, setDraft] = useState<(FilterSpec & { name: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = saved.find((f) => f.id === current?.id);
  const ready = READY.filter((f) => google || !f.google);
  const count = (f: FilterSpec) => rows.filter((r) => matches(r, f)).length;

  const store = async (list: SavedFilter[], done: string) => {
    setBusy(true);
    const r = await saveMyFilters(list).catch(() => ({ ok: false as const, error: "We couldn't reach the server. Try again." }));
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return false; }
    setSaved(r.filters); toast.success(done);
    return true;
  };
  /** The table follows the builder as soon as the rules are complete. */
  const change = (d: FilterSpec & { name: string }, id = mine?.id ?? "") => { setDraft(d); const spec = cleanSpec(d); if (spec) pick({ id, spec }); };
  const setRule = (i: number, r: Rule) => draft && change({ ...draft, rules: draft.rules.map((x, j) => (j === i ? r : x)) });
  const spec = draft && cleanSpec(draft);

  const save = async (asNew: boolean) => {
    if (!draft || !spec) return;
    const name = draft.name.trim();
    if (!name) { toast.error("Give the filter a name."); return; }
    const id = !asNew && mine ? mine.id : crypto.randomUUID();
    const next = { id, name, ...spec };
    if (await store(!asNew && mine ? saved.map((f) => (f.id === id ? next : f)) : [...saved, next], "Filter saved.")) { pick({ id, spec }); setDraft(null); }
  };
  const remove = async () => {
    if (!mine || !(await ask({ title: `Delete “${mine.name}”?`, message: "Only the filter goes. Your businesses stay.", confirmLabel: "Delete filter", tone: "danger" }))) return;
    if (await store(saved.filter((f) => f.id !== mine.id), "Filter deleted.")) { pick(null); setDraft(null); }
  };

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
        <button type="button" className={chip(!current)} aria-pressed={!current} onClick={() => { pick(null); setDraft(null); }}>All businesses <span className="tabular-nums opacity-75">{rows.length}</span></button>
        {[...ready, ...saved].map((f) => {
          const on = current?.id === f.id;
          return <button key={f.id} type="button" className={chip(on)} aria-pressed={on} title={specText(f)} onClick={() => { pick(on ? null : { id: f.id, spec: { match: f.match, rules: f.rules } }); setDraft(null); }}>
            {saved.includes(f) && <Icon name="star" size={13} className="shrink-0" />}<span className="truncate">{f.name}</span> <span className="tabular-nums opacity-75">{count(f)}</span>
          </button>;
        })}
        {!draft && <button type="button" className={buttonClass("secondary", "sm")} onClick={() => change({ name: "", match: "all", rules: [starting("unreplied")] }, "")}><Icon name="plus" size={14} /> New filter</button>}
        {!draft && mine && <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setDraft({ name: mine.name, match: mine.match, rules: mine.rules })}>Edit</button>}
        {!draft && mine && <button type="button" disabled={busy} className={buttonClass("danger", "sm")} onClick={remove}>Delete</button>}
      </div>

      {draft && (
        <section aria-label="Filter builder" className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)] sm:p-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-700">
            <span className="font-semibold text-slate-900">Show businesses that match</span>
            <span className="pgx-seg pgx-seg-sm">{(["all", "any"] as const).map((m) => <button key={m} type="button" aria-pressed={draft.match === m} onClick={() => change({ ...draft, match: m })}>{m === "all" ? "every condition" : "any condition"}</button>)}</span>
            <button type="button" aria-label="Close the builder" onClick={() => { setDraft(null); pick(mine ? { id: mine.id, spec: { match: mine.match, rules: mine.rules } } : null); }} className="ml-auto grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Icon name="x" size={17} /></button>
          </div>
          <ul className="mt-3 space-y-2">
            {draft.rules.map((r, i) => {
              const ops = opsOf(r.measure), op = ops.find((o) => o.op === r.op) ?? ops[0], wrong = !cleanSpec({ match: "all", rules: [r] });
              return (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <select aria-label="What" value={r.measure} onChange={(e) => setRule(i, starting(e.target.value as Measure))} className={cx(field, "flex-1 basis-44 pr-8 sm:flex-none sm:basis-auto")}>
                    {MEASURES.map((m) => <option key={m.key} value={m.key}>{m.label}{m.google && !google ? " (needs Google)" : ""}</option>)}
                  </select>
                  {ops.length > 1 ? (
                    <select aria-label="How" value={r.op} onChange={(e) => { const o = ops.find((x) => x.op === e.target.value)!; setRule(i, { ...r, op: o.op, value: o.start }); }} className={cx(field, "pr-8")}>{ops.map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}</select>
                  ) : <span className="text-sm text-slate-600">{op.label}</span>}
                  {r.measure === "google"
                    ? <select aria-label="Which status" value={r.value} onChange={(e) => setRule(i, { ...r, value: e.target.value })} className={cx(field, "pr-8")}>{GOOGLE_VALUES.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}</select>
                    : <span className="inline-flex items-center gap-1.5 text-sm text-slate-600"><input aria-label="Number" aria-invalid={wrong} inputMode="decimal" value={r.value} onChange={(e) => setRule(i, { ...r, value: e.target.value })} className={cx(field, "w-20 tabular-nums", wrong && "border-red-500")} />{op.unit}</span>}
                  {draft.rules.length > 1 && <button type="button" aria-label="Remove this condition" onClick={() => change({ ...draft, rules: draft.rules.filter((_, j) => j !== i) })} className="grid size-9 place-items-center rounded-lg border border-[var(--pgx-card-border)] text-slate-600 hover:bg-red-50 hover:text-red-700"><Icon name="x" size={15} /></button>}
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" disabled={draft.rules.length >= MAX_RULES} onClick={() => change({ ...draft, rules: [...draft.rules, starting("rating")] })} className={buttonClass("secondary", "sm")}><Icon name="plus" size={14} /> Add a condition</button>
            <span className="text-xs text-slate-500">{spec ? `${count(spec)} of ${rows.length} businesses match` : "Finish the number marked in red."}</span>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={NAME_MAX} placeholder="Name to save it under" aria-label="Name of the filter" className="min-w-0 flex-1 basis-52 sm:max-w-xs" />
            {mine && <button type="button" disabled={busy || !spec || (sameSpec(spec, mine) && draft.name.trim() === mine.name)} onClick={() => save(false)} className={buttonClass("primary")}>Save changes</button>}
            <button type="button" disabled={busy || !spec || saved.length >= MAX_SAVED} title={saved.length >= MAX_SAVED ? `You have ${MAX_SAVED} saved filters. Delete one first.` : undefined} onClick={() => save(true)} className={buttonClass(mine ? "secondary" : "primary")}>{mine ? "Save as new" : "Save filter"}</button>
          </div>
        </section>
      )}
    </div>
  );
}
