"use client";
// The posts Google shows for a connected profile, whoever made them.
import { useState } from "react";
import { Badge, Button, Card, buttonClass, cx } from "@/components/ui";
import { ShimmerText } from "@/components/premium";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { useRun } from "@/components/gmb/reviews/shared";
import { showTime } from "@/lib/gmb/posts/rules";
import type { GooglePost } from "@/lib/gmb/posts/types";
import { deleteGooglePostAction } from "@/app/(app)/gmb/posts/actions";

const STATE = { live: ["Live", "green"], scheduled: ["Planned on Google", "blue"], checking: ["Google is checking it", "amber"], rejected: ["Not approved by Google", "red"], other: ["Unknown", "gray"] } as const;
const FIRST = 6;

export function GooglePosts({ clientId, posts, error, tz, onGone, onReload }: { clientId: string; posts: GooglePost[] | null; error: string; tz: string; onGone: (name: string) => void; onReload: () => void }) {
  const [all, setAll] = useState(false);
  const [long, setLong] = useState("");
  const { busy, run } = useRun();
  const ask = useConfirm();
  return (
    <Card padded={!posts?.length} title="Posts on Google" description={posts?.length ? `${posts.filter((p) => p.state === "live").length} live, ${posts.length} in all` : "What people see on the profile now"} actions={<Button type="button" size="sm" variant="secondary" disabled={!posts && !error} onClick={onReload}><Icon name="refresh" size={14} />Reload</Button>}>
      {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p> : !posts ? <p role="status" className="py-4 text-center text-sm"><ShimmerText>Reading the posts from Google…</ShimmerText></p> : !posts.length ? <p className="text-sm text-slate-500">No posts on this profile yet.</p> : (
        <>
          <ul className="grid gap-3 p-4 md:grid-cols-2">
            {(all ? posts : posts.slice(0, FIRST)).map((p) => (
              <li key={p.name} className="flex gap-3.5 rounded-xl border border-line p-3.5">
                {/* eslint-disable-next-line @next/next/no-img-element -- Google's own picture address */}
                {p.photo && <img src={p.photo} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-20 shrink-0 rounded-lg border border-line object-cover" />}
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500"><Badge tone={STATE[p.state][1]} dot>{STATE[p.state][0]}</Badge>{p.type !== "Update" && <span className="font-medium text-slate-700">{p.type}</span>}{p.at && <span>{showTime(p.at, tz)}</span>}</p>
                  {p.title && <p className="mt-1.5 text-sm font-semibold text-slate-900">{p.title}</p>}
                  {p.when && <p className="mt-0.5 text-xs font-medium text-slate-600">{p.when}</p>}
                  <p className={cx("mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]", long !== p.name && "line-clamp-3")}>{p.text}</p>
                  {p.text.length > 150 && <Button type="button" size="sm" variant="ghost" onClick={() => setLong(long === p.name ? "" : p.name)} className="mt-2 h-7 self-start px-2.5">{long === p.name ? "Show less" : "Read all of it"}</Button>}
                  {(p.coupon || p.terms) && <p className="mt-1.5 text-xs leading-5 text-slate-500">{[p.coupon && `Code: ${p.coupon}`, p.terms].filter(Boolean).join(". ")}</p>}
                  {p.button && <p className="mt-1.5 truncate text-xs text-slate-500">Button: {p.buttonUrl ? <a href={p.buttonUrl} target="_blank" rel="noreferrer" className="text-brand-700 underline">{p.button}</a> : p.button}</p>}
                  <div className="mt-auto flex flex-wrap gap-2 pt-3">
                    {p.url && <a href={p.url} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}><Icon name="external" size={13} />View</a>}
                    <Button type="button" size="sm" variant="danger" disabled={!!busy} onClick={async () => {
                      if (await ask({ tone: "danger", title: "Delete this post from Google?", message: "Nobody can see it any more, and it cannot be brought back.", confirmLabel: "Delete from Google" }) && (await run(p.name, () => deleteGooglePostAction(clientId, p.name), "Deleted from Google."))) onGone(p.name);
                    }}>{busy === p.name ? "Deleting…" : "Delete"}</Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {posts.length > FIRST && <p className="border-t border-line px-4 py-3"><Button type="button" size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${posts.length}`}</Button></p>}
        </>
      )}
    </Card>
  );
}
