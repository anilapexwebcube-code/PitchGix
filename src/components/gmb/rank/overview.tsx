"use client";
// The whole website in Google search: this period against three earlier ones, day by day with notes and Google's
// updates, month by month, and how much of it is brand and local searches.
import { useMemo, useState } from "react";
import { noteAction, removeNoteAction, wordsAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon } from "@/components/icons";
import { Dialog } from "@/components/gmb/reviews/shared";
import { toast } from "@/components/toast";
import { Badge, Card, Input, Stat, buttonClass, cx } from "@/components/ui";
import { AGAINST, MOST_WORDS, WORD_LENGTH, change, cleanWords, type Overview, type Row, type Sum } from "@/lib/gmb/rank/overview-rules";
import { addDays, shown } from "@/lib/gmb/rank/rules";
import type { Note } from "@/lib/gmb/rank/store";
import type { GoogleUpdate } from "@/lib/gmb/rank/updates";
import { DayChart, Legend } from "./day-chart";
import { TagInput } from "./tags";
import { Change, CsvButton, NumberTable, Seg, Toggle, dayName, num, pct, useWidth, words } from "./parts";

const BLUE = "var(--pgx-chart)", ORANGE = "var(--pgx-chart-2)", GREY = "var(--color-slate-400)";
const range = (x: { from: string; to: string }) => `${dayName(x.from, x.from.slice(0, 4) !== x.to.slice(0, 4))} to ${dayName(x.to)}`;
const VIEW = [["chart", "Chart"], ["table", "Table"]] as const;
type View = (typeof VIEW)[number][0];

export type OverviewData = Pick<Overview, "latest" | "days" | "oldest" | "daily" | "periods" | "months" | "brand" | "local" | "searchCount" | "cut">;

function Tiles({ d }: { d: OverviewData }) {
  const now = d.periods.now.sum!, was = d.periods.previous.sum, p = (a: number, b?: number) => { const c = b == null ? null : change(a, b); return c ? { text: `${Math.abs(c)}%`, good: c > 0, up: c > 0 } : null; };
  const sub = `against the ${d.days} days before`, ctr = was ? Math.round((now.ctr - was.ctr) * 1000) / 10 : 0, pos = was?.position != null && now.position != null ? Math.round((was.position - now.position) * 10) / 10 : 0;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Stat label="Clicks" value={num(now.clicks)} delta={p(now.clicks, was?.clicks)} sub={sub} />
      <Stat label="Views in Google" value={num(now.impressions)} delta={p(now.impressions, was?.impressions)} sub={sub} />
      <Stat label="Click rate" value={pct(now.ctr)} delta={ctr ? { text: `${Math.abs(ctr)} points`, good: ctr > 0, up: ctr > 0 } : null} sub={sub} />
      <Stat label="Average position" value={shown(now.position)} delta={pos ? { text: `${Math.abs(pos)} ${pos > 0 ? "higher" : "lower"}`, good: pos > 0, up: pos > 0 } : null} sub={sub} />
    </div>
  );
}

export function Compare({ periods }: { periods: Overview["periods"] }) {
  const now = periods.now.sum!, was = (s: Sum | null, v: string, c: React.ReactNode) => (s ? <><span className="block">{c}</span><span className="block text-xs tabular-nums text-slate-600">was {v}</span></> : <span className="text-slate-500">–</span>);
  return (
    <div className="grid gap-3 md:grid-cols-3 print:grid-cols-3">{AGAINST.map(([k, label]) => {
      const x = periods[k], s = x.sum;
      return (
        <div key={k} className="rounded-xl border border-[var(--pgx-card-border)] p-4">
          <p className="text-sm font-semibold text-slate-900">{label === "Period before" ? "The period before" : `The same days ${label.toLowerCase()}`}</p>
          <p className="text-xs text-slate-600">{range(x)}</p>
          {s ? <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {([["Clicks", num(s.clicks), <Change key="c" now={now.clicks} before={s.clicks} />], ["Views", num(s.impressions), <Change key="v" now={now.impressions} before={s.impressions} />], ["Click rate", pct(s.ctr), <Change key="r" kind="points" now={now.ctr} before={s.ctr} />], ["Position", shown(s.position), <Change key="p" kind="places" now={now.position} before={s.position} />]] as const)
              .map(([l, v, c]) => <div key={l}><dt className="text-xs text-slate-600">{l}</dt><dd>{was(s, v, c)}</dd></div>)}
          </dl> : <p className="mt-3 text-sm leading-6 text-slate-600">Google keeps 16 months, and these days are older.</p>}
          {x.part && <p className="mt-3 text-xs text-amber-800 dark:text-amber-300">Some of these days are older than the 16 months Google keeps, so the old number is too low.</p>}
        </div>
      );
    })}</div>
  );
}

