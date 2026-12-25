"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm";
import { Icon } from "@/components/icons";
import { Pop } from "@/components/pop";
import { toast } from "@/components/toast";
import { buttonClass } from "@/components/ui";
import type { Label } from "@/lib/webmail/shared";
import type { LabelRow } from "@/lib/webmail/threads";
import { LabelForm, LabelTag } from "../labels";
import { deleteLabelAction } from "../mail-actions";

export function NewLabel({ labels, open: first }: { labels: Label[]; open: boolean }) {
  const router = useRouter(), [open, setOpen] = useState(first);
  const close = () => { setOpen(false); if (first) router.replace("/inbox/manage-labels", { scroll: false }); };
  return open ? <div className="w-full pb-1"><LabelForm wide labels={labels} close={close} /></div>
    : <button type="button" onClick={() => setOpen(true)} className={buttonClass("primary", "sm")}><Icon name="plus" size={15} />Create new label</button>;
}

const act = "grid size-9 place-items-center rounded-lg text-slate-600 outline-none hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-brand-500";

export function LabelTable({ labels, rows }: { labels: Label[]; rows: LabelRow[] }) {
  const router = useRouter(), ask = useConfirm(), [busy, start] = useTransition();
  async function remove(l: LabelRow) {
    const inside = labels.filter((x) => x.name.toLowerCase().startsWith(`${l.name.toLowerCase()}/`)).length;
    if (!(await ask({ title: `Delete the label "${l.name}"?`, message: `${inside ? `The ${inside} label${inside > 1 ? "s" : ""} inside it go too. ` : ""}${l.gmail ? "It is deleted in Gmail too. " : l.where.length ? "The folder or category stays in the mailbox itself. " : ""}The conversations stay.`, confirmLabel: "Delete label", tone: "danger" }))) return;
    start(async () => {
      const r = await deleteLabelAction(l.id).catch(() => null);
      if (r?.ok) { toast.success("Label deleted."); router.refresh(); } else toast.error(r?.error || "PitchGix could not be reached. Try again.");
    });
  }
  return (
    <ul className="divide-y divide-[var(--pgx-line)]">
      {rows.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2 text-sm hover:bg-slate-50 md:flex-nowrap">
          <Link href={`/inbox?label=${l.id}`} className="min-w-0 rounded outline-none focus-visible:ring-2 focus-visible:ring-brand-500 max-md:flex-[1_0_calc(100%-6rem)] md:w-56 md:shrink-0"><LabelTag label={l} /></Link>
          <span className="min-w-0 truncate text-slate-600 flex-1 max-md:order-3">{l.where.length ? `Also in ${l.where.join(", ")}` : "Only in PitchGix"}</span>
          <span className="shrink-0 tabular-nums text-slate-600 max-md:order-4">{l.n.toLocaleString("en-IN")} conversation{l.n === 1 ? "" : "s"}</span>
          <span className="flex shrink-0 items-center">
            <Pop label={`Name and colour of ${l.name}`} menu={false} panel="w-auto" className={act} trigger={<Icon name="palette" size={17} />}>{(close) => <LabelForm label={l} labels={labels} close={close} />}</Pop>
            <button type="button" disabled={busy} aria-label={`Delete ${l.name}`} title="Delete label" onClick={() => void remove(l)} className={act}><Icon name="trash" size={17} /></button>
          </span>
        </li>
      ))}
    </ul>
  );
}
