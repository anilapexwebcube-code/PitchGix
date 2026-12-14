"use client";
// AI help above the reply box: what the client asks, priority, suggested saved replies and a draft.
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Badge, Button, Input, cx } from "@/components/ui";
import type { ReplyAnalysis } from "@/db/schema";
import { INTENT_LABEL, PRIORITY_LABEL, PRIORITY_TONE } from "@/lib/ai-labels";
import type { PickerReply } from "@/lib/saved-replies";
import { aiAnalyze, aiDraft } from "./ai-actions";

export type AiProps = { enabled: boolean; isAdmin: boolean; analysis: ReplyAnalysis | null };
type Draft = { factsUsed: string[]; missing: string[] };

export function AiAssist({ contactId, ai, replies, senderName, onInsert, onDraft }: {
  contactId: string; ai: AiProps; replies: PickerReply[]; senderName: string;
  onInsert: (r: PickerReply) => void; onDraft: (text: string) => void;
}) {
  const [analysis, setAnalysis] = useState(ai.analysis);
  const [error, setError] = useState("");
  const [reading, startReading] = useTransition();
  const [drafting, startDrafting] = useTransition();
  const [instruction, setInstruction] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftError, setDraftError] = useState("");
  const started = useRef(false);

  function read() {
    setError("");
    startReading(async () => {
      const r = await aiAnalyze(contactId);
      if (r.ok) setAnalysis(r.data); else setError(r.error);
    });
  }
  // read the latest reply once, when the conversation is opened and it has not been read yet
  useEffect(() => {
    if (!ai.enabled || ai.analysis || started.current) return;
    started.current = true;
    read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function makeDraft() {
    setDraftError("");
    startDrafting(async () => {
      const r = await aiDraft(contactId, senderName, instruction, analysis?.suggestions.map((s) => s.replyId) ?? []);
      if (!r.ok) { setDraftError(r.error); return; }
      setDraft({ factsUsed: r.data.factsUsed, missing: r.data.missing });
      onDraft(r.data.text);
    });
  }

  if (!ai.enabled) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-500">
        AI help (priority, suggested replies, drafts) is off.{" "}
        {ai.isAdmin ? <Link href="/settings#ai" className="font-medium text-brand-700 hover:underline">Add an OpenAI key in Settings</Link> : "An admin can turn it on in Settings."}
      </p>
    );
  }

  const byId = new Map(replies.map((r) => [r.id, r]));
  const suggestions = (analysis?.suggestions ?? []).filter((s) => byId.has(s.replyId));

  return (
    <section aria-label="AI help" className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/40 p-3.5 dark:border-violet-900/60 dark:bg-violet-950/20">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-300">AI help</span>
        {analysis && <>
          <Badge tone={PRIORITY_TONE[analysis.priority]} dot>{PRIORITY_LABEL[analysis.priority]}</Badge>
          <Badge tone="violet">{INTENT_LABEL[analysis.intent]}</Badge>
        </>}
        <button type="button" onClick={read} disabled={reading} className="ml-auto text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-50">
          {reading ? "Reading the reply…" : analysis ? "Read again" : "Read the reply"}
        </button>
      </div>

      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      {reading && !analysis && <p className="text-sm text-slate-500" role="status">Reading the latest reply…</p>}

      {analysis && (
        <div className="space-y-2 text-sm">
          <p className="text-slate-800">{analysis.summary}</p>
          <p className="text-xs text-slate-500">Why {PRIORITY_LABEL[analysis.priority].toLowerCase()}: {analysis.reason}</p>
          {analysis.questions.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-600">They ask:</p>
              <ul className="list-disc pl-5 text-slate-700">{analysis.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
            </div>
          )}
          <div>
            <p className="text-xs font-medium text-slate-600">Suggested saved replies</p>
            {suggestions.length ? (
              <ul className="mt-1 space-y-1.5">
                {suggestions.map((s) => {
                  const r = byId.get(s.replyId)!;
                  return (
                    <li key={s.replyId} className="flex items-start gap-3 rounded-lg bg-surface px-3 py-2 shadow-sm ring-1 ring-slate-200/70">
                      <span className={cx("mt-0.5 w-11 shrink-0 text-right text-xs font-semibold tabular-nums", s.match >= 70 ? "text-emerald-700" : s.match >= 40 ? "text-amber-700" : "text-slate-500")}>{s.match}%</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-slate-900">{r.title}</span>
                        <span className="block text-xs text-slate-500">{s.reason}</span>
                      </span>
                      <Button type="button" size="sm" variant="secondary" onClick={() => onInsert(r)}>Insert</Button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">
                {replies.length ? "None of your saved replies fits this message." : "No saved replies yet."}{" "}
                <Link href="/reply-desk/new" className="font-medium text-brand-700 hover:underline">Create one</Link>
              </p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-violet-200/70 pt-3 dark:border-violet-900/50">
        <Input value={instruction} onChange={(e) => setInstruction(e.target.value)} maxLength={500} className="min-w-48 flex-1"
          placeholder="Optional: how to answer, e.g. offer 10% off, ask for their DA" aria-label="Instruction for the AI draft"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!drafting) makeDraft(); } }} />
        <Button type="button" size="sm" onClick={makeDraft} disabled={drafting}>{drafting ? "Drafting…" : "Draft reply with AI"}</Button>
      </div>
      {draftError && <p role="alert" className="text-xs text-red-700">{draftError}</p>}
      {draft && (
        <div className="space-y-1 text-xs text-slate-600">
          {draft.missing.length > 0 && <p className="text-amber-800">Not in Team Knowledge, so left as gaps: {draft.missing.join(", ")}. <Link href="/reply-desk/knowledge" className="font-medium underline">Add these facts</Link> to fill them next time.</p>}
          {draft.factsUsed.length > 0 && <p>Facts used: {draft.factsUsed.join(" · ")}</p>}
          <p className="text-slate-400">AI draft: read it before sending. Nothing is sent until you press Send.</p>
        </div>
      )}
    </section>
  );
}