const SPANS = [["period", "This period"], ["half", "6 months"], ["all", "16 months"]] as const;
function Daily({ id, name, d, notes, updates, today }: { id: string; name: string; d: OverviewData; notes: Note[]; updates: GoogleUpdate[]; today: string }) {
  const [span, setSpan] = useState<(typeof SPANS)[number][0]>("period"), [view, setView] = useState<View>("chart"), [showUpdates, setShowUpdates] = useState(true);
  const from = span === "period" ? d.periods.now.from : span === "half" ? addDays(d.latest, -182) : d.daily[0]?.day && d.daily[0].day > d.oldest ? d.daily[0].day : d.oldest;
  const rows = useMemo(() => {
    const by = new Map(d.daily.map((x) => [x.day, x])), out: { day: string; clicks: number; impressions: number; position: number | null }[] = [];
    for (let day = from; day <= d.latest; day = addDays(day, 1)) { const x = by.get(day); out.push({ day, clicks: x?.clicks ?? 0, impressions: x?.impressions ?? 0, position: x?.position ?? null }); }
    return out;
  }, [d, from]);
  const near = updates.filter((u) => u.from <= d.latest && (!u.to || u.to >= from)), mine = notes.filter((n) => n.day >= from && n.day <= d.latest);
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <Card title="Day by day" description="Hold the pointer over a day to see its numbers." actions={<span className="flex flex-wrap items-center gap-2"><Seg label="Show as" value={view} onChange={setView} options={VIEW} /><Seg label="Time" value={span} onChange={setSpan} options={SPANS} /><CsvButton what="clicks and views by day" name={`${name} by day`} rows={() => [["Date", "Clicks", "Views", "Click rate %", "Position"], ...rows.map((r) => [r.day, r.clicks, r.impressions, r.impressions ? Number(((r.clicks / r.impressions) * 100).toFixed(2)) : "", r.position])]} /></span>}>
        {view === "chart" ? <DayChart label="Clicks and views by day" days={rows.map((r) => r.day)} notes={mine} updates={showUpdates ? near : []}
          panels={[{ title: "Clicks", series: [{ label: "Clicks", color: BLUE, values: rows.map((r) => r.clicks) }] }, { title: "Views", series: [{ label: "Views", color: ORANGE, values: rows.map((r) => r.impressions) }] }]} />
          : <NumberTable label="Clicks and views by day" head={["Day", "Clicks", "Views", "Click rate", "Position"]} rows={rows.toReversed().map((r) => [dayName(r.day), r.clicks, r.impressions, r.impressions ? pct(r.clicks / r.impressions) : "–", shown(r.position)])} />}
      </Card>
      <Notes id={id} name={name} notes={notes} from={from} latest={d.latest} near={near} show={showUpdates} onShow={setShowUpdates} today={today} />
    </div>
  );
}

