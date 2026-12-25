"use client";
// The list of conversations: tick many, star, archive, snooze, label, and the keyboard shortcuts known from Gmail.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { openCompose } from "@/components/compose";
import { Icon, type IconName } from "@/components/icons";
import { MenuHead, MenuItem, MenuLine, Pop } from "@/components/pop";
import { PersonCard } from "@/components/person-card";
import { toast } from "@/components/toast";
import { Badge, cx } from "@/components/ui";
import { WhenMenu, whenText } from "@/components/when-menu";
import { PRIORITIES, PRIORITY_LABEL, PRIORITY_TONE } from "@/lib/ai-labels";
import { stageInfo } from "@/lib/deal-stages";
import type { MailRow } from "@/lib/webmail/list";
import { MAIL_DRAG, type Folder, type Label, type ThreadAct } from "@/lib/webmail/shared";
import type { ActionResult } from "@/components/forms";
import { snoozeAction, threadAction } from "./mail-actions";
import { LabelMenu, LabelTag } from "./labels";

/** A Gmail conversation has its own page; one with a contact opens by the contact. */
export const mailHref = (r: { id: string; box: boolean }) => (r.box ? `/inbox/m/${r.id}` : `/inbox/${r.id}`);
const never = () => () => {};
/** Times are shown on the user's own clock, which only the browser knows. */
export const useBrowser = () => useSyncExternalStore(never, () => true, () => false);
export function mailTime(iso: string) {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "2-digit" } : {}) });
}

export const tool = "grid size-9 shrink-0 place-items-center rounded-full text-slate-600 outline-none hover:bg-slate-200 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40";
export const Act = ({ label, icon, on, disabled, className }: { label: string; icon: IconName; on: () => void; disabled?: boolean; className?: string }) => (
  <button type="button" aria-label={label} title={label} disabled={disabled} onClick={on} className={cx(tool, className)}><Icon name={icon} size={17} /></button>
);

const DONE: Partial<Record<ThreadAct, [text: string, back: ThreadAct]>> = {
  archive: ["Archived", "inbox"], trash: ["Moved to Trash", "restore"], spam: ["Marked as spam", "notspam"], inbox: ["Moved to Inbox", "archive"], restore: ["Moved to Inbox", "trash"], notspam: ["Moved to Inbox", "spam"], unsnooze: ["Back in the inbox", "archive"],
};
const PATCH: Partial<Record<ThreadAct, (r: MailRow) => MailRow>> = {
  star: (r) => ({ ...r, starred: true }), unstar: (r) => ({ ...r, starred: false }), important: (r) => ({ ...r, important: true }), notimportant: (r) => ({ ...r, important: false }),
  read: (r) => ({ ...r, unread: 0 }), unread: (r) => ({ ...r, unread: Math.max(1, r.unread) }),
};

const SHORTCUTS: [string, string][] = [["c", "Compose"], ["/", "Search"], ["j / k", "Next / previous conversation"], ["Enter or o", "Open"], ["x", "Select"], ["e", "Archive"], ["s", "Star"], ["#", "Delete"], ["!", "Spam"], ["Shift + i", "Mark as read"], ["Shift + u", "Mark as unread"], ["r", "Refresh"], ["?", "Show this list"]];

