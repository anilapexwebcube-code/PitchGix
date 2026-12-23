"use client";
// A 4 or 5 star review as a Google post: the picture, the words, and when it goes up.
import { useEffect, useRef, useState } from "react";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { GlowButton, ShimmerText } from "@/components/premium";
import { Icon } from "@/components/icons";
import { POST_CHARS, postProblems } from "@/lib/gmb/reviews/rules";
import type { ReviewBusiness, ReviewItem } from "@/lib/gmb/reviews/types";
import { postPictureAction, postPreviewAction, schedulePostAction } from "@/app/(app)/gmb/reviews/actions";
import { Dialog, ProblemList, useRun } from "./shared";

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The next day at 10:00 that has no post yet. */
function firstFree(taken: string[]) {
  const busy = new Set(taken.map((x) => dayOf(new Date(x))));
  const d = new Date();
  do d.setDate(d.getDate() + 1); while (busy.has(dayOf(d)));
  return dayOf(d);
}

type Preview = Extract<Awaited<ReturnType<typeof postPreviewAction>>, { ok: true }>;

export function PostDialog({ review, business, onClose }: { review: ReviewItem; business: ReviewBusiness; onClose: () => void }) {
  const [p, setP] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("10:00");
  const { busy, run } = useRun();
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    postPreviewAction(review.id).then((r) => {
      if (!r.ok) { setError(r.error); return; }
      setP(r); setText(r.text); setName(r.image.name); setDay(firstFree(r.taken));
    }).catch(() => setError("We couldn't reach the server. Check your connection and try again."));
  }, [review.id]);

  const problems = postProblems(text);
  const busyDay = !!p && !!day && p.taken.some((x) => dayOf(new Date(x)) === day);

  async function picture() {
    if (!p || name.trim() === p.image.name || !name.trim()) return;
    const r = await run("picture", () => postPictureAction(review.id, name));
    if (r) setP({ ...p, image: { ...p.image, name: name.trim() }, imagePath: r.imagePath });
  }
  async function schedule() {
    const at = new Date(`${day}T${time}`);
    if (Number.isNaN(at.getTime())) return;
    if (await run("save", () => schedulePostAction(review.id, { text, name, at: at.toISOString() }), "Post scheduled. You find it under Posts.")) onClose();
  }

  return (
    <Dialog wide title="Turn this review into a post" description={business.name} onClose={onClose}>
      {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p> : !p ? <p role="status" className="py-10 text-center text-sm"><ShimmerText>Making the picture and writing the post…</ShimmerText></p> : (
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element -- drawn by our own route, already the right size */}
            <img src={p.imagePath} alt={`Picture for the post: ${p.image.stars} stars, “${p.image.quote}”, ${p.image.name}`} width={1200} height={900} className="w-full rounded-xl border border-line" />
            <Field label="Name on the picture" hint="A first name is enough. The quote comes from the review and stays in the customer's own words." className="mt-4">
              <Input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={picture} disabled={!!busy} className="w-full" />
            </Field>
          </div>
          <div className="space-y-4">
            <div>
              <Field label="Words of the post">
                <Textarea value={text} rows={8} onChange={(e) => setText(e.target.value)} disabled={busy === "save"} className="w-full leading-relaxed" />
              </Field>
              <p className="mt-1 flex justify-between gap-3 text-xs text-slate-500"><span>{p.ctaUrl ? "A “Learn more” button opens the business's website." : "This business has no website saved, so the post has no button."}</span><span className="font-mono tabular-nums">{text.trim().length}/{POST_CHARS}</span></p>
              <ProblemList problems={problems} className="mt-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Day"><Input type="date" value={day} min={dayOf(new Date())} onChange={(e) => setDay(e.target.value)} className="w-full" /></Field>
              <Field label="Time"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-full" /></Field>
            </div>
            {busyDay && <p className="text-xs text-amber-800 dark:text-amber-300">Another post is planned for this day.</p>}
            <p className="rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs leading-5 text-slate-600">{p.connected ? "PitchGix puts the post on Google at this time." : "This business is not connected to Google yet. At this time we remind you, and you put the post up with the words and the picture from here."}</p>
            <div className="flex flex-wrap gap-2">
              <GlowButton type="button" onClick={schedule} disabled={!!busy || !problems.ok || !day || !time || !name.trim()} className="text-sm"><Icon name="clock" size={15} /> {busy === "save" ? "Saving…" : "Schedule the post"}</GlowButton>
              <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
