"use client";
// The month as a tray of tiles (after React Bits' advent calendar): a count down to the next post, the month's numbers,
// and a tile for every day under its weekday. An empty day is a closed door that opens a new post; a day with posts
// shows its picture or words and opens the list. What is left of the first and the last week leads to the other months.
import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { Button, cx } from "@/components/ui";
import { GlowButton, RollingNumber } from "@/components/premium";
import { Icon, type IconName } from "@/components/icons";
import { Dialog } from "@/components/gmb/reviews/shared";
import { addMonths, dayIn, gridDays, showDay, showMonth, showTime, timeIn } from "@/lib/gmb/posts/rules";
import type { CalPost, GooglePost } from "@/lib/gmb/posts/types";
import { LOOKS, PostRow, lookOf, titleOf, type Look } from "./parts";

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LEGEND: Look[] = [LOOKS.posted, LOOKS.planned, LOOKS.waiting, LOOKS.draft, LOOKS.due];
type Entry = { key: string; look: Look; label: string; time: string; title: string; text: string; picture: string; post: CalPost | null };

const TILE = "pgx-tile relative isolate flex min-w-0 flex-col justify-between overflow-hidden rounded-[var(--pgx-r-ctl)] border p-1.5 text-left sm:rounded-[14px] sm:p-2.5";
const PRESS = "transition-[transform,border-color,box-shadow] duration-150 active:scale-[.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";
const enter = (i: number) => ({ "--i": i }) as CSSProperties;

function Chip({ look, className }: { look: Look; className?: string }) {
  return <span title={look.label} className={cx("grid size-5 shrink-0 place-items-center rounded-md sm:size-7 sm:rounded-lg", look.chip, className)}><Icon name={look.icon} size={13} strokeWidth={2.4} /></span>;
}

