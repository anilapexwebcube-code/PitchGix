"use client";
import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { useConfirm } from "@/components/confirm";
import { RichEditor, type VariableOption } from "@/components/rich-editor";
import { EmailPreview, type PreviewSample } from "@/components/email-preview";
import { Button, Card, Field, Input, Select, cx } from "@/components/ui";
import { saveSequence, sendStepTest } from "./actions";
import { Icon } from "@/components/icons";

type Step = { uid: string; delayDays: number; delayHours: number; subject: string; bodyHtml: string };
type Tpl = { id: string; name: string; subject: string; bodyHtml: string };
let n = 0;
const uid = () => `s${Date.now().toString(36)}${n++}`;

export function SequenceEditor({ campaignId, initial, variables, samples, templates, mailboxes, testContacts, defaultTo }: {
  campaignId: string;
  initial: { delayMinutes: number; subject: string; bodyHtml: string }[];
  variables: VariableOption[]; samples: PreviewSample[]; templates: Tpl[];
  mailboxes: { id: string; email: string }[]; testContacts: { id: string; email: string }[]; defaultTo: string;
}) {
  const start = useMemo<Step[]>(() => initial.map((s) => ({
    uid: uid(), delayDays: Math.floor(s.delayMinutes / 1440), delayHours: Math.floor((s.delayMinutes % 1440) / 60), subject: s.subject, bodyHtml: s.bodyHtml,
  })), [initial]);
  const ask = useConfirm();
  const [steps, setSteps] = useState<Step[]>(start);
  const [active, setActive] = useState(0);
  const [dirty, setDirty] = useState(false);
  const upd = (i: number, v: Partial<Step>) => { setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...v } : x))); setDirty(true); };
  // the editor keeps its first onChange, so body updates go by the step's stable uid, not its index
  const setBody = (id: string, html: string) => setSteps((s) => {
    const x = s.find((y) => y.uid === id);
    if (!x || x.bodyHtml === html) return s;
    setDirty(true);
    return s.map((y) => (y.uid === id ? { ...y, bodyHtml: html } : y));
  });
  const json = JSON.stringify(steps.map((s) => ({ delayMinutes: s.delayDays * 1440 + s.delayHours * 60, subject: s.subject, bodyHtml: s.bodyHtml })));
  const cur = steps[Math.min(active, steps.length - 1)];

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
      <div className="space-y-4 xl:col-span-3">
        {steps.map((s, i) => (
          <div key={s.uid}>
            {i > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2 pl-4 text-sm text-slate-600">
                <Icon name="sortDown" size={15} className="text-slate-400" /> If no reply, wait
                <span className="inline-block w-20"><Input type="number" min={0} max={365} value={s.delayDays} onChange={(e) => upd(i, { delayDays: Math.max(0, Number(e.target.value) || 0) })} className="h-8" aria-label="Days" /></span> days
                <span className="inline-block w-20"><Input type="number" min={0} max={23} value={s.delayHours} onChange={(e) => upd(i, { delayHours: Math.min(23, Math.max(0, Number(e.target.value) || 0)) })} className="h-8" aria-label="Hours" /></span> hours
                {s.delayDays === 0 && s.delayHours === 0 && <span className="text-xs text-amber-700">- sends right after the previous email</span>}
              </div>
            )}
            <Card className={cx(active === i && "ring-2 ring-brand-200")}>
              <div onFocusCapture={() => setActive(i)} onClick={() => setActive(i)} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{i === 0 ? "Email 1" : `Follow-up ${i}`}</p>
                  <div className="flex items-center gap-2">
                    {templates.length > 0 && (
                      <Select className="h-8 w-48 text-xs" value="" onChange={(e) => {
                        const tpl = templates.find((x) => x.id === e.target.value);
                        if (!tpl) return;
                        const load = () => upd(i, { subject: i === 0 || s.subject ? tpl.subject : "", bodyHtml: tpl.bodyHtml, uid: uid() });
                        if (!s.bodyHtml.trim()) return load();
                        void ask({ title: "Replace this email?", message: `The subject and body of this step will be replaced with the template "${tpl.name}".`, confirmLabel: "Replace", tone: "danger" })
                          .then((ok) => { if (ok) load(); });
                      }}>
                        <option value="">Load a template…</option>
                        {templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                      </Select>
                    )}
                    {i > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => { setSteps(steps.filter((_, j) => j !== i)); setActive(Math.max(0, i - 1)); setDirty(true); }}>Remove</Button>}
                  </div>
                </div>
                <Field label="Subject" hint={i > 0 ? "Leave empty to send as a reply in the same thread (Re: first subject) - usually best for follow-ups." : undefined}>
                  <Input value={s.subject} onChange={(e) => upd(i, { subject: e.target.value })} placeholder={i > 0 ? "(empty = reply in the same thread)" : "e.g. {Guest post|Collaboration} idea for {{domain}}"} />
                </Field>
                <RichEditor key={s.uid} name={`_body_${i}`} defaultValue={s.bodyHtml} variables={variables} minHeight={i === 0 ? 220 : 140}
                  onChange={(h) => setBody(s.uid, h)} />
              </div>
            </Card>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          {steps.length < 20 && (
            <Button type="button" variant="secondary" onClick={() => {
              setSteps([...steps, { uid: uid(), delayDays: 3, delayHours: 0, subject: "", bodyHtml: "<p>Hi {{first_name|there}}, just checking if you saw my note below?</p><p>{{sender_first_name}}</p>" }]);
              setActive(steps.length); setDirty(true);
            }}>+ Add follow-up</Button>
          )}
          <ActionForm action={saveSequence} className="flex items-center gap-3" onSuccess={() => setDirty(false)}>
            <input type="hidden" name="id" value={campaignId} />
            <input type="hidden" name="steps" value={json} />
            <SubmitButton>Save sequence</SubmitButton>
          </ActionForm>
          {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
        </div>
        <p className="text-xs text-slate-500">
          Follow-ups go only to contacts who have not replied (when &quot;stop on reply&quot; is on) and always from the same mailbox, in the same thread.
          A changed wait time applies to contacts whose previous email has not been sent yet.
        </p>
      </div>

      <div className="space-y-4 xl:col-span-2">
        <div className="space-y-4 xl:sticky xl:top-4">
          <Card title={cur ? (active === 0 ? "Email 1" : `Follow-up ${active}`) : "Preview"}>
            {cur && <EmailPreview key={cur.uid} subject={cur.subject} body={cur.bodyHtml} samples={samples} position={active}
              threadedSubject={active > 0 ? steps[0]?.subject ?? "" : undefined} />}
          </Card>
          <Card title="Send a test of this step" description={dirty ? "Save the sequence first - tests use the saved version." : "Rendered for the chosen contact (or sample data). No tracking, nothing is recorded."}>
            {mailboxes.length === 0 ? <p className="text-sm text-slate-500">Pick a mailbox in the Settings tab first.</p> : (
              <ActionForm action={sendStepTest} className="space-y-3">
                <input type="hidden" name="id" value={campaignId} />
                <input type="hidden" name="position" value={active} />
                <Field label="Send to"><Input name="to" type="email" required defaultValue={defaultTo} /></Field>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="From"><Select name="mailboxId">{mailboxes.map((m) => <option key={m.id} value={m.id}>{m.email}</option>)}</Select></Field>
                  <Field label="Fill variables with">
                    <Select name="contactId"><option value="">Sample data</option>{testContacts.map((c) => <option key={c.id} value={c.id}>{c.email}</option>)}</Select>
                  </Field>
                </div>
                <SubmitButton variant="secondary" pendingText="Sending…">Send test</SubmitButton>
              </ActionForm>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
