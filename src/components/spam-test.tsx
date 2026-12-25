"use client";
// Sends the email to the user's own other mailboxes and shows in which folder each one put it.
import { useCallback, useEffect, useState, useTransition } from "react";
import { spamTestAction, startSpamTestAction } from "@/app/(app)/inbox/mail-actions";
import type { SpamPlace } from "@/db/schema";
import type { SpamView } from "@/lib/webmail/shared";
import { Icon } from "./icons";
import { Badge, buttonClass } from "./ui";

export const PLACES: Record<SpamPlace, [string, "gray" | "green" | "amber" | "red"]> = {
  waiting: ["On its way", "gray"], inbox: ["Inbox", "green"], promotions: ["Promotions", "amber"], social: ["Social", "amber"], updates: ["Updates", "amber"], spam: ["Spam", "red"], missing: ["Did not arrive", "red"],
};

export function SpamResults({ start }: { start: SpamView }) {
  const [test, setTest] = useState(start);
  const waiting = test.results.some((r) => r.place === "waiting");
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = setInterval(() => {
      if (++tries > 40) return clearInterval(timer); // the engine goes on looking
      if (document.visibilityState === "visible") spamTestAction(test.id).then((x) => { if (x) setTest(x); }).catch(() => undefined);
    }, 10_000);
    return () => clearInterval(timer);
  }, [waiting, test.id]);
  return (
    <ul aria-live="polite" className="divide-y divide-[var(--pgx-line)]">
      {test.results.map((r) => <li key={r.email} className="flex items-center justify-between gap-3 py-1.5 text-sm"><span className="min-w-0 truncate text-slate-800">{r.email}</span><Badge tone={PLACES[r.place][1]}>{PLACES[r.place][0]}</Badge></li>)}
    </ul>
  );
}

export function SpamTest({ mailboxId, subject, html, onClose }: { mailboxId: string; subject: string; html: string; onClose: () => void }) {
  const [test, setTest] = useState<SpamView | null>(null), [error, setError] = useState(""), [busy, start] = useTransition();
  const run = useCallback(() => start(async () => {
    setError("");
    const r = await startSpamTestAction({ mailboxId, subject, html }).catch(() => null);
    if (r?.ok) setTest(r.test); else setError(r?.error || "PitchGix could not be reached. Try again.");
  }), [mailboxId, subject, html]);
  return (
    <section aria-label="Spam test" className="rounded-xl border border-[var(--pgx-card-border)] bg-slate-50 p-3">
      <div className="flex items-start gap-2">
        <Icon name="spam" size={16} className="mt-0.5 text-slate-600" />
        <p className="min-w-0 flex-1 text-sm text-slate-700"><b className="block font-semibold text-slate-900">Spam test</b>Sends this email to your other connected mailboxes and shows where it lands. It counts towards today&apos;s limit.</p>
        <button type="button" onClick={onClose} aria-label="Close the spam test" className="grid size-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-200"><Icon name="x" size={14} /></button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {test && <div className="mt-2"><SpamResults key={test.id} start={test} /></div>}
      <button type="button" onClick={run} disabled={busy} className={`${buttonClass("secondary", "sm")} mt-2`}>{busy ? "Sending…" : test ? "Test again" : "Send the test"}</button>
    </section>
  );
}