function Notes({ id, name, notes, from, latest, near, show, onShow, today }: { id: string; name: string; notes: Note[]; from: string; latest: string; near: GoogleUpdate[]; show: boolean; onShow: (on: boolean) => void; today: string }) {
  const [day, setDay] = useState(today), [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await noteAction(id, day, text).catch(() => null);
    setBusy(false);
    if (r?.ok) { setText(""); toast.success(r.message ?? "Saved."); } else toast.error(r?.error ?? "We couldn't reach the server. Try again.");
  };
  const drop = async (n: string) => { const r = await removeNoteAction(id, n).catch(() => null); if (!r?.ok) toast.error(r?.error ?? "We couldn't reach the server. Try again."); };
  const inside = notes.filter((n) => n.day >= from && n.day <= latest).sort((a, b) => a.day.localeCompare(b.day)), number = new Map(inside.map((n, i) => [n.id, i + 1]));
  return (
    <Card title="What happened" actions={(notes.length > 0 || near.length > 0) && <CsvButton what="notes and Google updates" name={`${name} notes`} rows={() => [["Date", "To", "Kind", "Text"], ...notes.map((n) => [n.day, "", "Note", n.text]), ...near.map((u) => [u.from, u.to, "Google update", u.name])]} />}>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="block text-sm font-medium text-slate-800">Note what you changed<Input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="New service pages went live" className="mt-1" /></label>
        <div className="flex gap-2"><Input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} aria-label="Day of the note" className="min-w-0 flex-1" /><button className={buttonClass()} disabled={busy || !text.trim() || !day}>{busy ? "Saving…" : "Add note"}</button></div>
      </form>
      {notes.length > 0 && <ul className="mt-4 max-h-56 divide-y divide-line overflow-y-auto border-t border-line">{notes.map((n) => (
        <li key={n.id} className="flex items-start gap-2.5 py-2.5 text-sm">
          <span className={cx("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[11px] font-bold", number.has(n.id) ? "border-slate-700 bg-slate-700 text-[var(--pgx-surface)]" : "border-slate-400 text-slate-500")} title={number.has(n.id) ? "Its line on the chart" : "Outside the days on the chart"}>{number.get(n.id) ?? ""}</span>
          <span className="min-w-0 flex-1"><span className="block break-words text-slate-900">{n.text}</span><span className="block text-xs text-slate-600">{dayName(n.day)}{n.by && `, ${n.by}`}</span></span>
          <button type="button" onClick={() => drop(n.id)} aria-label={`Delete the note: ${n.text}`} className="grid size-7 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-brand-500"><Icon name="x" size={14} /></button>
        </li>
      ))}</ul>}
      <div className="mt-4 border-t border-line pt-4">
        <p className="flex items-center justify-between gap-3 text-sm font-medium text-slate-800">Google&apos;s own updates<Toggle on={show} onChange={onShow} label="Shade Google's updates on the chart" /></p>
        {near.length ? <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-sm">{near.toReversed().map((u) => <li key={u.name} className="flex gap-2.5"><span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-[3px] border border-amber-500 bg-amber-300/50" /><span><span className="block text-slate-900">{u.name}</span><span className="block text-xs text-slate-600">{dayName(u.from)} to {u.to ? dayName(u.to) : "now, still rolling out"}</span></span></li>)}</ul> : <p className="mt-1 text-sm text-slate-600">None in these days.</p>}
      </div>
    </Card>
  );
}

