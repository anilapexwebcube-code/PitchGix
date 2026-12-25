"use client";
// The left side of the inbox: Compose, the folders and the user's labels. On a phone it is one button that opens the same list.
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { ComposeButton } from "@/components/compose";
import { useConfirm } from "@/components/confirm";
import { Icon, type IconName } from "@/components/icons";
import { MenuItem, MenuLine, Pop } from "@/components/pop";
import { toast } from "@/components/toast";
import { cx } from "@/components/ui";
import { BASIC_FOLDERS, FOLDERS, lookOf, type Folder, type Label } from "@/lib/webmail/shared";
import type { MailCounts } from "@/lib/webmail/list";
import { deleteLabelAction, labelAction } from "./mail-actions";
import { LabelForm } from "./labels";

export const MAIL_DRAG = "application/x-pgx-mail";
const ICON: Record<Folder, IconName> = { inbox: "inbox", starred: "star", snoozed: "clock", important: "important", sent: "send", scheduled: "scheduled", drafts: "templates", all: "allMail", archived: "archive", spam: "spam", trash: "trash" };
const FIRST: Folder[] = ["inbox", "starred", "snoozed", "sent", "drafts"], MORE: Folder[] = ["important", "scheduled", "all", "archived", "spam", "trash"];

const row = (on: boolean) => cx("group/row flex h-9 w-full items-center gap-3 rounded-full px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-500", on ? "bg-brand-100 font-semibold text-brand-800" : "text-slate-700 hover:bg-slate-200/70");

