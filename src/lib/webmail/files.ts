import "server-only";
// Files of emails written by hand. They are kept in the database while the email is a draft, sent along with it,
// and their content is dropped 30 days later (the mailbox's own Sent folder keeps it).
import { and, asc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db, t, type Executor } from "@/db";
import { isUuid } from "../scope";
import { mailReady } from "./ready";
import { MAX_FILES_BYTES, PART_BYTES, fileSize, isProgram, type DraftFile } from "./shared";

export class FileError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

const f = t.mailFiles;
export const FILE_COLUMNS = { id: f.id, name: f.name, mime: f.mime, size: f.size, inline: f.inline };
const FILE_URL = /\/api\/mail\/files\/([0-9a-f-]{36})/g;
/** The pictures inside a message, by file id. */
export const inlineIds = (html: string) => new Set([...html.matchAll(FILE_URL)].map((m) => m[1]));

const cleanName = (s: string) => s.replace(/[\u0000-\u001f\u007f/\\]/g, " ").replace(/\s+/g, " ").trim().slice(-150) || "file";
const cleanMime = (s: string) => (/^[\w.+-]+\/[\w.+-]+$/.test(s) ? s.toLowerCase().slice(0, 100) : "application/octet-stream");

const myDraft = (userId: string, id: string) =>
  isUuid(id) ? db.query.mailDrafts.findFirst({ columns: { id: true, status: true }, where: and(eq(t.mailDrafts.id, id), eq(t.mailDrafts.ownerId, userId)) }) : undefined;

export const draftFiles = (draftId: string): Promise<DraftFile[]> =>
  db.select(FILE_COLUMNS).from(f).where(and(eq(f.draftId, draftId), eq(f.received, f.size))).orderBy(asc(f.createdAt));

/** Starts an upload with its first part. Larger files continue with addPart(). */
export async function addFile(userId: string, o: { draftId: string; name: string; mime: string; size: number; inline: boolean }, first: Buffer): Promise<DraftFile> {
  const draft = await myDraft(userId, o.draftId);
  if (!draft || draft.status !== "draft") throw new FileError("This email is not a draft any more, so files cannot be added.", 409);
  if (!Number.isInteger(o.size) || o.size < 1) throw new FileError("This file is empty.");
  if (isProgram(o.name)) throw new FileError("Mail services refuse programs and scripts. Share a link to it instead.");
  const mime = cleanMime(o.mime);
  if (o.inline && !/^image\/(png|jpeg|gif|webp)$/.test(mime)) throw new FileError("Only PNG, JPG, GIF and WebP pictures can be put in the message.");
  if (first.length > PART_BYTES || first.length > o.size) throw new FileError("The upload was not complete. Try again.");
  const [{ n }] = await db.select({ n: sql<number>`coalesce(sum(${f.size}), 0)::int` }).from(f).where(and(eq(f.draftId, o.draftId), sql`(${f.received} = ${f.size} OR ${f.createdAt} > now() - interval '10 minutes')`));
  if (n + o.size > MAX_FILES_BYTES) throw new FileError(`One email takes ${fileSize(MAX_FILES_BYTES)} of files. Share larger files with a link.`, 413);
  const [row] = await db.insert(f).values({ ownerId: userId, draftId: o.draftId, name: cleanName(o.name), mime, size: o.size, received: first.length, inline: o.inline, data: first }).returning(FILE_COLUMNS);
  return row;
}

/** The next part. `at` must be where the last one ended, so a part that is sent twice is not added twice. */
export async function addPart(userId: string, id: string, at: number, part: Buffer): Promise<void> {
  if (!isUuid(id) || !part.length || part.length > PART_BYTES) throw new FileError("The upload was not complete. Try again.");
  const r = await db.update(f).set({ data: sql`${f.data} || ${part}`, received: sql`${f.received} + ${part.length}` })
    .where(and(eq(f.id, id), eq(f.ownerId, userId), eq(f.received, at), sql`${f.received} + ${part.length} <= ${f.size}`)).returning({ id: f.id });
  if (!r.length) throw new FileError("The upload was interrupted. Try again.", 409);
}

export async function readFile(userId: string, id: string) {
  if (!isUuid(id) || !(await mailReady())) return null;
  const row = await db.query.mailFiles.findFirst({ where: and(eq(f.id, id), eq(f.ownerId, userId), eq(f.received, f.size)) });
  return row ?? null;
}

export async function removeFile(userId: string, id: string) {
  if (isUuid(id)) await db.delete(f).where(and(eq(f.id, id), eq(f.ownerId, userId), sql`${f.draftId} IS NOT NULL`));
}

