"use client";
// Small parts of the Posts calendar: a post's state, its picture, one post as a row, and photo shrinking.
import { useState } from "react";
import { Badge, Button, buttonClass, cx } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { copyText, useRun } from "@/components/gmb/reviews/shared";
import { postAsText, showTime } from "@/lib/gmb/posts/rules";
import { CTAS, type CalPost } from "@/lib/gmb/posts/types";
import { HappeningInfo } from "./happening-info";
import { approvePostsAction, deletePostAction, postedByHandAction, publishPostAction } from "@/app/(app)/gmb/posts/actions";

export type Look = { label: string; short: string; tone: "gray" | "blue" | "green" | "amber" | "red"; icon: IconName; chip: string; urgent?: boolean };
const RED = { tone: "red", icon: "alert", chip: "bg-red-600 text-white", urgent: true } as const;
export const LOOKS = {
  posted: { label: "On Google", short: "On Google", tone: "green", icon: "check", chip: "bg-emerald-600 text-white" },
  planned: { label: "Planned", short: "Planned", tone: "blue", icon: "clock", chip: "bg-sky-600 text-white" },
  waiting: { label: "Waiting for approval", short: "Waiting for approval", tone: "amber", icon: "eye", chip: "bg-amber-400 text-[#1f2937]" },
  draft: { label: "Draft", short: "Draft", tone: "gray", icon: "templates", chip: "bg-[#64748b] text-white" },
  due: { label: "Put it up now", short: "Needs you", ...RED },
  failed: { label: "Did not go up", short: "Needs you", ...RED },
  returned: { label: "Sent back by the client", short: "Needs you", ...RED },
} satisfies Record<string, Look>;
const isPast = (p: CalPost) => !!p.scheduledAt && new Date(p.scheduledAt).getTime() < Date.now();
export const isWaiting = (p: CalPost) => p.status === "draft" && p.source === "plan" && !p.returnedAt && !!p.scheduledAt && !isPast(p);

/** What a post's state is called and its colour, the same everywhere on the page. */
export function lookOf(p: CalPost): Look {
  if (p.status === "posted") return LOOKS.posted;
  if (p.status === "failed") return LOOKS.failed;
  if (p.status === "due") return LOOKS.due;
  if (p.returnedAt) return LOOKS.returned;
  if (isWaiting(p)) return LOOKS.waiting;
  return p.status === "draft" ? LOOKS.draft : LOOKS.planned;
}
/** What a post is called where there is room for a few words. */
export const titleOf = (p: CalPost) => p.happening?.title || p.topic || p.text;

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
          {p.happening && <Badge>{p.happening.kind === "event" ? "Event" : "Offer"}</Badge>}
          {[SOURCE[p.source], p.source !== "review" && p.topic, button && `${button.label} button`].filter(Boolean).map((x) => <span key={String(x)} className="[overflow-wrap:anywhere]">{x}</span>)}
        </p>
        {p.happening && <HappeningInfo h={p.happening} className="mt-2" />}
        <p className={cx("mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]", long && !all && "line-clamp-3")}>{p.text}</p>
        {long && <Button type="button" size="sm" variant="ghost" onClick={() => setAll(!all)} className="mt-2 h-7 px-2.5">{all ? "Show less" : "Read all of it"}</Button>}
        {p.returnReason && <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-200">The client wrote: “{p.returnReason}”</p>}
        {p.error && <p className="mt-2 text-xs text-red-700 dark:text-red-300">{p.error}</p>}
        {p.status === "draft" && !!p.scheduledAt && isPast(p) && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">Its day has passed. Open it and pick a new one.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {isWaiting(p) && <Button type="button" size="sm" disabled={!!busy} onClick={() => run("ok", () => approvePostsAction(clientId, [p.id]), "Approved. It goes out at its time.")}><Icon name="check" size={14} />Approve</Button>}
          {open && <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={() => onEdit(p)}>Edit</Button>}
          {open && connected && <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={async () => { if (await ask({ title: "Put this post on Google now?", message: "Everyone who sees the profile can read it.", confirmLabel: "Publish now" })) await run("now", () => publishPostAction(p.id), "Done."); }}>{busy === "now" ? "Publishing…" : "Publish now"}</Button>}
          {byHand && (
            <>
              <Button type="button" size="sm" variant="secondary" onClick={() => copyText(postAsText(p), "Text copied.")}><Icon name="copy" size={14} />Copy the text</Button>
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