const monthName = (m: string, long = false) => new Intl.DateTimeFormat("en-IN", { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const METRIC = [["clicks", "Clicks"], ["impressions", "Views"]] as const;
export function Months({ rows, name }: { rows: Overview["months"]; name: string }) {
  const [by, setBy] = useState<(typeof METRIC)[number][0]>("clicks"), [view, setView] = useState<View>("chart"), [at, setAt] = useState<number | null>(null), [box, W] = useWidth(900);
  const H = 210, L = 44, T = 10, B = 22, max = Math.max(4, ...rows.flatMap((r) => [r.now[by], r.before?.[by] ?? 0])), p = 10 ** Math.floor(Math.log10(max)), top = [1, 2, 4, 5, 10].map((k) => k * p).find((v) => v >= max) ?? max;
  const slot = (W - L) / rows.length, bar = Math.min(22, slot * 0.34), y = (n: number) => T + (H - T - B) * (1 - n / top), on = at == null ? null : rows[at];
  const col = (x: number, v: number, fill: string, key: string) => { const h = H - B - y(v), r = Math.min(4, h, bar / 2); return v > 0 && <path key={key} d={`M${x},${H - B}V${y(v) + r}Q${x},${y(v)} ${x + r},${y(v)}H${x + bar - r}Q${x + bar},${y(v)} ${x + bar},${y(v) + r}V${H - B}Z`} style={{ fill }} />; };
  const part = (r: Overview["months"][number]) => [r.part && "part of this month", r.beforePart && r.before && "part of the month a year before"].filter(Boolean).join(", ");
  return (
    <Card title="Month by month" description="Each month next to the same month a year before, as far back as Google goes." actions={<span className="flex flex-wrap items-center gap-2"><Seg label="Show as" value={view} onChange={setView} options={VIEW} /><Seg label="Number" value={by} onChange={setBy} options={METRIC} /><CsvButton what="the months" name={`${name} by month`} rows={() => [["Month", "Clicks", "Clicks a year before", "Views", "Views a year before", "Incomplete"], ...rows.map((r) => [r.month, r.now.clicks, r.before?.clicks, r.now.impressions, r.before?.impressions, part(r)])]} /></span>}>
      {view === "table" ? <NumberTable label="Months" head={["Month", "Clicks", "A year before", "Views", "A year before "]} rows={rows.toReversed().map((r) => [monthName(r.month, true) + (r.part ? " (part)" : ""), r.now.clicks, r.before ? num(r.before.clicks) + (r.beforePart ? " (part)" : "") : "–", r.now.impressions, r.before ? num(r.before.impressions) + (r.beforePart ? " (part)" : "") : "–"])} /> : (
        <div ref={box} className="relative" onPointerLeave={() => setAt(null)}>
          <Legend className="mb-2" items={[{ label: "This month", color: BLUE, box: true }, { label: "The same month a year before", color: GREY, box: true }]} />
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Months next to the same months a year before. The table has the same numbers." onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), i = Math.floor((((e.clientX - r.left) / r.width) * W - L) / slot); setAt(i >= 0 && i < rows.length ? i : null); }}>
            {[0, top / 2, top].map((v) => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} style={{ stroke: "var(--pgx-line)" }} /><text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums">{new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(v)}</text></g>)}
            {at != null && <rect x={L + at * slot} y={T} width={slot} height={H - T - B} className="fill-slate-900" opacity={0.06} />}
            {rows.map((r, i) => { const x = L + i * slot + slot / 2; return <g key={r.month}>{col(x - bar - 1, r.before?.[by] ?? 0, GREY, "b")}{col(x + 1, r.now[by], BLUE, "n")}{(W > 520 || (rows.length - 1 - i) % 2 === 0) && <text x={x} y={H - 5} textAnchor="middle" className="fill-slate-500 text-[11px]">{monthName(r.month)}{r.part ? "*" : ""}</text>}</g>; })}
          </svg>
          {rows.some((r) => r.part) && <p className="mt-1 text-xs text-slate-600">* Google has only part of this month so far.</p>}
          {on && <div className="pointer-events-none absolute top-6 z-10 w-52 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-3 text-xs text-slate-700 shadow-lg" style={at! < 6 ? { left: `calc(${((L + (at! + 1) * slot) / W) * 100}% + 6px)` } : { right: `calc(${(1 - (L + at! * slot) / W) * 100}% + 6px)` }}>
            <p className="mb-1 font-semibold text-slate-900">{monthName(on.month, true)}</p><p className="flex justify-between">{by === "clicks" ? "Clicks" : "Views"}<b className="tabular-nums text-slate-900">{num(on.now[by])}</b></p><p className="flex justify-between">A year before<b className="tabular-nums text-slate-900">{on.before ? num(on.before[by]) : "–"}</b></p>
            {on.before && !on.part && !on.beforePart && <p className="mt-1 border-t border-line pt-1"><Change now={on.now[by]} before={on.before[by]} /></p>}{part(on) && <p className="mt-1 border-t border-line pt-1">Only {part(on)}</p>}</div>}
        </div>
      )}
    </Card>
  );
}

/** A short list of searches with their clicks. */
export function TopList({ rows, empty }: { rows: Row[]; empty: string }) {
  if (!rows.length) return <p className="rounded-xl border border-dashed border-[var(--pgx-card-border)] px-4 py-8 text-center text-sm text-slate-600">{empty}</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--pgx-card-border)]"><table className="w-full text-sm">
      <thead className="bg-[var(--pgx-thead)] text-xs text-[var(--pgx-thead-fg)]"><tr><th scope="col" className="px-3 py-2 text-left font-semibold">Search</th>{["Clicks", "Views", "Position"].map((h) => <th key={h} scope="col" className="px-3 py-2 text-right font-semibold">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key} className="border-t border-line"><td className="break-words px-3 py-1.5 text-slate-900">{r.key}</td><td className="px-3 py-1.5 text-right font-semibold tabular-nums text-slate-900">{num(r.clicks)}</td><td className="px-3 py-1.5 text-right tabular-nums text-slate-700">{num(r.impressions)}</td><td className="px-3 py-1.5 text-right tabular-nums text-slate-700">{shown(r.position)}</td></tr>)}</tbody>
    </table></div>
  );
}
const topCsv = (rows: Row[]) => [["Search", "Clicks", "Views", "Position"], ...rows.map((r) => [r.key, r.clicks, r.impressions, r.position])];

