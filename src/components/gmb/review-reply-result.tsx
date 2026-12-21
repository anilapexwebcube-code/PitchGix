"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, Textarea } from "@/components/ui";
import { Icon } from "@/components/icons";
import {
  checkReply,
  GOOGLE_REPLY_LIMIT,
  RISK_FLAGS,
  SENTIMENTS,
  type ReviewAnalysis,
} from "@/lib/gmb/review-response";

function PointList({ title, items, empty, tone }: { title: string; items: string[]; empty: string; tone: "red" | "green" }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface-2 p-3.5">
      <p className={`text-xs font-semibold uppercase tracking-wide ${tone === "red" ? "text-red-700" : "text-emerald-700"}`}>{title}</p>
      {items.length
        ? (
          <ul className="mt-2 space-y-1.5">
            {items.map((item) => (
              <li key={item} className="flex gap-2 text-sm leading-5 text-slate-700">
                <span className={`mt-2 size-1.5 shrink-0 rounded-full ${tone === "red" ? "bg-red-500" : "bg-emerald-500"}`} aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        )
        : <p className="mt-2 text-sm text-slate-500">{empty}</p>}
    </div>
  );
}

export function ReviewAnalysisCard({ analysis }: { analysis: ReviewAnalysis }) {
  const sentiment = SENTIMENTS[analysis.sentiment];
  return (
    <Card title="What the review says" description="Read before the reply was written, so nothing the customer raised is missed.">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={sentiment.tone} dot>{sentiment.label}</Badge>
          {analysis.feelings.map((feeling) => <Badge key={feeling}>reads as {feeling}</Badge>)}
        </div>
        {analysis.summary && <p className="text-sm leading-6 text-slate-700">{analysis.summary}</p>}

        {analysis.riskFlags.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900" role="alert">
            <p className="flex items-center gap-2 text-sm font-semibold"><Icon name="alert" size={16} />Handle with care</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {analysis.riskFlags.map((flag) => (
                <li key={flag} className="rounded-full border border-amber-300 bg-white/70 px-2.5 py-0.5 text-xs font-medium dark:bg-transparent">{RISK_FLAGS[flag]}</li>
              ))}
            </ul>
            {analysis.riskAdvice && <p className="mt-2 text-sm leading-6">{analysis.riskAdvice}</p>}
          </div>
        )}

        <div className="@container"><div className="grid gap-3 @md:grid-cols-2">
          <PointList title="Went wrong" items={analysis.complaints} empty="No complaints." tone="red" />
          <PointList title="They liked" items={analysis.positives} empty="Nothing specific was praised." tone="green" />
        </div></div>
      </div>
    </Card>
  );
}

/** The drafted reply, with Copy, Edit and Regenerate, and checks that rerun as it is edited. */
export function ReplyEditor({ reply, author, regenerating, onRegenerate, googleUrl }: {
  reply: string;
  author: string;
  regenerating: boolean;
  onRegenerate: (current: string) => void;
  googleUrl: string;
}) {
  const [draft, setDraft] = useState(reply);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);

  // The parent gives each new AI reply a new key, so a fresh reply starts a fresh editor.
  useEffect(() => {
    if (editing) editor.current?.focus();
  }, [editing]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2_500);
    return () => clearTimeout(timer);
  }, [copied]);

  const checks = useMemo(() => checkReply(draft, author), [draft, author]);
  const edited = draft !== reply;

  async function copy() {
    try {
      await navigator.clipboard.writeText(draft.trim());
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <Card title="Your reply" description="A draft to check and adjust before you post it on Google.">
      <div className="space-y-3">
        {editing
          ? (
            <Textarea ref={editor} value={draft} onChange={(event) => setDraft(event.target.value)} rows={7}
              aria-label="Edit the reply" className="w-full text-[15px] leading-7" />
          )
          : (
            <div className="whitespace-pre-line break-words rounded-xl border border-brand-200 bg-brand-50/50 px-4 py-3.5 text-[15px] leading-7 text-slate-800" aria-live="polite">
              {draft}
            </div>
          )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className={draft.trim().length > GOOGLE_REPLY_LIMIT ? "font-semibold text-red-700" : ""}>
            {draft.trim().length.toLocaleString()} / {GOOGLE_REPLY_LIMIT.toLocaleString()} characters
            {edited && " · edited"}
          </span>
          {copied === "ok" && <span className="font-medium text-emerald-700" role="status">Copied to your clipboard</span>}
          {copied === "failed" && <span className="font-medium text-red-700" role="status">Your browser blocked copying. Select the text and copy it.</span>}
        </div>

        {checks.length > 0 && (
          <ul className="space-y-1.5">
            {checks.map((check) => (
              <li key={check.message} className={`flex gap-2 rounded-lg px-3 py-2 text-sm ${check.level === "warning" ? "bg-amber-50 text-amber-900" : "bg-sky-50 text-sky-900"}`}>
                <Icon name="alert" size={15} className="mt-0.5 shrink-0" />{check.message}
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={copy} className="gap-1.5" disabled={!draft.trim()}>
            <Icon name={copied === "ok" ? "check" : "copy"} size={15} />Copy reply
          </Button>
          <Button type="button" variant="secondary" onClick={() => setEditing(!editing)} className="gap-1.5" aria-pressed={editing}>
            <Icon name={editing ? "check" : "templates"} size={15} />{editing ? "Done editing" : "Edit"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => onRegenerate(draft)} disabled={regenerating} className="gap-1.5">
            {regenerating
              ? <span className="size-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
              : <Icon name="refresh" size={15} />}
            {regenerating ? "Writing…" : "Regenerate"}
          </Button>
          {edited && (
            <Button type="button" variant="ghost" onClick={() => setDraft(reply)} className="gap-1.5">Undo edits</Button>
          )}
          {googleUrl && (
            <a href={googleUrl} target="_blank" rel="noopener noreferrer"
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">
              Open the review on Google
            </a>
          )}
        </div>
        <p className="text-xs leading-5 text-slate-500">
          Regenerate writes a different version with the tone and details above. To post, open the review on Google while signed in to the Business Profile, choose Reply, and paste.
        </p>
      </div>
    </Card>
  );
}
