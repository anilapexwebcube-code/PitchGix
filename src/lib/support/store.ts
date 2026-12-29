// Support tickets in the database. A user reads and opens only their own tickets, an admin works with everyone's.
// Every function takes the signed-in user and checks this itself: a ticket number or file id from a request proves nothing.
import "server-only";
import { and, asc, desc, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { adminIds, notify } from "@/lib/notify";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isAdmin, isUuid, owned, type Viewer } from "@/lib/scope";
import type { TicketInput } from "./input";
import { FILE_MAX, ISSUE_LABEL, MAX_MB, PART_BYTES, PRIORITY_LABEL, STATUS_LABEL, fileType, type Status, type Ticket } from "./tickets";

/** A message for the person, with the status of an API route's answer. */
export class SupportError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

const k = t.supportTickets, f = t.supportFiles;
const BROKEN = "The upload was not complete. Try again.";
/** All parts of the file arrived. */
const whole = eq(f.received, f.size);

/** The newest first. "mine": the viewer's own, also for an admin. "all": everyone's, which only an admin gets. */
export async function listTickets(viewer: Viewer, scope: "mine" | "all"): Promise<Ticket[]> {
  const seen = scope === "all" ? owned(viewer, k.userId) : eq(k.userId, viewer.id);
  const [rows, files] = await Promise.all([
    db.select({ ticket: k, name: t.users.name, email: t.users.email }).from(k).innerJoin(t.users, eq(t.users.id, k.userId)).where(seen).orderBy(desc(k.createdAt), desc(k.id)),
    db.select({ id: f.id, ticketId: k.id, name: f.name, size: f.size, type: f.mime }).from(f).innerJoin(k, eq(k.id, f.ticketId)).where(seen).orderBy(asc(f.createdAt), asc(f.id)),
  ]);
  const of = Map.groupBy(files, (x) => x.ticketId);
  return rows.map(({ ticket: x, name, email }) => ({
    id: x.id, subject: x.subject, body: x.body, status: x.status, priority: x.priority, issue: x.issue,
    files: (of.get(x.id) ?? []).map(({ id, name, size, type }) => ({ id, name, size, type, url: `/api/support/files/${id}` })),
    customer: x.userId === viewer.id ? null : { name, email },
    openedAt: x.createdAt.toISOString(), updatedAt: x.updatedAt.toISOString(),
  }));
}

/** Opens a ticket for the signed-in user, with their name and email and the files they uploaded for it, and returns its number. The other admins are told. */
export async function createTicket(user: Viewer & { name: string; email: string }, { files, ...ticket }: TicketInput): Promise<number> {
  const number = await db.transaction(async (tx) => {
    const [{ id }] = await tx.insert(k).values({ ...ticket, userId: user.id, userName: user.name, userEmail: user.email }).returning({ id: k.id });
    if (files.length) {
      const joined = await tx.update(f).set({ ticketId: id }).where(and(inArray(f.id, files), eq(f.userId, user.id), isNull(f.ticketId), whole)).returning({ id: f.id });
      if (joined.length !== files.length) throw new SupportError("A file did not arrive. Remove your files, choose them again and send the ticket once more.", 409);
    }
    return id;
  });
  await notify((await adminIds()).filter((x) => x !== user.id), {
    kind: "support", title: `New support ticket #${number} from ${user.name}`, body: `${ticket.subject}\n${ISSUE_LABEL[ticket.issue]}, ${PRIORITY_LABEL[ticket.priority].toLowerCase()} priority`, href: "/support/all",
  });
  return number;
}

/** Admins only. The ticket's user is told, unless it is the admin's own ticket or nothing changed. */
export async function setTicketStatus(user: Viewer, id: number, status: Status): Promise<void> {
  if (!isAdmin(user)) throw new SupportError("Only an admin can do this.", 403);
  const [done] = await db.update(k).set({ status, updatedAt: new Date() }).where(and(eq(k.id, id), ne(k.status, status))).returning({ userId: k.userId, subject: k.subject });
  if (!done) {
    if (!(await db.$count(k, eq(k.id, id)))) throw new SupportError("This ticket no longer exists.", 404);
    return; // it has this status already
  }
  if (done.userId !== user.id) await notify([done.userId], { kind: "support", title: `Your support ticket #${id} is now ${STATUS_LABEL[status].toLowerCase()}`, body: done.subject, href: "/support" });
}

/** Admins only, for anyone's ticket. Its files go with it (the foreign key), and nothing can bring it back. Returns who had opened it. */
export async function deleteTicket(user: Viewer, id: number): Promise<{ userName: string }> {
  if (!isAdmin(user)) throw new SupportError("Only an admin can do this.", 403);
  const [gone] = await db.delete(k).where(eq(k.id, id)).returning({ userName: k.userName });
  if (!gone) throw new SupportError("This ticket no longer exists.", 404);
  return gone;
}

/** Starts the upload of a file for a new ticket with its first part. Larger files go on with addPart(). */
export async function addFile(user: Viewer, o: { name: string; size: number }, first: Buffer): Promise<{ id: string }> {
  const name = o.name.replace(/[\u0000-\u001f\u007f/\\]/g, " ").replace(/\s+/g, " ").trim().slice(-150), mime = fileType(name);
  if (!mime) throw new SupportError("This type of file is not accepted.", 415);
  if (!Number.isInteger(o.size) || o.size < 1) throw new SupportError("This file is empty.");
  if (o.size > FILE_MAX) throw new SupportError(`It is larger than ${MAX_MB} MB.`, 413);
  if (!first.length || first.length > PART_BYTES || first.length > o.size) throw new SupportError(BROKEN);
  if (!(await consumeRateLimit(`support-file:${user.id}`, { max: 60, windowMin: 15, lockMin: 15 }))) throw new SupportError("That is a lot of files at once. Wait 15 minutes, then try again.", 429);
  // files whose ticket was never sent
  await db.delete(f).where(and(isNull(f.ticketId), lt(f.createdAt, sql`now() - interval '1 day'`)));
  const [row] = await db.insert(f).values({ userId: user.id, name, mime, size: o.size, received: first.length, data: first }).returning({ id: f.id });
  return row;
}

/** The next part. `at` must be where the last one ended, so a part that is sent twice is not added twice. */
export async function addPart(user: Viewer, id: string, at: number, part: Buffer): Promise<void> {
  if (!isUuid(id) || !Number.isInteger(at) || !part.length || part.length > PART_BYTES) throw new SupportError(BROKEN);
  const done = await db.update(f).set({ data: sql`${f.data} || ${part}`, received: sql`${f.received} + ${part.length}` })
    .where(and(eq(f.id, id), eq(f.userId, user.id), isNull(f.ticketId), eq(f.received, at), sql`${f.received} + ${part.length} <= ${f.size}`)).returning({ id: f.id });
  if (!done.length) throw new SupportError(BROKEN, 409);
}

/** A file of a ticket the viewer may see, else null. */
export async function readFile(viewer: Viewer, id: string) {
  if (!isUuid(id)) return null;
  const [row] = await db.select({ name: f.name, mime: f.mime, data: f.data }).from(f).innerJoin(k, eq(k.id, f.ticketId)).where(and(eq(f.id, id), owned(viewer, k.userId))).limit(1);
  return row ?? null;
}
