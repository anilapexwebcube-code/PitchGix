"use client";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { RichEditor, type VariableOption } from "@/components/rich-editor";
import { EmailPreview, type PreviewSample } from "@/components/email-preview";
import { Card, Field, Input } from "@/components/ui";
import { saveTemplate } from "./actions";

export function TemplateEditor({ tpl, variables, samples }: {
  tpl?: { id: string; name: string; subject: string; bodyHtml: string };
  variables: VariableOption[]; samples: PreviewSample[];
}) {
  const [subject, setSubject] = useState(tpl?.subject ?? "");
  const [body, setBody] = useState(tpl?.bodyHtml ?? "");
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <ActionForm action={saveTemplate} className="space-y-4">
        {tpl?.id && <input type="hidden" name="id" value={tpl.id} />}
        <Card>
          <div className="space-y-4">
            <Field label="Template name" hint="Only your team sees this."><Input name="name" required defaultValue={tpl?.name} placeholder="e.g. Guest post pitch - tech" /></Field>
            <Field label="Subject" hint="Variables and spintax work here too, e.g. {Quick question|Guest post idea} for {{domain}}">
              <Input name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
            </Field>
            <Field label="Body">
              <RichEditor name="bodyHtml" defaultValue={tpl?.bodyHtml ?? ""} variables={variables} onChange={setBody} minHeight={280} />
            </Field>
            <SubmitButton>{tpl?.id ? "Save template" : "Create template"}</SubmitButton>
          </div>
        </Card>
      </ActionForm>
      <Card><EmailPreview subject={subject} body={body} samples={samples} /></Card>
    </div>
  );
}
