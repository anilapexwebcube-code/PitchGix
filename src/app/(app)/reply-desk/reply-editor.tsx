"use client";
import { useRef, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, Input, Textarea, cx } from "@/components/ui";
import { REPLY_VARIABLES, SAMPLE_VALUES, fillReply, normShortcut } from "@/lib/saved-replies";
import { saveSavedReply } from "./actions";

const SUGGESTED = ["Price", "Negotiation", "Payment", "Turnaround", "DA / DR / traffic", "Content rules", "Link policy", "Follow-up", "Not interested"];

type Reply = { id?: string; title: string; category: string; shortcut: string; body: string; visibility: "team" | "personal" };

/** `readOnly`: a teammate's team reply, shown to use or copy; only its creator or an admin can change it. */
export function ReplyEditor({ reply, categories, canChangeVisibility, readOnly = false }: { reply?: Reply; categories: string[]; canChangeVisibility: boolean; readOnly?: boolean }) {
  const [body, setBody] = useState(reply?.body ?? "");
  const [shortcut, setShortcut] = useState(reply?.shortcut ?? "");
  const ref = useRef<HTMLTextAreaElement>(null);
  const preview = fillReply(body, SAMPLE_VALUES, reply?.id ?? "new");
  const known = new Set(REPLY_VARIABLES.map((v) => v.key));
  const unknown = preview.missing.filter((k) => !known.has(k));
  const cats = [...new Set([...categories, ...SUGGESTED])].filter(Boolean);

  function insert(key: string) {
    const el = ref.current;
    const tag = `{{${key}}}`;
    if (!el) { setBody((b) => b + tag); return; }
    const a = el.selectionStart, b = el.selectionEnd;
    const next = body.slice(0, a) + tag + body.slice(b);
    setBody(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + tag.length, a + tag.length); });
  }

  return (
    <ActionForm action={saveSavedReply} className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem]">
      {reply?.id && <input type="hidden" name="id" value={reply.id} />}
      <fieldset disabled={readOnly} className="min-w-0 space-y-6">
        <Card>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Title" className="sm:col-span-2">
              <Input name="title" required maxLength={120} defaultValue={reply?.title} placeholder="e.g. Our guest post price" />
            </Field>
            <Field label="Category" hint="Pick one or type your own.">
              <Input name="category" list="reply-categories" maxLength={60} defaultValue={reply?.category} placeholder="Price" />
              <datalist id="reply-categories">{cats.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="Shortcut" hint={shortcut ? <>Type <b>/{normShortcut(shortcut)}</b> in a reply to use it.</> : "Optional. A short word to type after /."}>
              <Input name="shortcut" maxLength={30} value={shortcut} onChange={(e) => setShortcut(e.target.value)} placeholder="price" />
            </Field>
          </div>
          <Field label="Reply text" className="mt-4">
            <Textarea ref={ref} name="body" required rows={12} value={body} onChange={(e) => setBody(e.target.value)}
              placeholder={"Hi {{first_name|there}},\n\nThanks for getting back. Our price for a guest post on {{deal_website}} is…"} />
          </Field>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {REPLY_VARIABLES.map((v) => (
              <button key={v.key} type="button" onClick={() => insert(v.key)} title={`Inserts {{${v.key}}}`}
                className="rounded-full border border-slate-300 bg-surface px-2.5 py-1 text-xs text-slate-600 hover:border-brand-400 hover:text-brand-700">
                {v.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Add a fallback for empty values: <code>{"{{first_name|there}}"}</code>. A value that is missing and has no fallback shows as <code>[first_name?]</code> in the reply box, so you can fill it before sending.
          </p>
        </Card>
        {readOnly ? (
          <p className="text-sm text-slate-500">Only the person who created this reply, or an admin, can change it. Use Duplicate to make your own copy.</p>
        ) : (
          <div className="flex items-center gap-3">
            <SubmitButton>{reply?.id ? "Save changes" : "Save reply"}</SubmitButton>
          </div>
        )}
      </fieldset>

      <div className="space-y-6">
        <Card title="Who can use it">
          {canChangeVisibility && !readOnly ? (
            <div className="space-y-2 text-sm">
              {([["team", "Whole team", "Everyone sees and uses it. Only you (or an admin) can edit it."], ["personal", "Only me", "Hidden from teammates."]] as const).map(([v, label, d]) => (
                <label key={v} className="flex cursor-pointer gap-2">
                  <input type="radio" name="visibility" value={v} defaultChecked={(reply?.visibility ?? "team") === v} className="mt-1" />
                  <span><span className="font-medium text-slate-800">{label}</span><span className="block text-xs text-slate-500">{d}</span></span>
                </label>
              ))}
            </div>
          ) : (
            <>
              <input type="hidden" name="visibility" value={reply?.visibility ?? "team"} />
              <p className="text-sm text-slate-600">{reply?.visibility === "personal" ? "Only its creator." : "Whole team. Only the person who created it can make it personal."}</p>
            </>
          )}
        </Card>
        <Card title="Preview" description="With sample contact and deal details.">
          <p className={cx("whitespace-pre-wrap text-sm", preview.text ? "text-slate-700" : "text-slate-400")}>{preview.text || "The reply appears here."}</p>
          {unknown.length > 0 && (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Not a built-in variable: {unknown.map((k) => `{{${k}}}`).join(", ")}. It is filled only if the contact has a custom field with that name.
            </p>
          )}
        </Card>
      </div>
    </ActionForm>
  );
}
