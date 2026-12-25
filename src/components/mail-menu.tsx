"use client";
// The inbox part of the side menu: folders and the user's own labels. A conversation dragged onto a row goes there.
import { useState, useTransition, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { LabelForm } from "@/app/(app)/inbox/labels";
import { deleteLabelAction, labelAction, threadAction } from "@/app/(app)/inbox/mail-actions";
import type { MailCounts } from "@/lib/webmail/list";
import { BASIC_FOLDERS, FOLDERS, MAIL_DRAG, lookOf, type Folder, type Label, type ThreadAct } from "@/lib/webmail/shared";
import { useConfirm } from "./confirm";
import type { ActionResult } from "./forms";
import { Icon, SIDE_ICON, type IconName } from "./icons";
import { MenuItem, MenuLine, Pop } from "./pop";
import type { BranchedMenuChild } from "./reactbits/BranchedMenu";
import { toast } from "./toast";
import { cx } from "./ui";

export type MailMenu = { counts: MailCounts; labels: Label[]; /** the tables for folders and labels are there */ ready: boolean };

export const FOLDER_ICON: Record<Folder, IconName> = { inbox: "inbox", starred: "star", snoozed: "clock", important: "important", sent: "send", scheduled: "scheduled", drafts: "templates", all: "allMail", archived: "archive", spam: "spam", trash: "trash" };
const FIRST: Folder[] = ["inbox", "starred", "snoozed", "sent", "drafts"], MORE: Folder[] = ["important", "scheduled", "all", "archived", "spam", "trash"];
const DROP: Partial<Record<Folder, [ThreadAct, string]>> = { inbox: ["inbox", "Moved to Inbox."], starred: ["star", "Starred."], important: ["important", "Marked as important."], archived: ["archive", "Archived."], spam: ["spam", "Marked as spam."], trash: ["trash", "Moved to Trash."] };
const small = "grid size-7 place-items-center rounded-md text-[var(--pgx-side-muted)] outline-none hover:bg-[var(--pgx-side-hover)] hover:text-[var(--pgx-side-fg)] focus-visible:ring-1 focus-visible:ring-current";

const Pill = ({ children }: { children: ReactNode }) => <span className="rounded-full bg-[var(--pgx-side-badge)] px-1.5 text-[0.6875rem] font-semibold leading-[18px] text-[var(--pgx-side-badge-fg)] tabular-nums">{children}</span>;
const Number = ({ n, hide }: { n: number; hide?: boolean }) => <span className={cx("text-xs font-semibold tabular-nums", hide && "group-focus-within/row:opacity-0 group-hover/row:opacity-0")}>{n > 9999 ? "9999+" : n}</span>;

/** The rows for the side menu. `inbox` is the name an admin gave the inbox. */
export function useMailRows(mail: MailMenu | null, inbox: string): BranchedMenuChild[] {
  const path = usePathname(), params = useSearchParams(), ask = useConfirm();
  const here = path === "/inbox", labelId = here ? params.get("label") ?? "" : "", notices = here && params.get("tab") === "notices";
  const folder = path.startsWith("/inbox/") ? "inbox" : !here || labelId || notices ? "" : params.get("in") || (params.get("q") ? "" : "inbox");
  const [more, setMore] = useState(false), [shut, setShut] = useState(false), [closed, setClosed] = useState<string[]>([]);
  const [, start] = useTransition();
  if (!mail) return [];
  const { counts, labels, ready } = mail;
  const all = more || notices || MORE.includes(folder as Folder);
  const go = (call: () => Promise<ActionResult>, done: string) => start(async () => {
    const r = await call().catch(() => null);
    if (r?.ok) toast.success(done); else toast.error(r?.error || "PitchGix could not be reached. Try again.");
  });
  async function remove(l: Label) {
    const inside = labels.filter((x) => x.name.toLowerCase().startsWith(`${l.name.toLowerCase()}/`)).length;
    if (await ask({ title: `Delete the label "${l.name}"?`, message: `${inside ? `The ${inside} label${inside > 1 ? "s" : ""} inside it go too. ` : ""}The conversations stay in your inbox.`, confirmLabel: "Delete label", tone: "danger" })) go(() => deleteLabelAction(l.id), "Label deleted.");
  }
  const n: Partial<Record<Folder, number>> = { drafts: counts.drafts, scheduled: counts.scheduled, snoozed: counts.snoozed, spam: counts.spam };
  const row = (f: Folder): BranchedMenuChild => {
    const on = f === folder, drop = DROP[f], name = f === "inbox" ? inbox : FOLDERS[f], count = f === "inbox" ? counts.unread : n[f] ?? 0;
    return {
      key: f, href: f === "inbox" ? "/inbox" : `/inbox?in=${f}`, label: name, active: on, icon: <Icon name={FOLDER_ICON[f]} size={SIDE_ICON} className={on ? "text-[var(--pgx-side-on-icon)]" : undefined} />,
      ariaLabel: count ? `${name}, ${count}${f === "inbox" ? " unread" : ""}` : undefined,
      badge: f === "drafts" && counts.failed ? <span title={`${counts.failed} did not go out`}><Pill>{counts.failed}</Pill></span> : count ? (f === "inbox" ? <Pill>{count > 999 ? "999+" : count}</Pill> : <Number n={count} />) : undefined,
      drop: ready && drop ? { type: MAIL_DRAG, on: (ids) => go(() => threadAction(ids.split(","), drop[0]), drop[1]) } : undefined,
    };
  };
  const can = (f: Folder) => ready || BASIC_FOLDERS.includes(f), under = (l: Label, of: Label) => l.name.toLowerCase().startsWith(`${of.name.toLowerCase()}/`);
  return [
    ...FIRST.filter(can).map(row),
    { key: "more", label: all ? "Less" : "More", expanded: all, onClick: () => setMore(!all), icon: <Icon name="chevronDown" size={SIDE_ICON} className={all ? "rotate-180" : undefined} /> },
    ...(all ? [...MORE.filter(can).map(row), { key: "notices", href: "/inbox?tab=notices", label: "Bounces", active: notices, icon: <Icon name="bell" size={SIDE_ICON} />, badge: counts.notices ? <Number n={counts.notices} /> : undefined }] : []),
    ...(ready ? [{
      key: "labels", label: "Labels", expanded: !shut, onClick: () => setShut(!shut), icon: <Icon name="tag" size={SIDE_ICON} />,
      tool: <Pop label="Create new label" menu={false} panel="w-auto" className={small} trigger={<Icon name="plus" size={15} />}>{(close) => <LabelForm labels={labels} close={close} />}</Pop>,
    }, ...(shut ? [] : labels.filter((l) => !labels.some((x) => closed.includes(x.id) && under(l, x))).map((l): BranchedMenuChild => {
      const above = labels.filter((x) => under(l, x)).sort((a, b) => b.name.length - a.name.length), kids = labels.some((x) => under(x, l)), folded = closed.includes(l.id);
      return {
        key: l.id, href: `/inbox?label=${l.id}`, label: above[0] ? l.name.slice(above[0].name.length + 1) : l.name, depth: above.length + 1, active: l.id === labelId,
        icon: <span className="size-3 rounded-[4px] border border-white/50" style={{ background: lookOf(l.color).bg }} />, badge: counts.labels[l.id] ? <Number n={counts.labels[l.id]} hide /> : undefined,
        drop: { type: MAIL_DRAG, on: (ids) => go(() => labelAction(ids.split(","), l.id, true), `Added to "${l.name}".`) },
        tool: <LabelTools label={l} labels={labels} folded={kids ? folded : null} onFold={() => setClosed(folded ? closed.filter((x) => x !== l.id) : [...closed, l.id])} onDelete={() => void remove(l)} />,
      };
    }))] : []),
  ];
}

function LabelTools({ label, labels, folded, onFold, onDelete }: { label: Label; labels: Label[]; /** null: nothing inside */ folded: boolean | null; onFold: () => void; onDelete: () => void }) {
  const [form, setForm] = useState<"" | "edit" | "inside">("");
  return (
    <Pop label={`Options for ${label.name}`} menu={!form} className={cx(small, "md:opacity-0 md:focus-visible:opacity-100 md:aria-expanded:opacity-100 md:group-hover/row:opacity-100")} panel="w-auto" onOpen={() => setForm("")} trigger={<Icon name="more" size={15} strokeWidth={3} />}>
      {(close) => form ? <LabelForm label={form === "edit" ? label : undefined} inside={form === "inside" ? label.name : undefined} labels={labels} close={close} /> : (
        <div className="w-52">
          {folded !== null && <MenuItem icon="chevronDown" onClick={() => { close(); onFold(); }}>{folded ? "Show labels inside" : "Hide labels inside"}</MenuItem>}
          <MenuItem icon="palette" onClick={() => setForm("edit")}>Name and colour</MenuItem>
          <MenuItem icon="plus" onClick={() => setForm("inside")}>Add a label inside</MenuItem>
          <MenuLine />
          <MenuItem icon="trash" danger onClick={() => { close(); onDelete(); }}>Delete label</MenuItem>
        </div>
      )}
    </Pop>
  );
}
