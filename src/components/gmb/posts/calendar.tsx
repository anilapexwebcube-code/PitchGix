"use client";
// The month: the business's planned and published posts on their days. An empty day opens a new post, a day with
// posts lists them under the grid.
import { useState } from "react";
import { Button, Card, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { addMonths, dayIn, gridDays, showDay, showMonth, timeIn } from "@/lib/gmb/posts/rules";
import type { CalPost, GooglePost } from "@/lib/gmb/posts/types";
import { PostRow, lookOf } from "./parts";

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LEGEND = [["bg-emerald-500", "On Google"], ["bg-brand-500", "Planned"], ["bg-amber-500", "Waiting for approval"], ["bg-slate-400", "Draft"], ["bg-red-500", "Needs you"]] as const;
type Entry = { key: string; dot: string; label: string; time: string; text: string; post: CalPost | null; google: GooglePost | null };

export function Calendar({ clientId, posts, google, tz, connected, onNew, onEdit }: { clientId: string; posts: CalPost[]; google: GooglePost[]; tz: string; connected: boolean; onNew: (day: string) => void; onEdit: (p: CalPost) => void }) {
  const today = dayIn(new Date(), tz);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState("");
  const days = gridDays(month), by = new Map<string, Entry[]>();
  const add = (at: string | null, e: Omit<Entry, "time">) => { if (at) { const d = dayIn(at, tz); by.set(d, [...(by.get(d) ?? []), { ...e, time: timeIn(at, tz) }]); } };
  for (const p of posts) { const l = lookOf(p); add(p.status === "posted" ? p.postedAt : p.scheduledAt, { key: p.id, dot: l.dot, label: l.label, text: p.text, post: p, google: null }); }
  // posts on Google that did not come from here
  const ours = new Set(posts.map((p) => p.googleName).filter(Boolean));
  for (const g of google) if (g.at && !ours.has(g.name) && g.state !== "rejected") add(g.at, { key: g.name, dot: g.state === "scheduled" ? "bg-brand-500" : "bg-emerald-500", label: g.state === "scheduled" ? "Planned on Google" : "On Google", text: g.text || g.title, post: null, google: g });
  for (const list of by.values()) list.sort((a, b) => a.time.localeCompare(b.time));
  const list = by.get(picked) ?? [];

  return (
    <Card padded={false} title={showMonth(month)} description={`Times are ${tz.replace(/_/g, " ")} time`} actions={
      <div className="flex items-center gap-1.5">
        {month !== today.slice(0, 7) && <Button type="button" size="sm" variant="ghost" onClick={() => setMonth(today.slice(0, 7))}>Today</Button>}
        <Button type="button" size="sm" variant="secondary" aria-label="Month before" onClick={() => setMonth(addMonths(month, -1))}><span aria-hidden="true">←</span></Button>
        <Button type="button" size="sm" variant="secondary" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><span aria-hidden="true">→</span></Button>
      </div>}>
      <div className="p-3 sm:p-4">
        <div className="grid grid-cols-7 gap-1 pb-1.5 text-center text-xs font-medium text-slate-500">{WEEK.map((d) => <span key={d}>{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            const items = by.get(d) ?? [], past = d < today, other = !d.startsWith(month);
            const label = `${showDay(d)}: ${items.length ? `${items.length} ${items.length === 1 ? "post" : "posts"}` : past ? "no posts" : "write a post"}`;
            return (
              <button key={d} type="button" aria-label={label} aria-pressed={items.length ? picked === d : undefined} disabled={past && !items.length} onClick={() => (items.length ? setPicked(picked === d ? "" : d) : onNew(d))}
                className={cx("group flex min-h-14 flex-col gap-1 rounded-lg border p-1 text-left align-top transition-colors sm:min-h-24 sm:p-1.5", picked === d ? "border-brand-600 bg-brand-50" : "border-line", !(past && !items.length) && "hover:border-brand-500", (other || (past && !items.length)) && "bg-surface-2", other && "opacity-60")}>
                <span className="flex w-full items-center justify-between">
                  <span className={cx("grid size-5 place-items-center rounded-full text-xs tabular-nums", d === today ? "bg-brand-600 font-semibold text-white" : "text-slate-600")}>{Number(d.slice(8))}</span>
                  {!past && !items.length && <Icon name="plus" size={13} className="hidden text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block" />}
                </span>
                <span className="flex flex-wrap gap-1 sm:hidden">{items.slice(0, 4).map((x) => <span key={x.key} className={cx("size-2 rounded-full", x.dot)} />)}</span>
                <span className="hidden w-full min-w-0 flex-col gap-1 sm:flex">
                  {items.slice(0, 2).map((x) => (
                    <span key={x.key} title={x.label} className="flex min-w-0 items-start gap-1.5 rounded-md border border-line bg-surface px-1.5 py-1 text-[11px] leading-4 text-slate-700">
                      <span className={cx("mt-1 size-2 shrink-0 rounded-full", x.dot)} /><span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{x.text}</span>
                    </span>
                  ))}
                  {items.length > 2 && <span className="px-1 text-[11px] font-medium text-slate-500">{items.length - 2} more</span>}
                </span>
              </button>
            );
          })}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">{LEGEND.map(([dot, text]) => <li key={text} className="flex items-center gap-1.5"><span className={cx("size-2 rounded-full", dot)} />{text}</li>)}</ul>
      </div>
      {picked && list.length > 0 && (
        <section aria-label={`Posts on ${showDay(picked)}`} className="border-t border-line">
          <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4"><h3 className="text-sm font-semibold text-slate-900">{showDay(picked)}</h3>{picked >= today && <Button type="button" size="sm" variant="secondary" onClick={() => onNew(picked)}><Icon name="plus" size={14} />Another post</Button>}</header>
          <ul className="divide-y divide-line">
            {list.map((x) => x.post ? <PostRow key={x.key} clientId={clientId} post={x.post} tz={tz} connected={connected} onEdit={onEdit} />
              : <li key={x.key} className="p-4 text-sm text-slate-700"><p className="text-xs font-medium text-slate-500">{x.label}, {x.time}. Not made here.</p><p className="mt-1.5 line-clamp-4 whitespace-pre-line [overflow-wrap:anywhere]">{x.text}</p></li>)}
          </ul>
        </section>
      )}
    </Card>
  );
}
