"use client";
// Reply templates of one business, with a preview on a real review.
import { useRef, useState } from "react";
import { Button, Card, Field, Input, Textarea, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { useConfirm } from "@/components/confirm";
import { FILL_INS, fillTemplate, firstName, serviceNamed } from "@/lib/gmb/reviews/rules";
import type { TemplateItem } from "@/lib/gmb/reviews/types";
import { deleteTemplateAction, saveTemplateAction } from "@/app/(app)/gmb/reviews/actions";
import type { Fill } from "./review-feed";
import { useRun } from "./shared";

type Edit = { id: string | null; name: string; stars: number[]; text: string };
const BLANK: Edit = { id: null, name: "", stars: [5, 4], text: "Thank you {first_name}! [We are glad the {service} went well. ]Hope to see you again at {business_name}." };

export function Templates({ clientId, name, fill, templates, samples }: { clientId: string; name: string; fill: Fill; templates: TemplateItem[]; samples: { reviewer: string; stars: number; comment: string }[] }) {
  const [edit, setEdit] = useState<Edit | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const { busy, run } = useRun();
  const confirm = useConfirm();
  const sample = edit && (samples.find((s) => edit.stars.includes(s.stars) && s.comment) ?? samples[0] ?? { reviewer: "Asha Verma", stars: 5, comment: "" });

  const insert = (key: string) => {
    if (!edit) return;
    const el = area.current, at = el?.selectionStart ?? edit.text.length, to = el?.selectionEnd ?? at;
    setEdit({ ...edit, text: edit.text.slice(0, at) + key + edit.text.slice(to) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + key.length, at + key.length); });
  };

  return (
    <Card title="Reply templates" description="Your own standard replies, filled in for each review."
      actions={!edit && <Button type="button" size="sm" variant="secondary" onClick={() => setEdit(BLANK)}><Icon name="plus" size={14} />New</Button>}>
      {edit && sample ? (
        <div className="space-y-4">
          <Field label="Name"><Input value={edit.name} maxLength={60} placeholder="Happy customer" onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="w-full" /></Field>
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">For reviews with</p>
            <div className="flex flex-wrap gap-1.5">
              {[5, 4, 3, 2, 1].map((n) => { const on = edit.stars.includes(n); return <button key={n} type="button" aria-pressed={on} onClick={() => setEdit({ ...edit, stars: on ? edit.stars.filter((x) => x !== n) : [...edit.stars, n] })} className={cx("rounded-lg border px-2.5 py-1 text-sm font-medium", on ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-300 bg-surface text-slate-700 hover:border-slate-400")}>{n} ★</button>; })}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="reply-template">Reply</label>
            <Textarea id="reply-template" ref={area} rows={5} maxLength={1500} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} className="w-full leading-relaxed" />
            <div className="mt-2 flex flex-wrap gap-1.5">{FILL_INS.map((f) => <button key={f.key} type="button" onClick={() => insert(f.key)} className="rounded-md border border-line bg-surface-2 px-2 py-1 font-mono text-[0.6875rem] text-slate-700 hover:border-slate-400">+ {f.label}</button>)}</div>
            <p className="mt-2 text-xs leading-5 text-slate-500">A part in [square brackets] is left out when its fill-in is empty: the service is only known when the review names one of the business&apos;s search terms.</p>
          </div>
          <div className="rounded-xl border-l-[3px] border-brand-500 bg-surface-2 px-3.5 py-2.5">
            <p className="text-xs font-semibold text-slate-600">How it reads for {sample.reviewer}</p>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{fillTemplate(edit.text, { first_name: firstName(sample.reviewer), business_name: name, service: serviceNamed(sample.comment, fill.services), city: fill.city }) || "–"}</p>
          </div>
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={!!busy} onClick={async () => { if (await run("save", () => saveTemplateAction(clientId, edit), "Template saved.")) setEdit(null); }}>{busy ? "Saving…" : "Save template"}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
          </div>
        </div>
      ) : templates.length ? (
        <ul className="divide-y divide-line">
          {templates.map((x) => (
            <li key={x.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">{x.name}<span className="text-xs font-normal text-amber-700 dark:text-amber-300">{x.stars.join(", ")} ★</span></p><p className="mt-0.5 line-clamp-2 text-xs leading-5 text-slate-500">{x.text}</p></div>
              <Button type="button" size="sm" variant="secondary" onClick={() => setEdit(x)}>Edit</Button>
              <Button type="button" size="sm" variant="danger" disabled={!!busy} onClick={async () => { if (await confirm({ tone: "danger", title: `Delete “${x.name}”?`, message: "Replies already posted stay as they are.", confirmLabel: "Delete" })) await run("delete", () => deleteTemplateAction(clientId, x.id), "Template deleted."); }}>Delete</Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">No templates yet. Make one for the replies you type again and again.</p>}
    </Card>
  );
}
