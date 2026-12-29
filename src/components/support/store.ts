"use client";
// What the support panels do with the server: send a new ticket, set a status, delete a ticket, and keep the list on the screen fresh.
import { useEffect, useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createTicketAction, deleteTicketAction, setStatusAction } from "@/app/(app)/support/actions";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { PART_BYTES, type Attachment, type Status, type Ticket } from "@/lib/support/tickets";

const OFFLINE = "We couldn't reach the server. Check your connection and try again.";
const CHANNEL = "pgx-support-tickets";

/** Tells the other open tabs of this browser that a ticket changed. */
function tellTabs() {
  if (typeof BroadcastChannel === "undefined") return;
  const c = new BroadcastChannel(CHANNEL);
  c.postMessage("changed");
  c.close();
}

/** Reads the tickets again when another tab changed one, when the page is looked at again, and every 30 seconds. */
export function useLiveTickets() {
  const router = useRouter();
  useEffect(() => {
    let readAt = Date.now();
    const read = () => { readAt = Date.now(); router.refresh(); };
    const look = () => { if (document.visibilityState === "visible" && Date.now() - readAt > 1_000) read(); };
    const timer = window.setInterval(look, 30_000);
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
    if (channel) channel.onmessage = read;
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      window.clearInterval(timer);
      channel?.close();
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, [router]);
}

async function call(url: string, method: "POST" | "PUT", body: Blob): Promise<{ id: string }> {
  const r = await fetch(url, { method, body }).catch(() => null);
  if (!r) throw new Error(OFFLINE);
  const answer = await r.json().catch(() => null);
  if (!r.ok) throw new Error(answer?.message ?? "The upload did not work. Try again.");
  return answer;
}
async function upload({ name, file }: Attachment): Promise<string> {
  if (!file) throw new Error("Choose the file again.");
  const { id } = await call(`/api/support/files?${new URLSearchParams({ name, size: String(file.size) })}`, "POST", file.slice(0, PART_BYTES));
  for (let at = PART_BYTES; at < file.size; at += PART_BYTES) await call(`/api/support/files/${id}?at=${at}`, "PUT", file.slice(at, at + PART_BYTES));
  return id;
}

export type NewTicket = Pick<Ticket, "subject" | "body" | "priority" | "issue" | "files">;

/** Opens a ticket for the signed-in user: first its files go up, then the ticket is made with all of them. */
export async function sendTicket({ files, ...ticket }: NewTicket): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const ids: string[] = [];
  for (const f of files) {
    try { ids.push(await upload(f)); } catch (e) { return { ok: false, error: `${f.name}: ${(e as Error).message}` }; }
  }
  try {
    const r = await createTicketAction({ ...ticket, files: ids });
    if (r.ok) tellTabs();
    return r;
  } catch { return { ok: false, error: OFFLINE }; }
}

/** The admin's status control: the new status shows at once, and goes back if the server refuses it. */
export function useStatus(t: Ticket): [Status, (s: Status) => void] {
  const [status, show] = useOptimistic(t.status), [, start] = useTransition();
  return [status, (next) => start(async () => {
    show(next);
    const r = await setStatusAction(t.id, next).catch(() => null);
    if (r?.ok) tellTabs(); else toast.error(r?.error ?? OFFLINE);
  })];
}

/** The admin's delete: asks first. The ticket leaves the list, and its open popup closes, when the server has deleted it. */
export function useDelete(t: Ticket): [boolean, () => void] {
  const ask = useConfirm(), router = useRouter(), [busy, start] = useTransition();
  return [busy, async () => {
    const files = t.files.length ? ` and its ${t.files.length === 1 ? "file" : `${t.files.length} files`}` : "";
    const sure = await ask({
      title: `Delete ticket #${t.id}?`,
      message: `"${t.subject}"${files} will be deleted for good${t.customer ? `, also for ${t.customer.name}` : ""}. This cannot be undone.`,
      confirmLabel: "Delete ticket", tone: "danger",
    });
    if (!sure) return;
    start(async () => {
      const r = await deleteTicketAction(t.id).catch(() => null);
      if (r?.ok) { tellTabs(); toast.success(`Ticket #${t.id} was deleted.`, "Ticket deleted"); return; }
      toast.error(r?.error ?? OFFLINE);
      router.refresh(); // another admin may have deleted it already
    });
  }];
}
