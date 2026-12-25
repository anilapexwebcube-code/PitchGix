"use client";
// Drafts and Scheduled: a click opens the email in Compose.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { openCompose } from "@/components/compose";
import { useConfirm } from "@/components/confirm";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { cx } from "@/components/ui";
import { whenText } from "@/components/when-menu";
import type { DraftRow } from "@/lib/webmail/drafts";
import { deleteDraftsAction } from "./mail-actions";
import { Act, mailTime, useBrowser } from "./mail-list";

type Row = Omit<DraftRow, "at" | "sendAt"> & { at: string; sendAt: string | null };

export function DraftsList({ rows, scheduled }: { rows: Row[]; scheduled: boolean }) {
  const router = useRouter(), browser = useBrowser(), ask = useConfirm();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, start] = useTransition();
  const chosen = picked.filter((id) => rows.some((r) => r.id === id)), all = rows.length > 0 && chosen.length === rows.length;
  async function remove(ids: string[]) {
    if (!(await ask({ title: ids.length > 1 ? `Discard ${ids.length} emails?` : "Discard this email?", message: `${scheduled ? "It will not be sent. " : ""}${ids.some((id) => rows.find((r) => r.id === id)?.mailbox) ? "A draft from your mailbox goes to its trash. " : ""}What was written in PitchGix is deleted and cannot be brought back.`, confirmLabel: "Discard", tone: "danger" }))) return;
    start(async () => { const r = await deleteDraftsAction(ids).catch(() => null); if (r?.ok) { setPicked([]); toast.success("Discarded."); } else toast.error(r?.error || "PitchGix could not be reached. Try again."); });
  }
  const sendNow = (id: string) => start(async () => {
    try {
      const r = await fetch("/api/mail/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }), j = await r.json();
      if (r.ok && j.ok) toast.success(j.message || "This email had already gone out."); else toast.error(j.error || "The email did not go out.");
    } catch { toast.error("PitchGix could not be reached. Try again."); }
    router.refresh();
  });
  return (
    <>
      <div className="flex min-h-12 items-center gap-1 border-b border-[var(--pgx-line)] px-2">
        <input type="checkbox" aria-label={all ? "Select none" : "Select all"} checked={all} disabled={!rows.length} onChange={() => setPicked(all ? [] : rows.map((r) => r.id))} className="ml-2.5 mr-1.5 size-4 cursor-pointer accent-[var(--color-brand-600)]" />
        {chosen.length ? <><Act label="Discard" icon="trash" disabled={busy} on={() => void remove(chosen)} /><span className="text-xs font-medium text-slate-600">{chosen.length} selected</span></>
          : <Act label="Refresh" icon="refresh" on={() => start(() => router.refresh())} className={busy ? "[&>svg]:animate-spin" : ""} />}
      </div>
      <ul aria-label={scheduled ? "Scheduled emails" : "Drafts"}>
        {rows.map((r) => (
          <li key={r.id} className="group relative flex items-start gap-1 border-b border-[var(--pgx-line)] py-2 pl-2 pr-3 last:border-b-0 hover:bg-slate-50 md:items-center md:py-1">
            <label className="relative z-10 grid size-8 shrink-0 cursor-pointer place-items-center"><input type="checkbox" aria-label={`Select the email to ${r.to || "nobody yet"}`} checked={chosen.includes(r.id)} onChange={() => setPicked(chosen.includes(r.id) ? chosen.filter((x) => x !== r.id) : [...chosen, r.id])} className="size-4 cursor-pointer accent-[var(--color-brand-600)]" /></label>
            <div className="flex min-w-0 flex-1 flex-col gap-x-3 pl-1 md:min-h-8 md:flex-row md:items-center">
              <button type="button" onClick={(e) => openCompose({ draftId: r.id, from: e.currentTarget })} className="min-w-0 truncate text-left text-sm outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-brand-500 max-md:pr-20 md:w-52 md:shrink-0">
                {!scheduled && <span className="font-medium text-red-700">Draft </span>}<span className="text-slate-800">{r.to.replace(/\s*<[^>]*>/g, "").replace(/[,\s]+$/, "") || "(no address yet)"}</span>
              </button>
              <p className="min-w-0 flex-1 truncate text-sm"><span className="font-medium text-slate-800">{r.subject || "(no subject)"}</span>{r.snippet && <span className="text-slate-500"> - {r.snippet}</span>}</p>
              {r.mailbox && <span className="pgx-label w-fit max-w-56 shrink-0 truncate rounded px-1.5 py-px text-xs" title="This draft was begun in the mailbox itself">{r.mailbox}</span>}
              {r.error && <p className="min-w-0 truncate text-xs text-red-700 md:max-w-72" title={r.error}>{r.error}</p>}
            </div>
            <span className={cx("flex shrink-0 items-center gap-1.5 text-xs tabular-nums text-slate-500 max-md:absolute max-md:right-3 max-md:top-2.5", scheduled && "font-medium text-amber-700", "md:group-focus-within:opacity-0 md:group-hover:opacity-0")}>
              {r.files > 0 && <Icon name="clip" size={14} />}{browser ? (r.sendAt ? whenText(r.sendAt) : mailTime(r.at)) : ""}
            </span>
            <div className="absolute right-2 z-10 hidden items-center rounded-full bg-slate-50 pl-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 md:flex">
              {scheduled && <Act label="Send now" icon="send" disabled={busy} on={() => sendNow(r.id)} className="size-8!" />}
              <Act label="Discard" icon="trash" disabled={busy} on={() => void remove([r.id])} className="size-8!" />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
