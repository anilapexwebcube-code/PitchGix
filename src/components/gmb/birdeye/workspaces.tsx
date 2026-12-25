"use client";
// Workspaces: the row of chips above a list of businesses, the window to manage them, and the picker on a card.
import { useState, useTransition } from "react";
import Link from "next/link";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Input, buttonClass, cx } from "@/components/ui";
import { Dialog } from "@/components/gmb/reviews/shared";
import { changeWorkspace, createWorkspace, putInWorkspace, removeWorkspace } from "@/app/(app)/gmb/birdeye/actions";
import type { Workspace } from "@/lib/gmb/birdeye/types";

/** `count`: how many of the businesses on this page are in it. */
type Chip = Workspace & { shown: number };

export function WorkspaceBar({ list, picked, all, none, path, params = {}, me }: {
  list: Chip[]; picked: string; all: string; none: string; path: string; me: string;
  /** the page's other settings, kept when the workspace changes */
  params?: Record<string, string | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const href = (ws: string) => {
    const q = new URLSearchParams(Object.entries({ ...params, ws: ws || undefined }).filter((e): e is [string, string] => !!e[1]));
    return q.size ? `${path}?${q}` : path;
  };
  const chips = [{ id: "", name: "All", n: all }, ...list.map((w) => ({ id: w.id, name: w.ownerId === me ? w.name : `${w.name} (${w.ownerName ?? "another user"})`, n: w.shown.toLocaleString("en-US") })), { id: "none", name: "Not in a workspace", n: none }];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {list.length > 0 && (
        <nav aria-label="Workspace" className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium uppercase tracking-wide text-slate-500">Workspace</span>
          <span className="pgx-seg">{chips.map((c) => <Link key={c.id || "all"} href={href(c.id)} scroll={false} aria-current={picked === c.id ? "true" : undefined}><span className="max-w-48 truncate">{c.name}</span> <span className="pgx-seg-n">{c.n}</span></Link>)}</span>
        </nav>
      )}
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}><Icon name={list.length ? "settings" : "folder"} size={14} /> {list.length ? "Manage" : "Group into workspaces"}</button>
      {open && <Manage list={list} me={me} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Manage({ list, me, onClose }: { list: Chip[]; me: string; onClose: () => void }) {
  return (
    <Dialog title="Workspaces" description="Group your businesses, for example by country or by client. A business is in one workspace at most: pick it on its card in All businesses." onClose={onClose}>
      <ActionForm action={createWorkspace} resetOnSuccess>
        <div className="flex flex-wrap gap-2">
          <Input name="name" required minLength={2} maxLength={60} placeholder="Name, for example Dentists" aria-label="Name of the new workspace" className="min-w-0 flex-1 basis-52" />
          <SubmitButton pendingText="Adding…"><Icon name="plus" size={16} /> Add</SubmitButton>
        </div>
      </ActionForm>
      {list.length ? (
        <ul className="mt-5 divide-y divide-line border-t border-line">
          {list.map((w) => (
            <li key={w.id} className="flex flex-wrap items-start gap-2 py-3">
              <ActionForm action={changeWorkspace} className="min-w-0 flex-1 basis-64">
                <input type="hidden" name="id" value={w.id} />
                <div className="flex gap-2">
                  <Input name="name" key={w.name} defaultValue={w.name} required minLength={2} maxLength={60} aria-label={`Name of ${w.name}`} className="h-8 min-w-0 flex-1" />
                  <SubmitButton variant="secondary" size="sm" pendingText="…">Rename</SubmitButton>
                </div>
              </ActionForm>
              <InlineAction action={removeWorkspace} fields={{ id: w.id }} label="Delete" confirm={{ title: `Delete “${w.name}”?`, message: "Its businesses stay in your list. They are then in no workspace.", confirmLabel: "Delete workspace", tone: "danger" }} />
              <p className="w-full text-xs text-slate-500">{w.count} {w.count === 1 ? "business" : "businesses"}{w.ownerId !== me && ` · Belongs to ${w.ownerName ?? "another user"}`}</p>
            </li>
          ))}
        </ul>
      ) : <p className="mt-5 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-slate-600">No workspaces yet. Add the first one above.</p>}
    </Dialog>
  );
}

/** Which workspace a business is in, on its card. */
export function WorkspacePicker({ business, name, value, options, className }: { business: string; name: string; value: string; options: { id: string; name: string }[]; className?: string }) {
  const [busy, start] = useTransition();
  const [picked, setPicked] = useState({ from: value, now: value });
  const shown = picked.from === value ? picked.now : value; // the server's answer wins over the click
  const move = (to: string) => {
    setPicked({ from: value, now: to });
    start(async () => {
      const r = await putInWorkspace(business, to).catch(() => ({ ok: false, error: "We couldn't reach the server. Try again." }));
      if (r?.ok) toast.success(to ? `${name} is now in ${options.find((o) => o.id === to)?.name}.` : `${name} is in no workspace now.`);
      else { setPicked({ from: value, now: value }); toast.error(r?.error ?? "That did not work. Try again."); }
    });
  };
  return (
    <label className={cx("relative inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--pgx-card-border)] bg-surface pl-2 text-xs text-slate-600 focus-within:outline-2 focus-within:outline-brand-500", className)}>
      <Icon name="folder" size={13} className="shrink-0" /><span className="sr-only">Workspace of {name}</span>
      <select value={shown} disabled={busy} onChange={(e) => move(e.target.value)} className="h-7 min-w-0 max-w-52 cursor-pointer truncate rounded-lg bg-transparent pr-8 font-medium text-slate-800 outline-none disabled:opacity-60">
        <option value="">No workspace</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
}
