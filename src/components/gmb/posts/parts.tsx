"use client";
// Small parts of the Posts calendar: a post's state, its picture, one post as a row, and photo shrinking.
import { useState } from "react";
import { Badge, Button, buttonClass, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { copyText, useRun } from "@/components/gmb/reviews/shared";
import { showTime } from "@/lib/gmb/posts/rules";
import { CTAS, type CalPost } from "@/lib/gmb/posts/types";
import { approvePostsAction, deletePostAction, postedByHandAction, publishPostAction } from "@/app/(app)/gmb/posts/actions";

export type Look = { label: string; tone: "gray" | "blue" | "green" | "amber" | "red"; dot: string };
const isPast = (p: CalPost) => !!p.scheduledAt && new Date(p.scheduledAt).getTime() < Date.now();
export const isWaiting = (p: CalPost) => p.status === "draft" && p.source === "plan" && !p.returnedAt && !!p.scheduledAt && !isPast(p);

/** What a post's state is called and its colour, the same everywhere on the page. */
export function lookOf(p: CalPost): Look {
  if (p.status === "posted") return { label: "On Google", tone: "green", dot: "bg-emerald-500" };
  if (p.status === "failed") return { label: "Did not go up", tone: "red", dot: "bg-red-500" };
  if (p.status === "due") return { label: "Put it up now", tone: "red", dot: "bg-red-500" };
  if (p.returnedAt) return { label: "Sent back by the client", tone: "red", dot: "bg-red-500" };
  if (isWaiting(p)) return { label: "Waiting for approval", tone: "amber", dot: "bg-amber-500" };
  if (p.status === "draft") return { label: "Draft", tone: "gray", dot: "bg-slate-400" };
  return { label: "Planned", tone: "blue", dot: "bg-brand-500" };
}

export function Picture({ post, className }: { post: Pick<CalPost, "picture">; className?: string }) {
  if (!post.picture) return <span className={cx("grid place-items-center self-start rounded-lg border border-line bg-surface-2 text-slate-400", className)}><Icon name="image" size={20} /></span>;
  // eslint-disable-next-line @next/next/no-img-element -- our own route, already the right size
  return <img src={post.picture.path} alt="" loading="lazy" className={cx("self-start rounded-lg border border-line object-cover", className)} />;
}

const SOURCE = { manual: "", plan: "Written by the plan", review: "From a review" } as const;

/** One post with everything a person can do with it. */
export function PostRow({ clientId, post: p, tz, connected, onEdit }: { clientId: string; post: CalPost; tz: string; connected: boolean; onEdit: (p: CalPost) => void }) {
  const { busy, run } = useRun();
  const ask = useConfirm();
  const [all, setAll] = useState(false);
  const look = lookOf(p), open = ["draft", "scheduled", "due", "failed"].includes(p.status), long = p.text.length > 220;
  const byHand = !connected && open && p.status !== "draft";
  const button = CTAS.find((c) => c.key === p.cta && c.key !== "none");
  return (
    <li className="flex flex-col gap-3.5 p-4 sm:flex-row">
      <Picture post={p} className={cx("aspect-[4/3] w-full shrink-0 sm:w-36", !p.picture && "max-sm:hidden")} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
          <Badge tone={look.tone} dot>{look.label}</Badge>
          {p.approvedAt && <Badge tone="green"><Icon name="check" size={11} />Approved by the client</Badge>}
          <span className="font-medium text-slate-700">{p.postedAt && p.status === "posted" ? showTime(p.postedAt, tz) : p.scheduledAt ? showTime(p.scheduledAt, tz) : "No day yet"}</span>
          {[SOURCE[p.source], p.source !== "review" && p.topic, button && `${button.label} button`].filter(Boolean).map((x) => <span key={String(x)} className="[overflow-wrap:anywhere]">{x}</span>)}
        </p>
        <p className={cx("mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]", long && !all && "line-clamp-3")}>{p.text}</p>
        {long && <button type="button" onClick={() => setAll(!all)} className="mt-1 text-xs font-semibold text-brand-700 hover:underline">{all ? "Show less" : "Show all"}</button>}
        {p.returnReason && <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-200">The client wrote: “{p.returnReason}”</p>}
        {p.error && <p className="mt-2 text-xs text-red-700 dark:text-red-300">{p.error}</p>}
        {p.status === "draft" && !!p.scheduledAt && isPast(p) && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">Its day has passed. Open it and pick a new one.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {isWaiting(p) && <Button type="button" size="sm" disabled={!!busy} onClick={() => run("ok", () => approvePostsAction(clientId, [p.id]), "Approved. It goes out at its time.")}><Icon name="check" size={14} />Approve</Button>}
          {open && <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={() => onEdit(p)}>Edit</Button>}
          {open && connected && <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={async () => { if (await ask({ title: "Put this post on Google now?", message: "Everyone who sees the profile can read it.", confirmLabel: "Publish now" })) await run("now", () => publishPostAction(p.id), "Done."); }}>{busy === "now" ? "Publishing…" : "Publish now"}</Button>}
          {byHand && (
            <>
              <Button type="button" size="sm" variant="secondary" onClick={() => copyText(p.text, "Text copied.")}><Icon name="copy" size={14} />Copy the text</Button>
              {p.picture && <a href={p.picture.path} download={p.picture.kind === "review" ? "google-post.png" : "google-post.jpg"} className={buttonClass("secondary", "sm")}><Icon name="download" size={14} />Picture</a>}
              <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={() => run("done", () => postedByHandAction(p.id), "Marked as posted.")}><Icon name="check" size={14} />I posted it</Button>
            </>
          )}
          <Button type="button" size="sm" variant="danger" disabled={!!busy} onClick={async () => {
            if (await ask({ tone: "danger", title: "Delete this post?", message: p.status === "posted" ? "It goes off this calendar. The post on Google stays; you can delete it there from the list of posts on Google." : p.source === "plan" ? "It will not go up, and the plan leaves this day empty. You can put the day back under Auto posting." : "It will not go up.", confirmLabel: "Delete" })) await run("delete", () => deletePostAction(p.id), "Post deleted.");
          }}>Delete</Button>
        </div>
      </div>
    </li>
  );
}
const SIDE = 1600, SEND_MAX = 900_000;
/** Makes a photo small enough to send, in the browser. Phones take pictures of 5 to 10 MB. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  let img: ImageBitmap;
  try { img = await createImageBitmap(file); } catch { throw new Error("This browser cannot open that file. Use a JPG, PNG or WebP picture."); }
  for (let side = SIDE, quality = 0.88; ; side *= 0.8, quality -= 0.06) {
    const k = Math.min(1, side / Math.max(img.width, img.height)), canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, canvas.width, canvas.height); g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (blob && (blob.size <= SEND_MAX || side < 500)) { img.close(); return blob; }
  }
}
