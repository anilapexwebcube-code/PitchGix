"use client";
// The public request page. Every customer gets the same Google button, whatever face they pick: Google does not allow
// sending unhappy customers elsewhere. A low pick only adds a private note next to it.
import { useState } from "react";
import { Button, Field, Input, Textarea, cx } from "@/components/ui";
import { GlowLink } from "@/components/premium";
import { NOTE_FROM } from "@/lib/gmb/asks/types";
import { sendNote } from "@/app/(report)/r/ask/[token]/actions";

/** Mouths from very sad to very happy, drawn on a 48 × 48 face. */
const FACES = [
  { n: 1, label: "Very bad", mouth: "M15 35q9-10 18 0", on: "border-red-500 bg-red-50 text-red-600" },
  { n: 2, label: "Bad", mouth: "M16 33.5q8-5 16 0", on: "border-orange-500 bg-orange-50 text-orange-600" },
  { n: 3, label: "Okay", mouth: "M16 32h16", on: "border-amber-500 bg-amber-50 text-amber-600" },
  { n: 4, label: "Good", mouth: "M16 30q8 6 16 0", on: "border-lime-600 bg-lime-50 text-lime-700" },
  { n: 5, label: "Very good", mouth: "M14 28q10 14 20 0z", on: "border-emerald-600 bg-emerald-50 text-emerald-700" },
];

export function RequestPage({ token, business, link }: { token: string; business: string; link: string }) {
  const [pick, setPick] = useState(0);
  const [f, setF] = useState({ name: "", contact: "", note: "", website: "" });
  const [state, setState] = useState<"" | "busy" | "done">("");
  const [error, setError] = useState("");
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("busy"); setError("");
    const r = await sendNote(token, { ...f, rating: pick }).catch(() => ({ ok: false as const, error: "We couldn't reach the server. Try again." }));
    if (r.ok) setState("done"); else { setState(""); setError(r.error); }
  }
  return (
    <div className="relative isolate overflow-x-clip rounded-3xl border border-[var(--pgx-card-border)] bg-surface p-6 shadow-[var(--pgx-card-shadow)] sm:p-9">
      <h1 className="text-center text-2xl font-bold leading-tight tracking-tight text-slate-900 [overflow-wrap:anywhere]">How was your experience with {business}?</h1>
      <div role="group" aria-label="Your experience" className="mt-7 grid grid-cols-5 gap-1.5 sm:gap-3">
        {FACES.map((x) => (
          <button key={x.n} type="button" aria-pressed={pick === x.n} onClick={() => setPick(x.n)} className={cx("flex flex-col items-center gap-1.5 rounded-2xl border-2 px-0.5 py-3 text-center transition-[transform,background-color,border-color] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-safe:hover:-translate-y-0.5", pick === x.n ? x.on : "border-line text-slate-500 hover:border-slate-400 hover:text-slate-700")}>
            <svg viewBox="0 0 48 48" className="size-9 sm:size-12" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="24" cy="24" r="20" /><path d="M17 18.5v2M31 18.5v2" strokeWidth="3.6" /><path d={x.mouth} fill={x.n === 5 ? "currentColor" : "none"} /></svg>
            <span className="text-[0.6875rem] font-medium leading-tight sm:text-xs">{x.label}</span>
          </button>
        ))}
      </div>
      <div className="mt-8 text-center">
        <p aria-live="polite" className="mb-4 text-sm leading-relaxed text-slate-600">{pick ? "Thank you. Would you share it in a short Google review? Your honest words help other people." : "Pick a face, or go straight to Google."}</p>
        <GlowLink external href={link} className="h-12 w-full text-base">Write a Google review</GlowLink>
      </div>
      {pick > 0 && pick <= NOTE_FROM && (
        <div className="mt-8 border-t border-line pt-6">
          {state === "done" ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">Thank you. Your note went straight to {business}. You can still write a Google review above.</p> : (
            <form onSubmit={send} className="space-y-4">
              <div><h2 className="text-base font-semibold text-slate-900">Want to tell {business} privately too?</h2><p className="mt-1 text-sm text-slate-500">This note is not public. It only goes to the business.</p></div>
              <Field label="What could have been better?"><Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} required minLength={3} maxLength={2000} rows={4} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Your name (optional)"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} autoComplete="name" /></Field>
                <Field label="Email or phone (optional)"><Input value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} maxLength={200} autoComplete="email" /></Field>
              </div>
              <div aria-hidden className="absolute -left-[9999px]"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></label></div>
              {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
              <Button variant="secondary" disabled={state === "busy"} className="w-full">{state === "busy" ? "Sending…" : "Send the private note"}</Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