export function Calendar({ clientId, posts, google, tz, connected, onNew, onEdit, onZone }: {
  clientId: string; posts: CalPost[]; google: GooglePost[]; tz: string; connected: boolean; onNew: (day: string) => void; onEdit: (p: CalPost) => void; onZone: () => void;
}) {
  const today = dayIn(new Date(), tz), thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [picked, setPicked] = useState("");
  const by = new Map<string, Entry[]>();
  const add = (at: string | null, e: Omit<Entry, "time">) => { if (at) { const d = dayIn(at, tz); by.set(d, [...(by.get(d) ?? []), { ...e, time: timeIn(at, tz) }]); } };
  for (const p of posts) { const look = lookOf(p); add(p.status === "posted" ? p.postedAt : p.scheduledAt, { key: p.id, look, label: look.label, title: titleOf(p), text: p.text, picture: p.picture?.path ?? "", post: p }); }
  // posts on Google that did not come from here
  const ours = new Set(posts.map((p) => p.googleName).filter(Boolean));
  for (const g of google) if (g.at && !ours.has(g.name) && g.state !== "rejected") {
    const planned = g.state === "scheduled";
    add(g.at, { key: g.name, look: planned ? LOOKS.planned : LOOKS.posted, label: planned ? "Planned on Google" : "On Google", title: g.title || g.text, text: g.text || g.title, picture: g.photo, post: null });
  }
  for (const list of by.values()) list.sort((a, b) => a.time.localeCompare(b.time));

  const cells = gridDays(month), days = cells.filter((d) => d.startsWith(month)), before = cells.indexOf(days[0]), after = cells.length - before - days.length;
  const inMonth = (m: string) => [...by].filter(([d]) => d.startsWith(m)).flatMap(([, x]) => x);
  const here = inMonth(month), count = (...looks: Look[]) => here.filter((x) => looks.includes(x.look)).length;
  const list = by.get(picked) ?? [];
  const go = (n: number) => setMonth(addMonths(month, n));

  return (
    <section aria-label="Calendar" className="overflow-x-clip rounded-[22px] border border-[var(--pgx-card-border)] bg-surface p-1.5 shadow-[var(--pgx-card-shadow)] sm:p-2">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-3 pb-4 pt-3 sm:px-4">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500"><Icon name="calendar" size={14} />{here.length ? `${here.length} ${here.length === 1 ? "post" : "posts"} this month` : "No posts this month"}</p>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 sm:text-[1.75rem] sm:leading-9" aria-live="polite">{showMonth(month)}</h2>
          <p className="mt-0.5 text-sm text-slate-500">Press a day to write a post for it.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={onZone} title="Time zone of the business"><Icon name="globe" size={14} />{tz.replace(/_/g, " ")}</Button>
          {month !== thisMonth && <Button type="button" variant="secondary" onClick={() => setMonth(thisMonth)}>Today</Button>}
          <Button type="button" variant="secondary" aria-label="Month before" onClick={() => go(-1)}><Icon name="chevronLeft" size={16} /></Button>
          <Button type="button" variant="secondary" aria-label="Next month" onClick={() => go(1)}><Icon name="chevronRight" size={16} /></Button>
          <GlowButton type="button" onClick={() => onNew("")} className="text-sm"><Icon name="plus" size={15} />New post</GlowButton>
        </div>
      </header>

      <div className="rounded-2xl border border-line bg-[var(--pgx-track)] p-1.5 sm:rounded-[20px]">
        <div className="grid grid-cols-7 gap-1 sm:auto-rows-[6.25rem] sm:gap-1.5">
          <NextPost posts={posts} tz={tz} connected={connected} onNew={() => onNew("")} onOpen={onEdit} />
          <Count n={count(LOOKS.posted)} look={LOOKS.posted} text="On Google" i={1} className="col-span-2 sm:col-span-1" />
          <Count n={count(LOOKS.planned)} look={LOOKS.planned} text="Planned" i={2} className="col-span-2 sm:col-span-1" />
          <Count n={count(LOOKS.waiting, LOOKS.due, LOOKS.failed, LOOKS.returned)} look={LOOKS.waiting} text="Need you" i={3} className="col-span-3 sm:col-span-1" />
        </div>
        <div aria-hidden="true" className="grid grid-cols-7 gap-1 py-1.5 text-center text-[0.6875rem] font-medium text-slate-600 sm:gap-1.5 sm:py-2 sm:text-xs">{WEEK.map((d) => <span key={d}>{d}</span>)}</div>
        <div key={month} className="grid grid-cols-7 gap-1 sm:auto-rows-[6.25rem] sm:gap-1.5">
          {before > 0 && <MonthTile month={addMonths(month, -1)} n={inMonth(addMonths(month, -1)).length} span={before} icon="chevronLeft" onClick={() => go(-1)} i={4} />}
          {days.map((d, i) => <Day key={d} day={d} today={today} items={by.get(d) ?? []} i={i + 4} onNew={onNew} onPick={setPicked} />)}
          {after > 0 && <MonthTile month={addMonths(month, 1)} n={inMonth(addMonths(month, 1)).length} span={after} icon="chevronRight" onClick={() => go(1)} i={days.length + 4} />}
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 px-3 pb-2 pt-3 text-xs text-slate-600 sm:px-4">{LEGEND.map((l) => <li key={l.label} className="flex items-center gap-1.5"><span className={cx("grid size-5 place-items-center rounded-md", l.chip)}><Icon name={l.icon} size={11} strokeWidth={2.6} /></span>{l.short}</li>)}</ul>

      {picked && list.length > 0 && (
        <Dialog title={showDay(picked)} description={`${list.length} ${list.length === 1 ? "post" : "posts"}, times are ${tz.replace(/_/g, " ")} time`} onClose={() => setPicked("")}>
          <div className="-m-5">
            <ul className="divide-y divide-line">
              {list.map((x) => x.post ? <PostRow key={x.key} clientId={clientId} post={x.post} tz={tz} connected={connected} onEdit={(p) => { setPicked(""); onEdit(p); }} />
                : (
                  <li key={x.key} className="flex gap-3.5 p-4 text-sm text-slate-700">
                    {/* eslint-disable-next-line @next/next/no-img-element -- Google's own picture address */}
                    {x.picture && <img src={x.picture} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-20 shrink-0 rounded-lg border border-line object-cover" />}
                    <div className="min-w-0"><p className="text-xs font-medium text-slate-500">{x.label}, {x.time}. Not made here.</p>{x.title !== x.text && <p className="mt-1.5 font-semibold text-slate-900">{x.title}</p>}<p className="mt-1.5 line-clamp-6 whitespace-pre-line [overflow-wrap:anywhere]">{x.text}</p></div>
                  </li>
                ))}
            </ul>
            {picked >= today && <p className="border-t border-line p-4"><Button type="button" variant="secondary" onClick={() => { const d = picked; setPicked(""); onNew(d); }}><Icon name="plus" size={14} />Another post on this day</Button></p>}
          </div>
        </Dialog>
      )}
    </section>
  );
}

function Day({ day, today, items, i, onNew, onPick }: { day: string; today: string; items: Entry[]; i: number; onNew: (d: string) => void; onPick: (d: string) => void }) {
  const past = day < today, isToday = day === today, n = Number(day.slice(8)), first = items.find((x) => x.look.urgent) ?? items[0], picture = items.find((x) => x.picture)?.picture;
  const number = <span className="text-sm font-semibold leading-none tabular-nums sm:text-xl">{n}</span>;
  if (!first && past) return <div style={enter(i)} className={cx(TILE, "min-h-14 border-transparent bg-surface/45 text-slate-400 sm:min-h-0")}>{number}<span className="sr-only">No posts</span></div>;
  if (!first) return (
    <button type="button" style={enter(i)} aria-label={`${showDay(day)}${isToday ? ", today" : ""}: write a post`} onClick={() => onNew(day)} className={cx("pgx-tile pgx-door group relative min-h-14 rounded-[var(--pgx-r-ctl)] text-left sm:min-h-0 sm:rounded-[14px]", PRESS)}>
      <span className="absolute inset-0 grid place-items-center rounded-[inherit] border border-brand-500 bg-brand-50 text-brand-700"><Icon name="plus" size={20} /></span>
      <span className={cx("pgx-door-face absolute inset-0 flex flex-col justify-between rounded-[inherit] border p-1.5 sm:p-2.5", isToday ? "border-brand-600 bg-btn text-btn-fg" : "border-[var(--pgx-card-border)] bg-surface text-slate-700")}>{number}{isToday && <span className="text-[0.625rem] font-medium leading-none sm:text-xs">Today</span>}</span>
    </button>
  );
  const light = isToday || !!picture;
  return (
    <button type="button" style={enter(i)} aria-label={`${showDay(day)}${isToday ? ", today" : ""}: ${items.length} ${items.length === 1 ? "post" : "posts"}. ${first.label}: ${first.title.slice(0, 80)}`} onClick={() => onPick(day)}
      className={cx(TILE, PRESS, "group min-h-14 hover:shadow-[var(--pgx-lift)] sm:min-h-0", isToday ? "border-brand-600 bg-btn ring-2 ring-brand-500/40" : first.look.urgent ? "border-red-400 bg-surface hover:border-red-500" : "border-[var(--pgx-card-border)] bg-surface hover:border-brand-500", picture ? "text-white" : isToday ? "text-btn-fg" : "text-slate-900")}>
      {picture && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- our own route or Google's own address, already small */}
          <img src={picture} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 -z-10 size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />
          <span className="absolute inset-0 -z-10 bg-gradient-to-b from-[#020617b3] via-[#02061759] to-[#020617d9]" />
        </>
      )}
      <span className="flex items-start justify-between gap-1">
        {number}
        <span className="hidden items-center gap-1 sm:flex">{items.length > 1 && <span className={cx("grid h-7 place-items-center rounded-lg px-1.5 text-xs font-semibold tabular-nums", light ? "bg-white/20" : "pgx-label bg-slate-100 text-slate-700")}>{items.length}</span>}<Chip look={first.look} /></span>
      </span>
      <Chip look={first.look} className="self-end sm:hidden" />
      <span className="hidden text-xs font-medium leading-4 [overflow-wrap:anywhere] sm:line-clamp-2">{first.title}</span>
    </button>
  );
}