export function MailList({ rows, folder, labels, ready, own, from, total, older, newer, priority, sort, owners }: {
  rows: MailRow[]; folder: Folder | ""; labels: Label[]; ready: boolean; own: boolean; from: number; total: number; older: string; newer: string;
  /** names by user id, while an admin looks at everyone's conversations */
  owners: Record<string, string> | null;
  /** links for the filter menu */
  priority: { on: string; links: Record<string, string> }; sort: { on: boolean; newest: string; first: string };
}) {
  const router = useRouter(), browser = useBrowser();
  const [picked, setPicked] = useState<string[]>([]);
  const [change, setChange] = useState<{ of: MailRow[]; gone: string[]; rows: Record<string, MailRow> }>({ of: rows, gone: [], rows: {} });
  const [cursor, setCursor] = useState(-1), [help, setHelp] = useState(false);
  const [busy, start] = useTransition();
  const last = useRef("");
  // new rows from the server replace what was only changed on screen
  const shown = useMemo(() => (change.of === rows ? rows.filter((r) => !change.gone.includes(r.id)).map((r) => change.rows[r.id] ?? r) : rows), [rows, change]);
  const chosen = picked.filter((id) => shown.some((r) => r.id === id)), some = shown.filter((r) => chosen.includes(r.id));
  const edit = (ids: string[], f: (r: MailRow) => MailRow) => setChange((c) => { const b = c.of === rows ? c : { of: rows, gone: [], rows: {} }; return { ...b, rows: { ...b.rows, ...Object.fromEntries(rows.filter((r) => ids.includes(r.id)).map((r) => [r.id, f(b.rows[r.id] ?? r)])) } }; });
  const hide = (ids: string[]) => setChange((c) => { const b = c.of === rows ? c : { of: rows, gone: [], rows: {} }; return { ...b, gone: [...b.gone, ...ids] }; });
  const reset = () => setChange({ of: rows, gone: [], rows: {} });

  function run(ids: string[], call: () => Promise<ActionResult>, after?: () => void) {
    start(async () => {
      const r = await call().catch(() => null);
      if (r?.ok) after?.(); else { reset(); toast.error(r?.error || "PitchGix could not be reached. Try again."); }
    });
  }
  function act(ids: string[], a: ThreadAct) {
    if (!ids.length) return;
    const f = PATCH[a], d = DONE[a];
    if (f) edit(ids, f); else { if (folder !== "all" || a === "trash" || a === "spam") hide(ids); setPicked([]); }
    run(ids, () => threadAction(ids, a), d && (() => toast.action(ids.length > 1 ? `${ids.length} conversations.` : "1 conversation.", { title: d[0], label: "Undo", run: () => act(ids, d[1]) })));
  }
  function snooze(ids: string[], until: Date) {
    hide(ids);
    setPicked([]);
    run(ids, () => snoozeAction(ids, until.toISOString()), () => toast.action(`Until ${whenText(until)}.`, { title: "Snoozed", label: "Undo", run: () => act(ids, "unsnooze") }));
  }
  function pick(id: string, range: boolean) {
    const a = shown.findIndex((r) => r.id === last.current), b = shown.findIndex((r) => r.id === id);
    const ids = range && a >= 0 ? shown.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.id) : [id];
    const on = !chosen.includes(id);
    setPicked(on ? [...new Set([...chosen, ...ids])] : chosen.filter((x) => !ids.includes(x)));
    last.current = id;
  }

  // ---------- keyboard ----------
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keys.current = (e) => {
      const el = e.target as HTMLElement;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || el.closest?.("input, textarea, select, [contenteditable=true], [role=dialog], dialog, [data-pop]")) return;
      const row = shown[cursor], ids = chosen.length ? chosen : row ? [row.id] : [];
      const go = (n: number) => { const i = Math.max(0, Math.min(shown.length - 1, n)); setCursor(i); document.getElementById(`mail-${shown[i]?.id}`)?.scrollIntoView({ block: "nearest" }); };
      const list: Record<string, (() => void) | undefined> = {
        c: () => openCompose(), "/": () => document.getElementById("mail-search")?.focus(), j: () => go(cursor + 1), k: () => go(cursor - 1), o: row && (() => router.push(mailHref(row))), "?": () => setHelp(true), r: () => router.refresh(),
        ...(el.closest?.("a, button") ? {} : { Enter: row && (() => router.push(mailHref(row))) }),
        ...(own ? { x: row && (() => pick(row.id, false)), e: () => act(ids, "archive"), I: () => act(ids, "read"), U: () => act(ids, "unread"), ...(ready ? { s: () => act(ids, row?.starred ? "unstar" : "star"), "#": () => act(ids, "trash"), "!": () => act(ids, "spam") } : {}) } : {}),
      };
      const f = list[e.key];
      if (f) { e.preventDefault(); f(); }
    };
  });
  useEffect(() => { const on = (e: KeyboardEvent) => keys.current(e); document.addEventListener("keydown", on); return () => document.removeEventListener("keydown", on); }, []);

  const allOn = shown.length > 0 && chosen.length === shown.length;
  const back: [ThreadAct, string, IconName] | null = folder === "trash" ? ["restore", "Move to Inbox", "unarchive"] : folder === "spam" ? ["notspam", "Not spam", "unarchive"] : folder === "snoozed" ? ["unsnooze", "Unsnooze", "unarchive"] : folder === "archived" ? ["inbox", "Move to Inbox", "unarchive"] : null;
  const labelMenu = (ids: string[], of: MailRow[]) => (
    <LabelMenu ids={ids} labels={labels} on={labels.filter((l) => of.length > 0 && of.every((r) => r.labels.some((x) => x.id === l.id))).map((l) => l.id)} className={tool} trigger={<Icon name="tag" size={17} />}
      onChange={(l, on) => edit(ids, (r) => ({ ...r, labels: on ? [...r.labels.filter((x) => x.id !== l.id), l] : r.labels.filter((x) => x.id !== l.id) }))} />
  );
  return (
    <>
      <div className="flex min-h-12 flex-wrap items-center gap-0.5 border-b border-[var(--pgx-line)] px-2 py-1">
        {own && <>
          <input type="checkbox" aria-label={allOn ? "Select none" : "Select all"} checked={allOn} disabled={!shown.length} ref={(el) => { if (el) el.indeterminate = chosen.length > 0 && !allOn; }} onChange={() => setPicked(allOn ? [] : shown.map((r) => r.id))} className="ml-2.5 size-4 cursor-pointer accent-[var(--color-brand-600)]" />
          <Pop label="Select" className={cx(tool, "size-7!")} trigger={<Icon name="chevronDown" size={14} />}>
            {(close) => ([["All", () => true], ["None", () => false], ["Read", (r) => !r.unread], ["Unread", (r) => r.unread > 0], ...(ready ? [["Starred", (r: MailRow) => r.starred], ["Not starred", (r: MailRow) => !r.starred]] : [])] as [string, (r: MailRow) => boolean][]).map(([name, f]) => <MenuItem key={name} onClick={() => { close(); setPicked(shown.filter(f).map((r) => r.id)); }}>{name}</MenuItem>)}
          </Pop>
        </>}
        {chosen.length > 0 ? <>
          {back ? <Act label={back[1]} icon={back[2]} on={() => act(chosen, back[0])} /> : <Act label="Archive" icon="archive" on={() => act(chosen, "archive")} />}
          {ready && folder !== "spam" && <Act label="Report spam" icon="spam" on={() => act(chosen, "spam")} />}
          {ready && folder !== "trash" && <Act label="Delete" icon="trash" on={() => act(chosen, "trash")} />}
          <span className="mx-1 h-5 w-px bg-[var(--pgx-card-border)]" aria-hidden />
          {some.some((r) => r.unread) ? <Act label="Mark as read" icon="mailOpen" on={() => act(chosen, "read")} /> : <Act label="Mark as unread" icon="mailboxes" on={() => act(chosen, "unread")} />}
          {ready && <Pop label="Snooze" className={tool} trigger={<Icon name="clock" size={17} />}>{(close) => <WhenMenu kind="snooze" onPick={(d) => { close(); snooze(chosen, d); }} />}</Pop>}
          {ready && labelMenu(chosen, some)}
          {ready && <Pop label="More" className={tool} trigger={<Icon name="more" size={17} strokeWidth={3} />}>
            {(close) => ([["star", "Add star", "star"], ["unstar", "Remove star", "star"], ["important", "Mark as important", "important"], ["notimportant", "Mark as not important", "important"]] as [ThreadAct, string, IconName][]).map(([a, name, icon]) => <MenuItem key={a} icon={icon} onClick={() => { close(); act(chosen, a); }}>{name}</MenuItem>)}
          </Pop>}
          <span className="ml-1 text-xs font-medium text-slate-600">{chosen.length} selected</span>
        </> : <>
          <Act label="Refresh" icon="refresh" on={() => start(() => router.refresh())} className={busy ? "[&>svg]:animate-spin" : ""} />
          {folder !== "sent" && <Pop label="Filter and sort" className={cx(tool, (priority.on || sort.on) && "bg-brand-100 text-brand-800")} trigger={<Icon name="settings" size={16} />}>
            {(close) => <div className="w-56">
              <MenuHead>Priority, read by the AI</MenuHead>
              {[["", "Any priority"], ...PRIORITIES.map((p) => [p, PRIORITY_LABEL[p]]), ["none", "Not read yet"]].map(([k, name]) => <MenuItem key={k} active={priority.on === k} onClick={() => { close(); router.push(priority.links[k]); }}>{name}</MenuItem>)}
              <MenuLine />
              <MenuItem active={!sort.on} onClick={() => { close(); router.push(sort.newest); }}>Newest first</MenuItem>
              <MenuItem active={sort.on} onClick={() => { close(); router.push(sort.first); }}>Highest priority first</MenuItem>
            </div>}
          </Pop>}
          <Act label="Keyboard shortcuts" icon="keyboard" on={() => setHelp(!help)} className="hidden! lg:grid!" />
        </>}
        <div className="ml-auto flex items-center text-xs tabular-nums text-slate-500">
          {total > 0 && <span className="px-1.5">{from}-{from + rows.length - 1} of {total.toLocaleString("en-IN")}</span>}
          {newer ? <Link href={newer} aria-label="Newer" title="Newer" className={cx(tool, "size-8!")}><Icon name="chevronLeft" size={16} /></Link> : total > rows.length && <span className={cx(tool, "size-8! opacity-40")}><Icon name="chevronLeft" size={16} /></span>}
          {older ? <Link href={older} aria-label="Older" title="Older" className={cx(tool, "size-8!")}><Icon name="chevronRight" size={16} /></Link> : total > rows.length && <span className={cx(tool, "size-8! opacity-40")}><Icon name="chevronRight" size={16} /></span>}
        </div>
      </div>
      {help && (
        <div className="border-b border-[var(--pgx-line)] bg-slate-50 px-5 py-3 text-sm">
          <div className="mb-2 flex items-center justify-between"><p className="font-semibold text-slate-900">Keyboard shortcuts</p><button type="button" onClick={() => setHelp(false)} aria-label="Close" className={cx(tool, "size-7!")}><Icon name="x" size={14} /></button></div>
          <dl className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3">{SHORTCUTS.map(([k, what]) => <div key={k} className="flex items-center gap-2.5"><dt><kbd className="rounded-md border border-slate-300 bg-surface px-1.5 py-0.5 font-mono text-xs">{k}</kbd></dt><dd className="text-slate-600">{what}</dd></div>)}</dl>
        </div>
      )}
      <ul aria-label="Conversations">
        {shown.map((r, i) => {
          const on = chosen.includes(r.id), st = r.stage ? stageInfo(r.stage) : null, who = r.name || r.email;
          const starred = <button type="button" aria-label={r.starred ? "Remove star" : "Add star"} aria-pressed={r.starred} disabled={!own} onClick={() => act([r.id], r.starred ? "unstar" : "star")} className={cx("relative z-10 grid size-7 place-items-center rounded-full hover:bg-slate-200", r.starred ? "text-amber-500" : "text-slate-400")}><Icon name="star" size={17} className={r.starred ? "fill-current" : ""} /></button>;
          return (
            <li key={r.id} id={`mail-${r.id}`} draggable={own && ready} onDragStart={(e) => { e.dataTransfer.setData(MAIL_DRAG, (on ? chosen : [r.id]).join(",")); e.dataTransfer.effectAllowed = "copy"; }}
              className={cx("group relative flex items-start gap-1 border-b border-[var(--pgx-line)] py-2 pl-2 pr-3 last:border-b-0 hover:z-[1] hover:shadow-[inset_1px_0_0_var(--pgx-card-border),0_1px_5px_rgb(15_23_42/.18)] md:items-center md:py-1", on ? "bg-brand-100/70" : r.unread ? "bg-surface" : "bg-slate-50/80", i === cursor && "shadow-[inset_3px_0_0_var(--color-brand-500)]")}>
              {own && <label className="relative z-10 grid size-8 shrink-0 cursor-pointer place-items-center"><input type="checkbox" aria-label={`Select ${who}`} checked={on} onChange={(e) => pick(r.id, (e.nativeEvent as MouseEvent).shiftKey)} className="size-4 cursor-pointer accent-[var(--color-brand-600)]" /></label>}
              {ready && <span className="flex shrink-0 max-md:flex-col">{starred}
                <button type="button" aria-label={r.important ? "Mark as not important" : "Mark as important"} aria-pressed={r.important} disabled={!own} title={r.important ? "Important" : "Not important"} onClick={() => act([r.id], r.important ? "notimportant" : "important")} className={cx("relative z-10 grid size-7 place-items-center rounded-full hover:bg-slate-200 max-md:hidden", r.important ? "text-amber-500" : "text-slate-400")}><Icon name="important" size={16} className={r.important ? "fill-current" : ""} /></button>
              </span>}
              <div className="flex min-w-0 flex-1 flex-col gap-x-3 pl-1 md:h-8 md:flex-row md:items-center">
                <p className={cx("min-w-0 truncate text-sm max-md:pr-14 md:w-44 md:shrink-0 xl:w-52", r.unread ? "font-bold text-slate-900" : "text-slate-700")} title={r.mailbox ? `${r.email} · in ${r.mailbox}` : r.email}>
                  <Link href={mailHref(r)} className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-brand-500">{(folder === "sent" || !r.got) && <span className="font-normal text-slate-500">To: </span>}{r.box ? who : <PersonCard kind="contact" id={r.id} name={who} within className="relative z-10" />}</Link>
                  {r.n > 1 && <span className="ml-1.5 text-xs font-normal text-slate-500">{r.n}</span>}
                </p>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 md:flex-nowrap">
                  {owners && r.owner_id && <span className="relative z-10 max-w-48 shrink-0 truncate text-xs text-slate-600">Contact of <PersonCard kind="user" id={r.owner_id} name={owners[r.owner_id] ?? "a removed user"} className="font-semibold text-slate-800" /></span>}
                  {r.labels.slice(0, 3).map((l) => <LabelTag key={l.id} label={l} />)}
                  {r.labels.length > 3 && <span className="text-xs text-slate-500">+{r.labels.length - 3}</span>}
                  {r.bounced && <Badge tone="red">Did not arrive</Badge>}
                  {(r.priority === "urgent" || r.priority === "high") && <Badge tone={PRIORITY_TONE[r.priority]}>{PRIORITY_LABEL[r.priority]}</Badge>}
                  <p className="min-w-0 flex-1 truncate text-sm max-md:basis-full"><span className={r.unread ? "font-bold text-slate-900" : "text-slate-800"}>{r.subject || "(no subject)"}</span>{r.snippet && <span className="text-slate-500"> - {r.snippet}</span>}</p>
                  <span className="flex shrink-0 items-center gap-1.5 empty:hidden max-md:order-first md:max-xl:hidden">
                    {r.price && <Badge tone="amber">{r.price}</Badge>}
                    {st && <span className={cx("pgx-label inline-flex items-center rounded-full px-2 py-0.5 text-[0.6875rem] font-medium", st.tone)} title={r.campaign ? `Deal. From the campaign ${r.campaign}` : "Deal"}>{st.label}</span>}
                  </span>
                </div>
              </div>
              <div className={cx("flex shrink-0 items-center gap-1.5 pt-0.5 text-xs tabular-nums max-md:absolute max-md:right-3 max-md:top-2 md:min-w-16 md:justify-end md:pt-0", r.unread ? "font-bold text-slate-900" : "text-slate-500", own && "md:group-focus-within:opacity-0 md:group-hover:opacity-0")}>
                {r.clicks > 0 ? <span title="They clicked a link" className="text-emerald-700"><Icon name="click" size={14} /></span> : r.opens > 0 && <span title="They opened it" className="text-emerald-700"><Icon name="eye" size={14} /></span>}{r.files && <Icon name="clip" size={14} />}{r.answered && <span title="You answered"><Icon name="reply" size={14} /></span>}
                {r.until && folder === "snoozed" ? <span className="text-amber-700">{browser ? whenText(r.until) : ""}</span> : <time dateTime={r.at}>{browser ? mailTime(r.at) : ""}</time>}
              </div>
              {own && (
                <div className={cx("absolute right-2 z-10 hidden items-center rounded-full pl-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 md:flex", on ? "bg-brand-100" : r.unread ? "bg-surface" : "bg-slate-50")}>
                  {back ? <Act label={back[1]} icon={back[2]} on={() => act([r.id], back[0])} className="size-8!" /> : <Act label="Archive" icon="archive" on={() => act([r.id], "archive")} className="size-8!" />}
                  {ready && folder !== "trash" && <Act label="Delete" icon="trash" on={() => act([r.id], "trash")} className="size-8!" />}
                  {r.got && <Act label={r.unread ? "Mark as read" : "Mark as unread"} icon={r.unread ? "mailOpen" : "mailboxes"} on={() => act([r.id], r.unread ? "read" : "unread")} className="size-8!" />}
                  {ready && <Pop label="Snooze" className={cx(tool, "size-8!")} trigger={<Icon name="clock" size={17} />}>{(close) => <WhenMenu kind="snooze" onPick={(d) => { close(); snooze([r.id], d); }} />}</Pop>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
