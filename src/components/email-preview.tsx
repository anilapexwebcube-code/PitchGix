"use client";
// Live preview of a subject + body for a sample contact, using the same renderer as the worker.
import { useState } from "react";
import { render } from "@/lib/template";
import { contentTips } from "@/lib/content-check";
import { Notice, Select } from "./ui";

export type PreviewSample = { label: string; values: Record<string, string>; seed: string };

export function EmailPreview({ subject, body, samples, threadedSubject, position }: {
  subject: string; body: string; samples: PreviewSample[];
  /** Step position in a campaign: makes spintax pick exactly what the worker will send. */
  position?: number;
  /** For a follow-up with an empty subject: the first email's subject (shown as "Re: …"). */
  threadedSubject?: string;
}) {
  const [i, setI] = useState(0);
  const s = samples[Math.min(i, samples.length - 1)];
  if (!s) return null;
  const threaded = threadedSubject !== undefined && !subject.trim();
  const seed = position === undefined ? s.seed : `${s.seed}:${position}`;
  const subj = render(threaded ? threadedSubject : subject, s.values, { html: false, seed: threaded ? s.seed + ":0" : seed });
  const b = render(body, s.values, { html: true, seed });
  const missing = [...new Set([...subj.missing, ...b.missing])];
  const subjectText = threaded ? (/^re:/i.test(subj.text) ? subj.text : `Re: ${subj.text}`) : subj.text;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Preview</p>
        {samples.length > 1 && (
          <Select value={i} onChange={(e) => setI(Number(e.target.value))} className="h-8 max-w-64 text-xs">
            {samples.map((x, n) => <option key={n} value={n}>{x.label}</option>)}
          </Select>
        )}
      </div>
      {missing.length > 0 && (
        <Notice tone="amber">
          No value for {missing.map((m) => <code key={m} className="mx-0.5">{`{{${m}}}`}</code>)} for this contact. Such contacts are not sent this step
          (marked &quot;failed&quot;) - add a fallback like <code>{`{{${missing[0]}|there}}`}</code>.
        </Notice>
      )}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-2 text-sm">
          <span className="text-slate-500">Subject: </span>
          <span className="font-medium text-slate-900">{subjectText || <em className="text-slate-400">empty</em>}</span>
          {threaded && <span className="ml-2 text-xs text-slate-500">(reply in the same thread)</span>}
        </div>
        <div className="om-email px-4 py-3 text-sm" dangerouslySetInnerHTML={{ __html: b.text || "<p style='color:#94a3b8'>Empty body</p>" }} />
      </div>
      <InboxTips subject={threaded ? "" : subject} body={body} followUp={threaded || (position ?? 0) > 0} />
      <p className="text-xs text-slate-500">Spintax like {"{Hi|Hello}"} picks one option per contact - switch contacts to see the variations. Signature, unsubscribe footer and tracking are added when sending.</p>
    </div>
  );
}

function InboxTips({ subject, body, followUp }: { subject: string; body: string; followUp: boolean }) {
  const tips = contentTips(subject, body, { followUp });
  if (!body.trim()) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
      <p className="mb-1 font-semibold text-slate-700">Inbox tips <span className="font-normal text-slate-500">(common outreach practice, not Google rules)</span></p>
      {tips.length === 0
        ? <p className="text-emerald-700">✓ Short, personal and plain - looks like a one-to-one email.</p>
        : <ul className="space-y-0.5">{tips.map((t) => <li key={t.text} className={t.level === "warn" ? "text-amber-800" : "text-slate-600"}>{t.level === "warn" ? "⚠ " : "• "}{t.text}</li>)}</ul>}
    </div>
  );
}