function MonthTile({ month, n, span, icon, onClick, i }: { month: string; n: number; span: number; icon: IconName; onClick: () => void; i: number }) {
  const name = showMonth(month).split(" ")[0], back = icon === "chevronLeft";
  return (
    <button type="button" onClick={onClick} style={{ ...enter(i), gridColumn: `span ${span}` }} aria-label={`${showMonth(month)}: ${n} ${n === 1 ? "post" : "posts"}`}
      className={cx(TILE, PRESS, "group min-h-14 border-line bg-surface-2 text-slate-600 hover:border-brand-500 hover:text-slate-900 sm:min-h-0", !back && "items-end text-right")}>
      <Icon name={icon} size={16} className={cx("transition-transform duration-200 motion-reduce:transition-none", back ? "group-hover:-translate-x-0.5" : "group-hover:translate-x-0.5")} />
      <span className="max-w-full"><span className={cx("block truncate text-[0.6875rem] font-semibold sm:text-sm", span === 1 && "max-sm:hidden")}>{span === 1 ? name.slice(0, 3) : name}</span><span className={cx("block text-[0.6875rem] leading-4 text-slate-500", span < 3 && "max-sm:hidden")}>{n ? `${n} ${n === 1 ? "post" : "posts"}` : "No posts"}</span></span>
    </button>
  );
}

