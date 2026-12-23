"use client";
// Ask box: paste a client message from any channel, get the best saved replies and a ready answer to copy.
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import type { AskChannel, AskResult } from "@/db/schema";
import { MISSING_RE, fillReply, type PickerReply } from "@/lib/saved-replies";
import { Badge, Button, Card, Field, Input, Textarea, cx, fmtDate } from "@/components/ui";
import { toast } from "@/components/toast";
import { askQuestion, countCopy, rateAnswer, saveAnswer } from "./actions";

export type PastAsk = {
  id: string; at: string; channel: AskChannel; clientName: string; message: string; answer: string; result: AskResult | null; helpful: boolean | null;
};

const CHANNELS: { key: AskChannel; label: string }[] = [
  { key: "whatsapp", label: "WhatsApp" }, { key: "linkedin", label: "LinkedIn" }, { key: "email", label: "Email" }, { key: "other", label: "Other" },
];
const channelLabel = (c: AskChannel) => CHANNELS.find((x) => x.key === c)?.label ?? c;

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copied. Paste it into the chat.");
  } catch {
    toast.error("Could not copy. Select the text and copy it yourself.");
  }
}

export function AskBox({ replies, aiOn, senderName, past }: { replies: PickerReply[]; aiOn: boolean; senderName: string; past: PastAsk[] }) {
  const [message, setMessage] = useState("");
  const [channel, setChannel] = useState<AskChannel>("whatsapp");
  const [clientName, setClientName] = useState("");
  const [instruction, setInstruction] = useState("");
  const [current, setCurrent] = useState<PastAsk | null>(null);
  const [answer, setAnswer] = useState("");
  const [history, setHistory] = useState(past);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [saving, startSaving] = useTransition();
  const [savedId, setSavedId] = useState<string | null>(null);

  const byId = useMemo(() => new Map(replies.map((r) => [r.id, r])), [replies]);
  const values = useMemo(() => {
    const name = (current?.clientName ?? clientName).trim();
    const [first = "", ...rest] = name.split(/\s+/);
    const sender = senderName.trim();
    return {
      first_name: first, last_name: rest.join(" "), full_name: name,
      sender_name: sender, sender_first_name: sender.split(/\s+/)[0] || "",
    } as Record<string, string>;
  }, [current, clientName, senderName]);
  const gaps = [...new Set([...answer.matchAll(MISSING_RE)].map((m) => m[0]))];

  function show(a: PastAsk) {
    setCurrent(a);
    setAnswer(a.answer);
    setSavedId(null);
    setError("");
  }

  function ask() {
    setError("");
    start(async () => {
      const r = await askQuestion({ message, channel, clientName, instruction });
      if (!r.ok) { setError(r.error); return; }
      const a: PastAsk = { id: r.data.id, at: new Date().toISOString(), channel, clientName, message, answer: r.data.answer, result: r.data.result, helpful: null };
      setHistory((h) => [a, ...h].slice(0, 15));
      show(a);
    });
  }

  function rate(helpful: boolean) {
    if (!current) return;
    const id = current.id;
    setCurrent({ ...current, helpful });
    setHistory((h) => h.map((x) => (x.id === id ? { ...x, helpful } : x)));
    void rateAnswer(id, helpful).then((r) => { if (!r.ok) toast.error(r.error); });
  }

  function save() {
    startSaving(async () => {
      const r = await saveAnswer(answer);
      if (r.ok) setSavedId(r.data.id); else toast.error(r.error);
    });
  }

  const res = current?.result;
  const suggestions = (res?.suggestions ?? []).filter((s) => byId.has(s.replyId));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-6">
        <Card title="Client's message" description="Paste a question from WhatsApp, LinkedIn, a call note or any other tool.">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (!pending) ask(); }}>
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={6} maxLength={20_000} required
              placeholder="e.g. Hi, what do you charge for a guest post on a DA 50 tech site? Is the link dofollow and how fast can you publish?"
              aria-label="Client's message"
              onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!pending) ask(); } }} />
            <div className="flex flex-wrap items-end gap-3">
              <div role="radiogroup" aria-label="Channel" className="flex flex-wrap gap-1.5">
                {CHANNELS.map((c) => (
                  <button key={c.key} type="button" role="radio" aria-checked={channel === c.key} onClick={() => setChannel(c.key)}
                    className={cx("h-8 rounded-full border px-3 text-[0.8125rem] font-medium",
                      channel === c.key ? "border-ink bg-ink text-ink-fg" : "border-slate-300 bg-surface text-slate-600 hover:border-slate-400")}>
                    {c.label}
                  </button>
                ))}
              </div>
              <Field label="Client name (optional)" className="w-48"><Input value={clientName} onChange={(e) => setClientName(e.target.value)} maxLength={100} placeholder="Rahul" /></Field>
            </div>
            {aiOn && (
              <Input value={instruction} onChange={(e) => setInstruction(e.target.value)} maxLength={500}
                placeholder="Optional: how to answer, e.g. offer a 2-post package" aria-label="Instruction for the AI answer" />
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={pending || message.trim().length < 3}>{pending ? "Finding…" : "Find the best reply"}</Button>
              <span className="text-xs text-slate-400">Ctrl + Enter</span>
              {!aiOn && <span className="text-xs text-amber-700">AI is off, so this matches saved replies by keywords only.</span>}
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          </form>
        </Card>

        {current && (
          <>
            {res?.ai && (res.summary || res.questions.length > 0) && (
              <Card title="What they want">
                <p className="text-sm text-slate-800">{res.summary}</p>
                {res.questions.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm text-slate-700">{res.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>}
              </Card>
            )}

            {res?.ai && (
              <Card title="Answer" description={`Written for ${channelLabel(current.channel)}. Facts come only from Knowledge. Edit it, then copy.`}
                actions={<Button type="button" size="sm" onClick={() => copy(answer)} disabled={!answer.trim()}>Copy answer</Button>}>
                <Textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={Math.min(14, Math.max(5, answer.split("\n").length + 1))} aria-label="Answer" />
                {gaps.length > 0 && (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Replace {gaps.join(", ")} before sending: Knowledge has no fact for {gaps.length === 1 ? "it" : "them"}.{" "}
                    <Link href="/reply-desk/knowledge" className="font-medium underline">Add the fact</Link> so next time it is filled in.
                  </p>
                )}
                {res.factsUsed.length > 0 && <p className="mt-2 text-xs text-slate-500">Facts used: {res.factsUsed.join(" · ")}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-xs text-slate-600">
                  <span className="flex items-center gap-1.5">Did this help?
                    <button type="button" onClick={() => rate(true)} aria-pressed={current.helpful === true}
                      className={cx("rounded-full border px-2.5 py-0.5 font-medium", current.helpful === true ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-300 hover:bg-slate-50")}>Yes</button>
                    <button type="button" onClick={() => rate(false)} aria-pressed={current.helpful === false}
                      className={cx("rounded-full border px-2.5 py-0.5 font-medium", current.helpful === false ? "border-red-500 bg-red-50 text-red-700" : "border-slate-300 hover:bg-slate-50")}>No</button>
                  </span>
                  {savedId
                    ? <span>Saved as a personal saved reply. <Link href={`/reply-desk/${savedId}`} className="font-medium text-brand-700 hover:underline">Review it</Link></span>
                    : <button type="button" onClick={save} disabled={saving || !answer.trim()} className="font-medium text-brand-700 hover:underline disabled:opacity-50">
                        {saving ? "Saving…" : "Save this answer as a saved reply"}
                      </button>}
                </div>
              </Card>
            )}

            <Card title="Best saved replies" description={res?.ai ? "Ranked by the AI; % is how well each one answers the message." : "Saved replies that share the most words with the message."}>
              {suggestions.length ? (
                <ul className="space-y-3">
                  {suggestions.map((s) => {
                    const r = byId.get(s.replyId)!;
                    const text = fillReply(r.body, values, current.id).text;
                    return (
                      <li key={s.replyId} className="rounded-xl border border-line p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {s.match >= 0 && <span className={cx("text-sm font-semibold tabular-nums", s.match >= 70 ? "text-emerald-700" : s.match >= 40 ? "text-amber-700" : "text-slate-500")}>{s.match}%</span>}
                          <Link href={`/reply-desk/${r.id}`} className="text-sm font-medium text-slate-900 hover:text-brand-700">{r.title}</Link>
                          {r.category && <Badge tone="blue">{r.category}</Badge>}
                          <Button type="button" size="sm" variant="secondary" className="ml-auto" onClick={() => { void copy(text); void countCopy(r.id); }}>Copy</Button>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">{s.reason}</p>
                        <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{text}</p>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">
                  {replies.length ? "None of your saved replies fits this message." : "No saved replies yet."}{" "}
                  <Link href="/reply-desk/new" className="font-medium text-brand-700 hover:underline">Create one</Link>
                </p>
              )}
            </Card>
          </>
        )}
      </div>

      <Card title="Your recent questions" description="Saved for 90 days so you can reuse answers.">
        {history.length ? (
          <ul className="-mx-2 space-y-1">
            {history.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => show(h)}
                  className={cx("w-full rounded-lg px-2 py-2 text-left hover:bg-slate-50", current?.id === h.id && "bg-brand-50")}>
                  <span className="flex items-center gap-2 text-[0.6875rem] text-slate-400">
                    <span>{channelLabel(h.channel)}</span>{h.clientName && <span>· {h.clientName}</span>}
                    <span className="ml-auto tabular-nums">{fmtDate(new Date(h.at))}</span>
                  </span>
                  <span className="line-clamp-2 text-sm text-slate-700">{h.message}</span>
                  {h.helpful !== null && <span className={cx("text-[0.6875rem]", h.helpful ? "text-emerald-700" : "text-red-600")}>{h.helpful ? "Helped" : "Did not help"}</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-500">Nothing yet. Questions you ask here show up in this list.</p>}
      </Card>
    </div>
  );
}
