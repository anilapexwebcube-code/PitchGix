"use client";
// Replies that wait for a person: read, change, then post (or copy to Google).
import { useState } from "react";
import { Badge, Button, Card, Textarea, buttonClass } from "@/components/ui";
import { ShimmerText } from "@/components/premium";
import { Icon } from "@/components/icons";
import { Avatar, Stars } from "@/components/gmb/review-finder";
import { replyProblems } from "@/lib/gmb/reviews/rules";
import type { DraftItem } from "@/lib/gmb/reviews/types";
import { approveAction, discardAction, draftAction, markAction } from "@/app/(app)/gmb/reviews/actions";
import { copyText, ProblemList, reviewDay, useRun } from "./shared";

function Draft({ d }: { d: DraftItem }) {
  const [text, setText] = useState(d.options[0] ?? "");
  const { busy, run } = useRun();
  const problems = replyProblems(text, d.reviewer);
  return (
    <li className="rounded-xl border border-line p-4">
      <div className="flex gap-3">
        <Avatar name={d.reviewer} size={34} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"><span className="font-semibold text-slate-900">{d.reviewer}</span><Stars rating={d.stars || null} size={13} /><span className="ml-auto text-xs text-slate-500">{reviewDay(d.at, true)}</span></p>
          <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-600">{d.comment || "Rating only, no written comment."}</p>
          {d.reason && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">{d.reason}</p>}
          {d.error && <p className="mt-1 text-xs text-red-700 dark:text-red-300">{d.error}</p>}
          {d.options.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Choose a reply">
              {d.options.map((o, i) => <button key={i} type="button" aria-pressed={text === o} onClick={() => setText(o)} className={`rounded-full border px-3 py-1 text-xs font-medium ${text === o ? "border-transparent bg-btn text-btn-fg" : "border-line bg-surface text-slate-600 hover:border-slate-400"}`}>Reply {i + 1}</button>)}
            </div>
          )}
          <Textarea value={text} rows={3} onChange={(e) => setText(e.target.value)} disabled={!!busy} aria-label={`Reply to ${d.reviewer}`} className="mt-3 w-full leading-relaxed" />
          {text.trim() && <ProblemList problems={problems} className="mt-2" />}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {d.business.connected ? <Button type="button" size="sm" disabled={!!busy || !problems.ok} onClick={() => run("post", () => approveAction(d.id, text), "Sent to Google. It shows there once Google has checked it.")}><Icon name="send" size={14} />{busy === "post" ? "Posting…" : "Post on Google"}</Button> : (
              <>
                <Button type="button" size="sm" disabled={!!busy || !problems.ok} onClick={() => copyText(text.trim(), "Reply copied. Paste it under the review on Google.")}><Icon name="copy" size={14} />Copy</Button>
                {d.business.googleUrl && <a href={d.business.googleUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}><Icon name="external" size={14} />Open on Google</a>}
                <Button type="button" size="sm" variant="secondary" disabled={!!busy || !problems.ok} onClick={() => run("mark", () => markAction(d.reviewId, text), "Marked as replied.")}><Icon name="check" size={14} />Mark as replied</Button>
              </>
            )}
            <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={async () => { const r = await run("write", () => draftAction(d.reviewId, text)); if (r) setText(r.text); }}><Icon name="sparkle" size={14} />Write again</Button>
            <Button type="button" size="sm" variant="danger" disabled={!!busy} onClick={() => run("discard", () => discardAction(d.id), "Reply thrown away. The review stays in Needs reply.")}>Discard</Button>
            {busy === "write" && <span role="status" className="text-xs"><ShimmerText>Writing…</ShimmerText></span>}
          </div>
        </div>
      </div>
    </li>
  );
}

export function Queue({ drafts }: { drafts: DraftItem[] }) {
  if (!drafts.length) return null;
  return (
    <div id="queue" className="scroll-mt-6">
      <Card title={<span className="flex items-center gap-2">Waiting for you <Badge tone="amber">{drafts.length}</Badge></span>} description="Written replies that need your OK. Nothing goes on Google until you say so.">
        <ul className="space-y-3">{drafts.map((d) => <Draft key={d.id} d={d} />)}</ul>
      </Card>
    </div>
  );
}