function Words({ id, kind, list, suggested }: { id: string; kind: "brand" | "area"; list: string[]; suggested: boolean }) {
  const [open, setOpen] = useState(false), [value, setValue] = useState(list), [busy, setBusy] = useState(false), min = kind === "brand" ? 4 : 3;
  const save = async (x: string[] | null) => {
    setBusy(true);
    const r = await wordsAction(id, kind, x).catch(() => null);
    setBusy(false);
    if (r?.ok) { toast.success(r.message ?? "Saved."); setOpen(false); } else toast.error(r?.error ?? "We couldn't reach the server. Try again.");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm text-slate-700">
      <span>{kind === "brand" ? "Brand words:" : "Local words:"}</span>{list.length ? list.map((w) => <Badge key={w}>{w}</Badge>) : <span className="text-slate-600">{kind === "brand" ? "none yet" : "only “near me” and the like"}</span>}{suggested && list.length > 0 && <span className="text-xs text-slate-600">(suggested)</span>}
      <button type="button" className={buttonClass("ghost", "sm")} onClick={() => { setValue(list); setOpen(true); }}>Change words</button>
      {open && (
        <Dialog title={kind === "brand" ? "Brand words" : "Local words"} description={kind === "brand" ? "A search with one of these words counts as a brand search: the person already knows the business." : "A search with one of these words counts as local. “Near me”, “nearby” and “open now” always do."} onClose={() => setOpen(false)}>
          <TagInput value={value} onChange={setValue} label={kind === "brand" ? "Brand words" : "City and area words"} most={MOST_WORDS} length={WORD_LENGTH} clean={(raw) => cleanWords(raw, min)} placeholder={kind === "brand" ? "bright smile" : "gachibowli"} />
          <p className="mt-2 text-xs leading-5 text-slate-600">At least {min} letters each. Spaces do not matter: “bright smile” also finds “brightsmile”.</p>
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-line pt-4">{!suggested && <button type="button" disabled={busy} onClick={() => save(null)} className={cx(buttonClass("ghost"), "mr-auto")}>Use the suggested words</button>}<button type="button" className={buttonClass("secondary")} onClick={() => setOpen(false)}>Cancel</button><button type="button" disabled={busy} className={buttonClass()} onClick={() => save(value)}>{busy ? "Saving…" : "Save words"}</button></div>
        </Dialog>
      )}
    </div>
  );
}

