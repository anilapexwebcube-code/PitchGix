"use client";
// The list of reviews: read, answer one, or tick several and answer them together.
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Badge, Button, Select, Textarea, buttonClass, cx } from "@/components/ui";
import { GlowButton, GlowCard, ShimmerText } from "@/components/premium";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { toast } from "@/components/toast";
import { Avatar, Stars } from "@/components/gmb/review-finder";
import { bytesOf, canBePost, fillTemplate, firstName, REPLY_BYTES, replyProblems, serviceNamed } from "@/lib/gmb/reviews/rules";
import { BULK_MAX, type ReviewBusiness, type ReviewItem, type TemplateItem } from "@/lib/gmb/reviews/types";
import { bulkKeepAction, bulkPostAction, bulkWriteAction, draftAction, markAction, postAction, unmarkAction } from "@/app/(app)/gmb/reviews/actions";
import { copyText, Dialog, ProblemList, reviewDay, useRun } from "./shared";
import { PostDialog } from "./post-dialog";

/** What templates are filled with. */
export type Fill = { city: string; services: string[] };
export type FeedRow = { review: ReviewItem; business: ReviewBusiness; owner?: ReactNode };

const STATE: Record<string, { label: string; tone: "green" | "blue" | "red" | "gray"; title: string }> = {
  live: { label: "Replied", tone: "green", title: "The reply is on Google." },
  pending: { label: "Being checked", tone: "blue", title: "Google checks a reply before customers see it. It usually takes a few minutes." },
  rejected: { label: "Not published", tone: "red", title: "Google did not publish this reply." },
  marked: { label: "Marked as replied", tone: "gray", title: "You said you put this reply on Google." },
};

function Person({ review, size = 40 }: { review: ReviewItem; size?: number }) {
  const [broken, setBroken] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element -- Google's own small picture; not ours to resize
  return review.photo && !broken ? <img src={review.photo} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="shrink-0 rounded-full" style={{ width: size, height: size }} />
    : <Avatar name={review.reviewer} size={size} />;
}

