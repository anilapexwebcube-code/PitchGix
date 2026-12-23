"use client";
// Posts made from reviews: planned, up on Google, or waiting to be put up by hand.
import { Badge, Button, Card, buttonClass } from "@/components/ui";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import type { PostItem, PostStatus, ReviewBusiness } from "@/lib/gmb/reviews/types";
import { deletePostAction, postDoneAction, retryPostAction } from "@/app/(app)/gmb/reviews/actions";
import { copyText, LocalTime, useRun } from "./shared";

const STATUS: Record<PostStatus, { label: string; tone: "blue" | "green" | "amber" | "red" }> = {
  writing: { label: "Being written", tone: "blue" }, draft: { label: "Draft", tone: "amber" }, scheduled: { label: "Planned", tone: "blue" }, posting: { label: "Going up", tone: "blue" }, posted: { label: "On Google", tone: "green" },
  due: { label: "Put it up now", tone: "amber" }, failed: { label: "Did not go up", tone: "red" },
};

function Post({ post, business }: { post: PostItem; business: ReviewBusiness }) {
  const { busy, run } = useRun();
  const confirm = useConfirm();
  const s = STATUS[post.status], byHand = post.status === "due" || post.status === "failed" || (post.status === "scheduled" && !business.connected);
  return (
    <li className="grid gap-4 rounded-xl border border-line p-3.5 sm:grid-cols-[11rem_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn by our own route */}
      <img src={new URL(post.imageUrl).pathname} alt={`${post.image.stars} stars, “${post.image.quote}”`} width={1200} height={900} loading="lazy" className="w-full rounded-lg border border-line" />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><Badge tone={s.tone}>{s.label}</Badge><LocalTime iso={post.postedAt ?? post.scheduledAt} /></p>
        <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">{post.text}</p>
        {post.error && <p className="mt-2 text-xs text-red-700 dark:text-red-300">{post.error}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {business.connected && (post.status === "failed" || post.status === "due") && <Button type="button" size="sm" disabled={!!busy} onClick={() => run("retry", () => retryPostAction(post.id), "Done.")}>{busy === "retry" ? "Posting…" : "Post it now"}</Button>}
          {byHand && (
            <>
              <Button type="button" size="sm" variant="secondary" onClick={() => copyText(post.text, "Text copied.")}><Icon name="copy" size={14} />Copy the text</Button>
              <a href={new URL(post.imageUrl).pathname} download="review-post.png" className={buttonClass("secondary", "sm")}><Icon name="download" size={14} />Picture</a>
              <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={() => run("done", () => postDoneAction(post.id), "Marked as posted.")}><Icon name="check" size={14} />I posted it</Button>
            </>
          )}
          {post.status !== "posting" && <Button type="button" size="sm" variant="danger" disabled={!!busy} onClick={async () => {
            if (await confirm({ tone: "danger", title: "Delete this post?", message: post.status === "posted" ? "It goes off this list. The post on Google stays; delete it there if you want it gone." : "It will not go up. The review can be used for a new post.", confirmLabel: "Delete" })) await run("delete", () => deletePostAction(post.id), "Post deleted.");
          }}>Delete</Button>}
        </div>
      </div>
    </li>
  );
}

export function Posts({ posts, business }: { posts: PostItem[]; business: ReviewBusiness }) {
  if (!posts.length) return null;
  return (
    <div id="posts" className="scroll-mt-6">
      <Card title="Posts" description="Google posts made from this business's good reviews.">
        <ul className="space-y-3">{posts.map((p) => <Post key={p.id} post={p} business={business} />)}</ul>
      </Card>
    </div>
  );
}
