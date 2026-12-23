"use server";
// The private note of the public request page. No sign-in: the page's address names the business.
import { clientIp } from "@/lib/auth";
import { sha256 } from "@/lib/crypto";
import { consumeRateLimit } from "@/lib/rate-limit";
import { readAskPage, saveNote } from "@/lib/gmb/asks/page";

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export async function sendNote(token: string, f: { rating: number; name: string; contact: string; note: string; website: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const page = typeof token === "string" ? await readAskPage(token) : null;
    if (!page) return { ok: false, error: "This page is not in use any more." };
    const note = typeof f?.note === "string" ? f.note.trim().slice(0, 2000) : "", rating = Number(f?.rating);
    if (![1, 2, 3, 4, 5].includes(rating)) return { ok: false, error: "Pick a face first." };
    if (note.length < 3) return { ok: false, error: "Write a few words first." };
    if (f.website) return { ok: true }; // a field people cannot see: only bots fill it in
    if (!(await consumeRateLimit(`ask-note:${sha256((await clientIp()) ?? "unknown")}`, { max: 5, windowMin: 60, lockMin: 60 })) || !(await consumeRateLimit(`ask-note-page:${page.client.id}`, { max: 60, windowMin: 60, lockMin: 30 }))) return { ok: false, error: "Too many notes from here for now. Try again in an hour." };
    const clean = { rating, note, name: line(f.name, 80), contact: line(f.contact, 200) };
    await saveNote(page, clean);
    return { ok: true };
  } catch (e) { console.error("[get reviews] note", e); return { ok: false, error: "That did not work. Try again." }; }
}