export type OutFile = { id: string; name: string; mime: string; data: Buffer; cid?: string };

/** The files that go with a draft: all attached ones, and the pictures that are still in the message. */
export async function filesToSend(userId: string, draftId: string, html: string, max: number): Promise<OutFile[]> {
  const used = inlineIds(html);
  if (!isUuid(draftId) || !(await mailReady())) return [];
  const sizes = await db.select({ ...FILE_COLUMNS, received: f.received }).from(f).where(and(eq(f.draftId, draftId), eq(f.ownerId, userId))).orderBy(asc(f.createdAt));
  const wanted = sizes.filter((x) => x.received === x.size && (!x.inline || used.has(x.id)));
  const total = wanted.reduce((n, x) => n + x.size, 0);
  if (total > max) throw new Error(`The files are ${fileSize(total)} together. This mailbox sends ${fileSize(max)} at most. Remove a file or share it with a link.`);
  if (!wanted.length) return [];
  const rows = await db.select().from(f).where(and(eq(f.draftId, draftId), eq(f.ownerId, userId))).orderBy(asc(f.createdAt));
  return rows.filter((x) => x.data && wanted.some((w) => w.id === x.id)).map((x) => ({ id: x.id, name: x.name, mime: x.mime, data: x.data!, ...(x.inline ? { cid: `${x.id}@pitchgix` } : {}) }));
}

/** Pictures in the message point to the file inside the email instead of to this app. */
export const withCids = (html: string, files: OutFile[]) =>
  html.replace(/(?:https?:\/\/[^"'\s]+)?\/api\/mail\/files\/([0-9a-f-]{36})/g, (all, id: string) => { const x = files.find((y) => y.id === id && y.cid); return x ? `cid:${x.cid}` : all; });

/** The email went out: its files now belong to the sent email, what was not used goes away. */
export async function finishFiles(tx: Executor, userId: string, id: string) {
  await tx.update(f).set({ messageId: id, draftId: null }).where(and(eq(f.draftId, id), eq(f.ownerId, userId), eq(f.received, f.size)));
}

/** Copies files into a draft (a forwarded email's own files). What does not fit is left out; returns the names left out. */
export async function copyFiles(userId: string, draftId: string, files: { name: string; mime: string; data: Buffer }[]): Promise<string[]> {
  const left: string[] = [];
  let total = 0;
  for (const x of files) {
    if (isProgram(x.name) || !x.data.length || total + x.data.length > MAX_FILES_BYTES) { left.push(x.name); continue; }
    total += x.data.length;
    await db.insert(f).values({ ownerId: userId, draftId, name: cleanName(x.name), mime: cleanMime(x.mime), size: x.data.length, received: x.data.length, data: x.data });
  }
  return left;
}

/** Old content of sent files, and uploads that never finished. */
export async function pruneFiles() {
  await db.update(f).set({ data: null }).where(and(isNull(f.draftId), lt(f.createdAt, sql`now() - interval '30 days'`), sql`${f.data} IS NOT NULL`));
  await db.delete(f).where(and(sql`${f.received} < ${f.size}`, lt(f.createdAt, sql`now() - interval '1 day'`)));
}

/** The attached files of sent emails. `gone`: the content is no longer kept here. */
export async function filesOfMessages(userId: string, ids: string[]) {
  if (!ids.length || !(await mailReady())) return [];
  return db.select({ id: f.id, messageId: f.messageId, name: f.name, size: f.size, gone: sql<boolean>`${f.data} IS NULL` }).from(f)
    .where(and(inArray(f.messageId, ids), eq(f.ownerId, userId), eq(f.inline, false))).orderBy(asc(f.createdAt));
}

/** The files and pictures of a sent email with their content, to forward them. Those older than 30 days have none any more. */
export async function sentFiles(userId: string, messageId: string, html: string) {
  const used = inlineIds(html);
  const rows = (isUuid(messageId) ? await db.query.mailFiles.findMany({ where: and(eq(f.messageId, messageId), eq(f.ownerId, userId)), orderBy: asc(f.createdAt) }) : [])
    .filter((r) => !r.inline || used.has(r.id)); // a picture that was taken out of the text was never sent
  if (rows.some((r) => !r.data)) throw new Error("PitchGix keeps files for 30 days. You find them in the Sent folder of your mailbox.");
  return rows.map((r) => ({ name: r.name, mime: r.mime, data: r.data! }));
}