function Composer({ review, business, templates, fill, onDone }: { review: ReviewItem; business: ReviewBusiness; templates: TemplateItem[]; fill?: Fill; onDone: () => void }) {
  const [text, setText] = useState(review.reply?.text ?? "");
  const [flags, setFlags] = useState<string[]>([]);
  const { busy, run } = useRun();
  const confirm = useConfirm();
  const problems = replyProblems(text, review.reviewer);
  const empty = !text.trim();

  async function write() {
    const r = await run("write", () => draftAction(review.id, text));
    if (r) { setText(r.text); setFlags(r.riskFlags); }
  }
  async function post() {
    if (!(await confirm({ title: review.reply ? "Replace the reply on Google?" : "Post this reply on Google?", message: `Everyone who looks at ${business.name} on Google can read it.`, confirmLabel: "Post on Google" }))) return;
    if (await run("post", () => postAction(review.id, text), "Sent to Google. It shows there once Google has checked it.")) onDone();
  }
  return (
    <div className="mt-4 rounded-xl border border-line bg-surface-2 p-3.5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={write} disabled={!!busy}><Icon name="sparkle" size={14} />{empty ? "Write it for me" : "Write another"}</Button>
        {!!templates.length && (
          <Select aria-label="Use a template" value="" disabled={!!busy} className="h-8 w-48 max-w-full text-xs"
            onChange={(e) => { const x = templates.find((y) => y.id === e.target.value); if (x) setText(fillTemplate(x.text, { first_name: firstName(review.reviewer), business_name: business.name, service: serviceNamed(review.comment, fill?.services ?? []), city: fill?.city ?? "" })); }}>
            <option value="">Use a template…</option>
            {[...templates].sort((a, b) => Number(b.stars.includes(review.stars)) - Number(a.stars.includes(review.stars))).map((x) => <option key={x.id} value={x.id}>{x.name}{x.stars.includes(review.stars) ? "" : " (other ratings)"}</option>)}
          </Select>
        )}
        {busy === "write" && <span role="status" className="text-xs"><ShimmerText>Writing a reply…</ShimmerText></span>}
        <span className={cx("ml-auto font-mono text-[0.6875rem] tabular-nums", bytesOf(text.trim()) > REPLY_BYTES ? "text-red-600" : "text-slate-500")}>{text.trim().length.toLocaleString("en-US")} characters</span>
      </div>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-label={`Reply to ${review.reviewer}`} placeholder="Write your reply, or let the AI write a first version." className="w-full leading-relaxed" />
      {!!flags.length && <p className="mt-2 text-xs leading-5 text-amber-800 dark:text-amber-300">Read this one with care: {flags.join(", ").toLowerCase()}.</p>}
      {!empty && <ProblemList problems={problems} className="mt-2" />}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {business.connected ? (
          <Button type="button" size="sm" onClick={post} disabled={!!busy || !problems.ok}><Icon name="send" size={14} />{busy === "post" ? "Posting…" : "Post on Google"}</Button>
        ) : (
          <>
            <Button type="button" size="sm" disabled={!!busy || !problems.ok} onClick={() => copyText(text.trim(), "Reply copied. Paste it under the review on Google.")}><Icon name="copy" size={14} />1. Copy the reply</Button>
            {(review.replyUrl || business.googleUrl) && <a href={review.replyUrl || business.googleUrl!} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}><Icon name="external" size={14} />2. Paste it on Google</a>}
            <Button type="button" size="sm" variant="secondary" disabled={!!busy || !problems.ok} onClick={async () => { if (await run("mark", () => markAction(review.id, text), "Marked as replied.")) onDone(); }}><Icon name="check" size={14} />3. Mark as replied</Button>
          </>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={onDone} disabled={!!busy}>Cancel</Button>
      </div>
    </div>
  );
}

export function ReviewCard({ row, templates = [], fill, pick, showBusiness }: { row: FeedRow; templates?: TemplateItem[]; fill?: Fill; showBusiness?: boolean; pick?: { on: boolean; full: boolean; toggle: () => void } }) {
  const { review, business, owner } = row;
  const [open, setOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const { busy, run } = useRun();
  const gone = !!review.deletedAt, state = review.reply ? STATE[review.reply.state] ?? STATE.live : null;
  return (
    <li>
      <GlowCard near={false} className={cx("rounded-2xl border bg-surface p-4 shadow-[var(--pgx-card-shadow)] sm:p-5", pick?.on ? "border-brand-500" : "border-[var(--pgx-card-border)]")}>
        <div className="flex gap-3">
          {pick && <input type="checkbox" checked={pick.on} disabled={!pick.on && pick.full} onChange={pick.toggle} aria-label={`Pick ${review.reviewer}'s review`} className="mt-3 shrink-0" />}
          <Person review={review} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-slate-900">{review.reviewer}</span>
              {gone ? <Badge tone="red">Deleted</Badge> : state ? <Badge tone={state.tone} title={state.title}>{state.label}</Badge> : <Badge tone="amber">Needs reply</Badge>}
              {review.editedAt && <Badge tone="violet">Edited</Badge>}
              {review.hasPost && <Badge tone="blue">Used in a post</Badge>}
              <span className="ml-auto text-xs text-slate-500">{reviewDay(review.at, review.exact)}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              {review.stars > 0 && <Stars rating={review.stars} size={15} />}
              {showBusiness && <Link href={`/gmb/reviews/${business.id}`} className="font-medium text-brand-700 hover:underline">{business.name}</Link>}
              {owner && <span>Added by {owner}</span>}
            </div>
            <p className={cx("mt-2 whitespace-pre-line break-words text-sm leading-relaxed", review.comment ? "text-slate-700" : "italic text-slate-500")}>{review.comment || "Rating only, no written comment."}</p>
            {gone && <p className="mt-2 text-xs text-red-700 dark:text-red-300">Not on Google any more since {reviewDay(review.deletedAt, true)}. This is the copy PitchGix kept.</p>}
            {!!review.history.length && (
              <details className="mt-2 text-xs text-slate-600">
                <summary className="w-fit cursor-pointer font-medium text-violet-700 hover:underline dark:text-violet-300">Show the earlier {review.history.length === 1 ? "version" : `${review.history.length} versions`}</summary>
                <ul className="mt-2 space-y-2 border-l-2 border-violet-200 pl-3 dark:border-violet-400/30">
                  {review.history.map((h, i) => <li key={i}><span className="flex items-center gap-2"><Stars rating={h.stars || null} size={12} />{reviewDay(h.at, review.exact)}</span><span className="mt-0.5 block whitespace-pre-line">{h.comment || "Rating only."}</span></li>)}
                </ul>
              </details>
            )}
            {review.reply && !open && (
              <div className="mt-3 rounded-xl border-l-[3px] border-brand-500 bg-surface-2 px-3.5 py-2.5">
                <p className="text-xs font-semibold text-slate-700">Reply from {business.name}{review.reply.at && <span className="font-normal text-slate-500"> · {reviewDay(review.reply.at, true)}</span>}</p>
                <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-slate-600">{review.reply.text}</p>
                {review.reply.state === "rejected" && <p className="mt-1.5 text-xs text-red-700 dark:text-red-300">Google did not publish it{review.reply.reason ? `: ${review.reply.reason}` : ""}. Change the words and post it again.</p>}
              </div>
            )}
            {open ? <Composer review={review} business={business} templates={templates} fill={fill} onDone={() => setOpen(false)} /> : !gone && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" size="sm" variant={review.reply ? "secondary" : "primary"} onClick={() => setOpen(true)}><Icon name="reply" size={14} />{review.reply ? "Edit reply" : "Reply"}</Button>
                {review.reply?.state === "marked" && <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={() => run("unmark", () => unmarkAction(review.id), "Back in the list that needs a reply.")}>Not replied yet</Button>}
                {canBePost(review) && !review.hasPost && <Button type="button" size="sm" variant="secondary" onClick={() => setPosting(true)}><Icon name="megaphone" size={14} />Turn into a post</Button>}
              </div>
            )}
          </div>
        </div>
      </GlowCard>
      {posting && <PostDialog review={review} business={business} onClose={() => setPosting(false)} />}
    </li>
  );
}

/** Several replies at once: write, read each one, then post the ticked ones. */
function BulkDialog({ rows, business, templates, onClose }: { rows: ReviewItem[]; business: ReviewBusiness; templates: TemplateItem[]; onClose: (done: boolean) => void }) {
  const [how, setHow] = useState("");
  const [items, setItems] = useState<{ reviewId: string; text: string; note: string; on: boolean; done?: boolean; error?: string }[] | null>(null);
  const { busy, run } = useRun();
  const confirm = useConfirm();
  const reviewOf = (id: string) => rows.find((r) => r.id === id)!;
  const good = (items ?? []).filter((i) => i.on && !i.done && replyProblems(i.text, reviewOf(i.reviewId).reviewer).ok);
  const set = (id: string, v: Partial<NonNullable<typeof items>[number]>) => setItems((l) => l?.map((i) => (i.reviewId === id ? { ...i, ...v } : i)) ?? null);

  async function write() {
    const r = await run("write", () => bulkWriteAction(business.id, rows.map((x) => x.id), how || null));
    if (r) setItems(r.items.map((i) => ({ ...i, on: !!i.text && !i.note })));
  }
  async function post() {
    const n = good.length;
    if (!(await confirm({ title: `Post ${n} ${n === 1 ? "reply" : "replies"} on Google?`, message: "Each one becomes public under its review. A review that got a reply in the meantime is left alone.", confirmLabel: `Post ${n}` }))) return;
    const r = await run("post", () => bulkPostAction(business.id, good.map((i) => ({ reviewId: i.reviewId, text: i.text }))));
    if (!r) return;
    for (const x of r.results) set(x.reviewId, x.error ? { error: x.error } : { done: true, error: "" });
    const ok = r.results.filter((x) => !x.error).length;
    toast[ok === r.results.length ? "success" : "error"](ok === r.results.length ? `${ok} ${ok === 1 ? "reply" : "replies"} sent to Google.` : `${ok} of ${r.results.length} sent. ${r.results.find((x) => x.error)!.error}`);
    if (ok === r.results.length) onClose(true);
  }
  return (
    <Dialog wide title={`Reply to ${rows.length} ${rows.length === 1 ? "review" : "reviews"}`} description={business.name} onClose={() => onClose(false)}>
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="How to write the replies" value={how} onChange={(e) => setHow(e.target.value)} disabled={!!busy} className="w-72 max-w-full">
          <option value="">Write each one from its review (AI)</option>
          {templates.map((x) => <option key={x.id} value={x.id}>Template: {x.name}</option>)}
        </Select>
        {items ? <Button type="button" variant="secondary" onClick={write} disabled={!!busy}>Write them again</Button> : <GlowButton type="button" onClick={write} disabled={!!busy} className="text-sm"><Icon name="sparkle" size={15} /> Write the replies</GlowButton>}
        {busy === "write" && <span role="status" className="text-sm"><ShimmerText>Writing {rows.length} replies…</ShimmerText></span>}
      </div>
      {!items && <p className="mt-3 text-sm text-slate-500">Nothing is posted yet: you read every reply first, change what you like, and untick the ones you want to leave out.</p>}
      {items && (
        <>
          <ul className="mt-4 space-y-3">
            {items.map((i) => {
              const r = reviewOf(i.reviewId), p = replyProblems(i.text, r.reviewer);
              return (
                <li key={i.reviewId} className={cx("rounded-xl border p-3.5", i.done ? "border-emerald-300 bg-emerald-50/50 dark:border-emerald-400/30 dark:bg-emerald-400/5" : "border-line")}>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" checked={i.on} disabled={i.done || !!busy} onChange={(e) => set(i.reviewId, { on: e.target.checked })} className="mt-1" aria-label={`Include the reply to ${r.reviewer}`} />
                    <span className="min-w-0 flex-1 text-sm"><span className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">{r.reviewer}<Stars rating={r.stars || null} size={12} />{i.done && <Badge tone="green">Sent</Badge>}</span>
                      <span className="mt-0.5 line-clamp-3 text-slate-600">{r.comment || "Rating only."}</span></span>
                  </label>
                  <Textarea value={i.text} rows={3} disabled={i.done || !!busy} onChange={(e) => set(i.reviewId, { text: e.target.value, error: "" })} aria-label={`Reply to ${r.reviewer}`} className="mt-2.5 w-full leading-relaxed" />
                  {i.note && <p className="mt-1.5 text-xs text-amber-800 dark:text-amber-300">{i.note}</p>}
                  {i.error && <p className="mt-1.5 text-xs text-red-700 dark:text-red-300">{i.error}</p>}
                  {!i.done && i.text && <ProblemList problems={p} className="mt-1.5" />}
                </li>
              );
            })}
          </ul>
          <div data-corner="bar" className="sticky bottom-0 -mx-5 -mb-5 mt-4 flex flex-wrap items-center gap-2 border-t border-line bg-surface px-5 py-3.5">
            {business.connected && <Button type="button" onClick={post} disabled={!!busy || !good.length}><Icon name="send" size={15} />{busy === "post" ? "Posting…" : `Post ${good.length} on Google`}</Button>}
            <Button type="button" variant={business.connected ? "secondary" : "primary"} disabled={!!busy || !good.length}
              onClick={async () => { if (await run("keep", () => bulkKeepAction(business.id, good.map((i) => ({ reviewId: i.reviewId, text: i.text }))), "Kept under Waiting for you.")) onClose(true); }}>
              Keep {good.length} for later
            </Button>
            <span className="text-xs text-slate-500">{business.connected ? "Unticked replies are not sent." : "They wait under “Waiting for you”, ready to copy to Google one by one."}</span>
          </div>
        </>
      )}
    </Dialog>
  );
}

/** The reviews on this page; with `bulk`, unanswered ones can be ticked and answered together. */
export function ReviewFeed({ rows, templates = [], fill, bulk, showBusiness }: { rows: FeedRow[]; templates?: TemplateItem[]; fill?: Fill; bulk?: ReviewBusiness; showBusiness?: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  // the picked reviews as they were when the dialog opened: posting takes them out of the "Needs reply" list
  const [answering, setAnswering] = useState<ReviewItem[] | null>(null);
  const can = rows.filter((r) => !r.review.reply && !r.review.deletedAt).map((r) => r.review.id);
  const chosen = picked.filter((id) => can.includes(id));
  return (
    <>
      {bulk && can.length > 1 && (
        <div className="sticky top-[4.5rem] z-10 mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm shadow-[var(--pgx-card-shadow)]">
          <label className="flex cursor-pointer items-center gap-2.5 font-medium text-slate-800">
            <input type="checkbox" checked={chosen.length === Math.min(can.length, BULK_MAX)} onChange={(e) => setPicked(e.target.checked ? can.slice(0, BULK_MAX) : [])} />
            {chosen.length ? `${chosen.length} picked` : `Pick the ${Math.min(can.length, BULK_MAX)} without a reply`}
          </label>
          <Button type="button" size="sm" className="ml-auto" disabled={!chosen.length} onClick={() => setAnswering(rows.filter((r) => chosen.includes(r.review.id)).map((r) => r.review))}><Icon name="reply" size={14} />Reply to {chosen.length || "them"} together</Button>
        </div>
      )}
      <ul className="space-y-3">
        {rows.map((row) => <ReviewCard key={row.review.id} row={row} templates={templates} fill={fill} showBusiness={showBusiness}
          pick={bulk && can.includes(row.review.id) ? { on: chosen.includes(row.review.id), full: chosen.length >= BULK_MAX, toggle: () => setPicked((l) => (l.includes(row.review.id) ? l.filter((x) => x !== row.review.id) : [...l, row.review.id])) } : undefined} />)}
      </ul>
      {answering && bulk && <BulkDialog rows={answering} business={bulk} templates={templates} onClose={(done) => { setAnswering(null); if (done) setPicked([]); }} />}
    </>
  );
}
