"use server";
import { z } from "zod";
import { run } from "@/lib/action";
import { audit, requireAdmin, requireUser } from "@/lib/auth";
import { TicketInput } from "@/lib/support/input";
import { createTicket, deleteTicket, setTicketStatus } from "@/lib/support/store";
import { STATUSES } from "@/lib/support/tickets";

const TicketId = z.number().int().positive().max(2_147_483_647);

/** Opens a ticket for the signed-in user. */
export async function createTicketAction(input: unknown): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const user = await requireUser(), read = TicketInput.safeParse(input);
  if (!read.success) return { ok: false, error: read.error.issues[0].message };
  let id = 0;
  const r = await run(async () => { id = await createTicket(user, read.data); });
  return r?.ok ? { ok: true, id } : { ok: false, error: r?.error ?? "The ticket was not saved. Try again." };
}

/** Admins only. */
export async function setStatusAction(id: number, status: string) {
  return run(async () => setTicketStatus(await requireAdmin(), TicketId.parse(id), z.enum(STATUSES).parse(status)));
}

/** Admins only: the ticket and its files are gone for good. */
export async function deleteTicketAction(id: number) {
  return run(async () => {
    const admin = await requireAdmin(), number = TicketId.parse(id);
    const { userName } = await deleteTicket(admin, number);
    await audit(admin.id, "support.delete", { ticket: number, from: userName });
  });
}