export function MailFolders({ folder, labelId, labels, counts, ready, by, own }: {
  folder: Folder | "" ; labelId: string; labels: Label[]; counts: MailCounts; ready: boolean; by: string;
  /** false: an admin looks at someone else's inbox, so drafts and labels are not theirs to use */
  own: boolean;
}) {
  const [all, setAll] = useState(MORE.includes(folder as Folder)), [open, setOpen] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  const [over, setOver] = useState("");
  const [, start] = useTransition();
  const ask = useConfirm();
  const n: Partial<Record<Folder, number>> = { inbox: counts.unread, drafts: counts.drafts, scheduled: counts.scheduled, snoozed: counts.snoozed, spam: counts.spam };
  const can = (f: Folder) => (ready || BASIC_FOLDERS.includes(f)) && (own || (f !== "drafts" && f !== "scheduled"));
  const link = (f: Folder) => can(f) && (
    <Link key={f} href={`/inbox?in=${f}${by}`} onClick={() => setOpen(false)} aria-current={f === folder ? "page" : undefined} className={row(f === folder)}>
      <Icon name={ICON[f]} size={17} /><span className={cx("flex-1 truncate", !!n[f] && f === "inbox" && "font-semibold")}>{FOLDERS[f]}</span>
      {f === "drafts" && counts.failed > 0 && <span className="pgx-label rounded-full bg-red-50 px-1.5 text-xs font-semibold text-red-700" title="Did not go out">{counts.failed}</span>}
      {!!n[f] && <span className="text-xs font-semibold tabular-nums">{n[f]}</span>}
    </Link>
  );
  async function remove(l: Label) {
    const inside = labels.filter((x) => x.name.toLowerCase().startsWith(`${l.name.toLowerCase()}/`)).length;
    if (!(await ask({ title: `Delete the label "${l.name}"?`, message: `${inside ? `The ${inside} label${inside > 1 ? "s" : ""} inside it go too. ` : ""}The conversations stay in your inbox.`, confirmLabel: "Delete label", tone: "danger" }))) return;
    start(async () => { const r = await deleteLabelAction(l.id).catch(() => null); if (r?.ok) toast.success("Label deleted."); else toast.error(r?.error || "PitchGix could not be reached. Try again."); });
  }
  function drop(l: Label, ids: string[]) {
    start(async () => { const r = await labelAction(ids, l.id, true).catch(() => null); if (r?.ok) toast.success(`Added to "${l.name}".`); else toast.error(r?.error || "PitchGix could not be reached. Try again."); });
  }
  const isHidden = (name: string) => closed.some((c) => name.toLowerCase().startsWith(`${c.toLowerCase()}/`));
  const small = "grid size-7 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-300/70 focus-visible:outline-2 focus-visible:outline-brand-500";

  const list: ReactNode = (
    <nav aria-label="Mail folders" className="space-y-0.5">
      {FIRST.map(link)}
      <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className={row(false)}><Icon name={all ? "sortUp" : "chevronDown"} size={17} className={all ? "hidden" : ""} />{all && <Icon name="chevronDown" size={17} className="rotate-180" />}<span className="flex-1 text-left">{all ? "Less" : "More"}</span></button>
      {all && <>
        {MORE.map(link)}
        <Link href="/suppression" className={row(false)}><Icon name="block" size={17} /><span className="flex-1 truncate">Do not contact</span></Link>
      </>}
      {ready && own && (
        <div className="pt-4">
          <div className="flex items-center justify-between pb-1 pl-3.5 pr-1">
            <h2 className="text-sm font-semibold text-slate-900">Labels</h2>
            <Pop label="Create new label" menu={false} panel="w-auto" className={small} trigger={<Icon name="plus" size={16} />}>{(close) => <LabelForm labels={labels} close={close} />}</Pop>
          </div>
          {!labels.length && <p className="px-3.5 text-xs text-slate-500">Group conversations with your own labels.</p>}
          {labels.filter((l) => !isHidden(l.name)).map((l) => {
            const parent = labels.filter((x) => l.name.toLowerCase().startsWith(`${x.name.toLowerCase()}/`)).sort((a, b) => b.name.length - a.name.length)[0];
            const depth = labels.filter((x) => l.name.toLowerCase().startsWith(`${x.name.toLowerCase()}/`)).length;
            const kids = labels.some((x) => x.name.toLowerCase().startsWith(`${l.name.toLowerCase()}/`)), shut = closed.includes(l.name);
            return (
              <div key={l.id} onDragOver={(e) => { if (e.dataTransfer.types.includes(MAIL_DRAG)) { e.preventDefault(); setOver(l.id); } }} onDragLeave={() => setOver("")}
                onDrop={(e) => { setOver(""); const ids = e.dataTransfer.getData(MAIL_DRAG); if (ids) { e.preventDefault(); drop(l, ids.split(",")); } }}
                className={cx("group/label relative flex items-center rounded-full pr-1", l.id === labelId ? "bg-brand-100" : "hover:bg-slate-200/70", over === l.id && "ring-2 ring-brand-500")} style={{ paddingLeft: Math.min(depth, 4) * 14 }}>
                {kids ? <button type="button" onClick={() => setClosed(shut ? closed.filter((c) => c !== l.name) : [...closed, l.name])} aria-expanded={!shut} aria-label={`${shut ? "Show" : "Hide"} the labels inside ${l.name}`} className="grid h-8 w-4 shrink-0 place-items-center text-slate-600"><Icon name={shut ? "chevronRight" : "chevronDown"} size={12} /></button> : <span className="w-4 shrink-0" />}
                <Link href={`/inbox?label=${l.id}`} onClick={() => setOpen(false)} aria-current={l.id === labelId ? "page" : undefined} className={cx("flex h-8 min-w-0 flex-1 items-center gap-2.5 text-sm outline-none focus-visible:underline", l.id === labelId ? "font-semibold text-brand-800" : "text-slate-700")}>
                  <span className="size-3.5 shrink-0 rounded-[4px] border border-black/25 dark:border-white/40" style={{ background: lookOf(l.color).bg }} />
                  <span className="min-w-0 flex-1 truncate" title={l.name}>{parent ? l.name.slice(parent.name.length + 1) : l.name}</span>
                  {!!counts.labels[l.id] && <span className="text-xs font-semibold tabular-nums">{counts.labels[l.id]}</span>}
                </Link>
                <LabelTools label={l} labels={labels} className={cx(small, "lg:opacity-0 lg:group-focus-within/label:opacity-100 lg:group-hover/label:opacity-100")} onDelete={() => void remove(l)} />
              </div>
            );
          })}
        </div>
      )}
    </nav>
  );
  const name = labels.find((l) => l.id === labelId)?.name ?? (folder ? FOLDERS[folder] : "Search results");
  return (
    <>
      <div className="lg:hidden">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-10 w-full items-center gap-2.5 rounded-xl border border-[var(--pgx-card-border)] bg-surface px-3.5 text-sm font-semibold text-slate-800">
          <Icon name={folder ? ICON[folder] : labelId ? "tag" : "search"} size={17} /><span className="flex-1 truncate text-left">{name}</span><Icon name="chevronDown" size={15} className={open ? "rotate-180" : ""} />
        </button>
        {open && <div className="mt-2 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-2">{list}</div>}
      </div>
      <div className="sticky top-24 hidden max-h-[calc(100dvh-7rem)] overflow-y-auto pb-4 lg:block">
        <div className="mb-4 px-0.5 pt-0.5"><ComposeButton big /></div>
        {list}
      </div>
    </>
  );
}

function LabelTools({ label, labels, className, onDelete }: { label: Label; labels: Label[]; className: string; onDelete: () => void }) {
  const [form, setForm] = useState<"" | "edit" | "inside">("");
  return (
    <Pop label={`Options for ${label.name}`} menu={!form} className={className} panel="w-auto" onOpen={() => setForm("")} trigger={<Icon name="more" size={15} strokeWidth={3} />}>
      {(close) => form ? <LabelForm label={form === "edit" ? label : undefined} inside={form === "inside" ? label.name : undefined} labels={labels} close={close} /> : (
        <div className="w-52">
          <MenuItem icon="palette" onClick={() => setForm("edit")}>Name and colour</MenuItem>
          <MenuItem icon="plus" onClick={() => setForm("inside")}>Add a label inside</MenuItem>
          <MenuLine />
          <MenuItem icon="trash" danger onClick={() => { close(); onDelete(); }}>Delete label</MenuItem>
        </div>
      )}
    </Pop>
  );
}