function Count({ n, look, text, i, className }: { n: number; look: Look; text: string; i: number; className: string }) {
  return (
    <div style={enter(i)} className={cx(TILE, "border-[var(--pgx-card-border)] bg-surface", className)}>
      <span className="flex items-start justify-between gap-1"><span className="text-xl font-semibold leading-none tabular-nums text-slate-900 sm:text-2xl">{n}</span><Chip look={look} /></span>
      <span className="mt-1.5 text-xs font-medium text-slate-600">{text}</span>
    </div>
  );
}

const everySecond = (tick: () => void) => { const t = setInterval(tick, 1000); return () => clearInterval(t); };
const nowSeconds = () => Math.floor(Date.now() / 1000);

/** How long until the next planned post, with its picture. */
function NextPost({ posts, tz, connected, onNew, onOpen }: { posts: CalPost[]; tz: string; connected: boolean; onNew: () => void; onOpen: (p: CalPost) => void }) {
  const now = useSyncExternalStore(everySecond, nowSeconds, () => 0);
  const at = (p: CalPost) => Math.floor(new Date(p.scheduledAt!).getTime() / 1000);
  const next = posts.filter((p) => p.status === "scheduled" && p.scheduledAt && at(p) > now).sort((a, b) => at(a) - at(b))[0];
  const left = next && now ? at(next) - now : 0;
  const parts: [number, string][] = [[Math.floor(left / 86400), "d"], [Math.floor(left / 3600) % 24, "h"], [Math.floor(left / 60) % 60, "m"], [left % 60, "s"]];
  return (
    <button type="button" style={enter(0)} onClick={() => (next ? onOpen(next) : onNew())} aria-label={next ? `Next post: ${titleOf(next).slice(0, 80)}, ${showTime(next.scheduledAt!, tz)}` : "Nothing planned. Write a post"}
      className={cx("pgx-tile group relative col-span-7 flex min-h-24 items-center justify-between gap-3 overflow-hidden rounded-[var(--pgx-r-ctl)] border border-[var(--pgx-card-border)] bg-surface py-2 pl-4 pr-3 text-left hover:border-brand-500 sm:col-span-4 sm:min-h-0 sm:rounded-[14px]", PRESS)}>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-slate-500">{next ? (connected ? "Next post goes up in" : "Time to put up the next post in") : "Nothing planned yet"}</span>
        {next ? (
          <span className="mt-1.5 flex items-baseline gap-2 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-[1.625rem]">
            {parts.slice(parts[0][0] ? 0 : 1).map(([n, unit]) => <span key={unit} className="flex items-baseline"><RollingNumber value={n} digits={unit === "d" ? 1 : 2} /><span className="ml-0.5 text-xs font-medium tracking-normal text-slate-500">{unit}</span></span>)}
          </span>
        ) : <span className="mt-1 block text-lg font-semibold text-slate-900">Write the first one</span>}
        {next && <span className="mt-1.5 block truncate text-xs text-slate-600">{titleOf(next)}</span>}
      </span>
      <span aria-hidden="true" className="relative mr-1 block h-16 w-20 shrink-0 transition-transform duration-300 group-hover:-rotate-2 motion-reduce:transition-none">
        <span className="absolute inset-0 rotate-6 rounded-lg border border-[var(--pgx-card-border)] bg-brand-100" />
        <span className="absolute inset-0 grid -rotate-3 place-items-center overflow-hidden rounded-lg border border-[var(--pgx-card-border)] bg-btn text-btn-fg shadow-md">
          {/* eslint-disable-next-line @next/next/no-img-element -- our own route, already the right size */}
          {next?.picture ? <img src={next.picture.path} alt="" className="size-full object-cover" /> : <Icon name={next ? "megaphone" : "plus"} size={26} />}
        </span>
      </span>
    </button>
  );
}
