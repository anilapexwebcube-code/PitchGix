"use client";
// The client's side: read each post, approve it or send it back with a reason. Answers can change while the link works.
import { useState } from "react";
import { Badge, Button, Textarea, cx } from "@/components/ui";
import { GlowButton } from "@/components/premium";
import { Icon } from "@/components/icons";
import { showTime } from "@/lib/gmb/posts/rules";
import { HappeningInfo } from "./happening-info";
import { CTAS, REASON_CHARS, type ApprovalPost } from "@/lib/gmb/posts/types";
import { answerAction } from "@/app/(report)/r/posts/[token]/actions";

export function ApprovePage({ token, business, timezone, posts: first }: { token: string; business: string; timezone: string; posts: ApprovalPost[] }) {
  const [posts, setPosts] = useState(first);
  const [back, setBack] = useState("");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const answered = posts.filter((p) => p.state !== "waiting").length, left = posts.filter((p) => p.state === "waiting" && !p.locked).length, done = posts.length > 0 && !left;

  async function answer(id: string, yes: boolean) {
    setBusy(id); setError(null);
    try {
      const r = await answerAction(token, id === "all" ? "all" : [id], yes, yes ? "" : why);
      if (r.ok) { setPosts(r.posts); setBack(""); setWhy(""); } else setError({ id, text: r.error });
    } catch { setError({ id, text: "That did not reach us. Check your connection and try again." }); } finally { setBusy(""); }
  }
  const wrong = (id: string) => (error?.id === id ? <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{error.text}</p> : null);

  if (!posts.length) return <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-slate-600">There are no posts to look at for this month right now.</p>;
  return (
    <div className="space-y-5">
      <section aria-live="polite" className="sticky top-3 z-10 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 shadow-[var(--pgx-card-shadow)]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 basis-48">
            <p className="text-sm font-semibold text-slate-900">{done ? "Thank you. Every post has your answer." : `${answered} of ${posts.length} answered`}</p>
            {done ? <p className="mt-0.5 text-xs text-slate-500">You can still change an answer until the post goes out.</p>
              : <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${(answered / posts.length) * 100}%` }} /></div>}
          </div>
          {left > 1 && <GlowButton type="button" onClick={() => answer("all", true)} disabled={!!busy} className="text-sm"><Icon name="check" size={15} />{busy === "all" ? "Approving…" : `Approve all ${left}`}</GlowButton>}
        </div>
        {wrong("all")}
      </section>
      <ul className="space-y-5">
        {posts.map((p) => {
          const button = CTAS.find((c) => c.key === p.cta && c.key !== "none");
          return (
            <li key={p.id} className="overflow-hidden rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] sm:flex">
              {/* eslint-disable-next-line @next/next/no-img-element -- our own route, already the right size */}
              {p.picture && <img src={p.picture} alt="Picture of the post" loading="lazy" className="aspect-[4/3] w-full object-cover sm:aspect-auto sm:w-64 sm:self-stretch" />}
              <div className="min-w-0 flex-1 p-5">
                <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span className="font-medium text-slate-700">{showTime(p.at, timezone)}</span>{p.state !== "waiting" && <Badge tone={p.state === "approved" ? "green" : "red"} dot>{p.state === "approved" ? "Approved" : "Sent back"}</Badge>}</p>
                {p.happening && <HappeningInfo h={p.happening} className="mt-2.5" />}
                <p className="mt-2.5 whitespace-pre-line text-[0.9375rem] leading-relaxed text-slate-800 [overflow-wrap:anywhere]">{p.text}</p>
                {button && <p className="mt-3 text-xs text-slate-500">Button: <span className="font-semibold text-slate-700">{button.label}</span>{p.ctaUrl && <span className="block truncate">{p.ctaUrl}</span>}</p>}
                {p.state === "returned" && p.reason && <p className="mt-3 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-slate-700">You wrote: “{p.reason}”</p>}
                {p.locked ? <p className="mt-4 text-xs text-slate-500">This post can no longer be changed.</p> : back === p.id ? (
                  <form className="mt-4" onSubmit={(e) => { e.preventDefault(); void answer(p.id, false); }}>
                    <label className="block text-sm font-medium text-slate-700">What should change?<Textarea autoFocus value={why} rows={3} maxLength={REASON_CHARS} onChange={(e) => setWhy(e.target.value)} className="mt-1.5 w-full" /></label>
                    <div className="mt-2 flex flex-wrap gap-2"><Button disabled={!!busy || why.trim().length < 3}>{busy === p.id ? "Sending…" : "Send it back"}</Button><Button type="button" variant="ghost" onClick={() => { setBack(""); setWhy(""); }}>Cancel</Button></div>
                  </form>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {p.state !== "approved" && <Button type="button" disabled={!!busy} onClick={() => answer(p.id, true)}><Icon name="check" size={15} />{busy === p.id ? "Saving…" : "Approve"}</Button>}
                    {p.state !== "returned" && <Button type="button" variant="secondary" disabled={!!busy} onClick={() => { setBack(p.id); setWhy(""); setError(null); }} className={cx(p.state === "approved" && "text-slate-600")}>Send back</Button>}
                  </div>
                )}
                {wrong(p.id)}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-center text-xs leading-5 text-slate-500">These posts are planned for the Google Business Profile of {business}. A post you send back does not go out. Times are {timezone.replace(/_/g, " ")} time.</p>
    </div>
  );
}