const Part = ({ color, label, clicks, views, all }: { color: string; label: string; clicks: number; views: number; all: Sum }) => (
  <div className="rounded-xl border border-[var(--pgx-card-border)] px-3 py-2.5"><p className="flex items-center gap-1.5 text-xs text-slate-600"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />{label}</p>
    <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">{num(clicks)} <span className="font-sans text-xs font-normal text-slate-600">clicks{all.clicks > 0 && `, ${Math.round((clicks / all.clicks) * 100)}%`}</span></p><p className="text-xs tabular-nums text-slate-600">{num(views)} views{all.impressions > 0 && `, ${Math.round((views / all.impressions) * 100)}%`}</p></div>
);
function BrandCard({ id, name, d }: { id: string; name: string; d: OverviewData }) {
  const [list, setList] = useState<"brand" | "other">("other"), b = d.brand, all = d.periods.now.sum!, top = list === "brand" ? b.topBrand : b.topOther;
  return (
    <Card title="Brand and other searches" description="People who type the name already know the business. The others are new customers." actions={<CsvButton what="brand and other clicks by day" name={`${name} brand by day`} rows={() => [["Date", "Brand clicks", "Other clicks"], ...b.days.map((x) => [x.day, x.brand, x.other])]} />}>
      <Words key={b.words.join()} id={id} kind="brand" list={b.words} suggested={b.suggested} />
      <div className="mt-4 grid gap-5 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <div className="grid gap-2 sm:grid-cols-3"><Part color={BLUE} label="Brand" clicks={b.brand.clicks} views={b.brand.impressions} all={all} /><Part color={ORANGE} label="Other" clicks={b.other.clicks} views={b.other.impressions} all={all} /><Part color={GREY} label="Kept private by Google" clicks={b.hidden.clicks} views={b.hidden.impressions} all={all} /></div>
          <DayChart tall={270} label="Brand and other clicks by day" days={b.days.map((x) => x.day)} panels={[{ title: "Clicks", series: [{ label: "Brand", color: BLUE, values: b.days.map((x) => x.brand) }, { label: "Other", color: ORANGE, values: b.days.map((x) => x.other) }] }]} />
        </div>
        <div className="min-w-0"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><Seg label="Top searches" value={list} onChange={setList} options={[["other", "Top other searches"], ["brand", "Top brand searches"]] as const} /><CsvButton what="these searches" name={`${name} ${list} searches`} rows={() => topCsv(top)} /></div><TopList rows={top} empty={list === "brand" && !b.words.length ? "Add a brand word to see these." : "None in this period."} /></div>
      </div>
    </Card>
  );
}
function LocalCard({ id, name, d }: { id: string; name: string; d: OverviewData }) {
  const l = d.local, all = d.periods.now.sum!;
  return (
    <Card title="Local searches" description="Searches with “near me”, the city or an area: these bring people to the door." actions={<CsvButton what="local searches" name={`${name} local searches`} rows={() => topCsv(l.top)} />}>
      <Words key={l.words.join()} id={id} kind="area" list={l.words} suggested={l.suggested} />
      <div className="mt-4 space-y-4">
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">{([["Clicks", num(l.now.clicks), <Change key="c" now={l.now.clicks} before={l.before.clicks} />], ["Views", num(l.now.impressions), <Change key="v" now={l.now.impressions} before={l.before.impressions} />], ["Average position", shown(l.now.position), <Change key="p" kind="places" now={l.now.position} before={l.before.position} />], ["Share of all clicks", all.clicks ? `${Math.round((l.now.clicks / all.clicks) * 100)}%` : "–", <span key="s" className="text-slate-600">{words(l.searches, "different search", "different searches")}</span>]] as const)
          .map(([k, v, c]) => <div key={k} className="rounded-xl border border-[var(--pgx-card-border)] p-4"><dt className="text-xs text-slate-600">{k}</dt><dd className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">{v}</dd><dd className="mt-1 text-xs">{c}</dd></div>)}</dl>
        {l.top.length > 5 ? <div className="grid gap-4 xl:grid-cols-2"><TopList rows={l.top.slice(0, 5)} empty="" /><TopList rows={l.top.slice(5)} empty="" /></div> : <TopList rows={l.top} empty="No local search in this period." />}
      </div>
    </Card>
  );
}

export function OverviewPanel({ id, name, d, notes, updates, today }: { id: string; name: string; d: OverviewData; notes: Note[]; updates: GoogleUpdate[]; today: string }) {
  return (
    <div className="space-y-5">
      <Tiles d={d} />
      <Card title="Against earlier times" description={`This period is ${range(d.periods.now)}, the last day Google has published.`}><Compare periods={d.periods} /></Card>
      <Daily id={id} name={name} d={d} notes={notes} updates={updates} today={today} />
      <Months rows={d.months} name={name} />
      <BrandCard id={id} name={name} d={d} />
      <LocalCard id={id} name={name} d={d} />
    </div>
  );
}
