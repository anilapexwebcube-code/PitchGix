"use client";
import { useState } from "react";
import { Button, Textarea } from "@/components/ui";
import { Icon } from "@/components/icons";
import { replyProblems } from "@/lib/gmb/reviews/rules";
import { postApproved } from "@/app/(report)/r/review-reply/[token]/actions";
import { ProblemList } from "./shared";

/** The reply from the email, open for a last change, with the button that posts it. */
export function ApproveForm({ token, options, first, reviewer }: { token: string; options: string[]; first: number; reviewer: string }) {
  const [text, setText] = useState(options[first] ?? "");
  const [state, setState] = useState<"" | "busy" | "done">("");
  const [error, setError] = useState("");
  const problems = replyProblems(text, reviewer);
  if (state === "done") return <p role="status" className="mt-5 flex gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"><Icon name="check" size={17} className="mt-0.5 shrink-0" />Sent to Google. It shows under the review once Google has checked it, usually within minutes.</p>;
  return (
    <div className="mt-5">
      {options.length > 1 && <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Choose a reply">{options.map((o, i) => <button key={i} type="button" aria-pressed={text === o} onClick={() => setText(o)} className={`rounded-full border px-3 py-1 text-xs font-medium ${text === o ? "border-transparent bg-btn text-btn-fg" : "border-line bg-surface text-slate-600 hover:border-slate-400"}`}>Reply {i + 1}</button>)}</div>}
      <Textarea value={text} rows={6} onChange={(e) => setText(e.target.value)} disabled={state === "busy"} aria-label="Your reply" className="w-full leading-relaxed" />
      <ProblemList problems={problems} className="mt-2" />
      {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      <Button type="button" className="mt-4 h-11 w-full" disabled={state === "busy" || !problems.ok} onClick={async () => {
        setState("busy"); setError("");
        try { const r = await postApproved(token, text); if (r.ok) setState("done"); else { setError(r.error); setState(""); } } catch { setError("We couldn't reach the server. Check your connection and try again."); setState(""); }
      }}><Icon name="send" size={16} />{state === "busy" ? "Posting…" : "Post this reply on Google"}</Button>
    </div>
  );
}
