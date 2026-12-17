"use client";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { saveContact } from "./actions";

type C = {
  id?: string; email: string; firstName: string; lastName: string; domain: string; website: string; company: string;
  contactPage: string; phone: string; notes: string; tags: string[]; custom: Record<string, string>;
};

export function ContactForm({ c, lists }: { c?: C; lists?: { id: string; name: string }[] }) {
  const [custom, setCustom] = useState<[string, string][]>(Object.entries(c?.custom || {}));
  return (
    <ActionForm action={saveContact} className="space-y-4">
      {c?.id && <input type="hidden" name="id" value={c.id} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Email"><Input name="email" type="email" required defaultValue={c?.email} /></Field>
        <Field label="Company / site name"><Input name="company" defaultValue={c?.company} /></Field>
        <Field label="First name"><Input name="firstName" defaultValue={c?.firstName} /></Field>
        <Field label="Last name"><Input name="lastName" defaultValue={c?.lastName} /></Field>
        <Field label="Domain" hint="Empty = taken from the email."><Input name="domain" defaultValue={c?.domain} /></Field>
        <Field label="Website"><Input name="website" defaultValue={c?.website} /></Field>
        <Field label="Contact page"><Input name="contactPage" defaultValue={c?.contactPage} /></Field>
        <Field label="Phone"><Input name="phone" defaultValue={c?.phone} /></Field>
        <Field label="Tags" hint="Comma separated."><Input name="tags" defaultValue={c?.tags.join(", ")} /></Field>
        {!c?.id && lists && (
          <Field label="Add to list"><Select name="listId" defaultValue=""><option value="">- none -</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
        )}
      </div>
      <Field label="Notes"><Textarea name="notes" rows={3} defaultValue={c?.notes} /></Field>
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">Custom fields <span className="font-normal text-slate-500">- use in templates as {"{{field_name}}"}</span></p>
        <div className="space-y-2">
          {custom.map(([k, v], i) => (
            <div key={i} className="flex gap-2">
              <Input name="customKey" defaultValue={k} placeholder="Field name, e.g. DA" className="w-48" />
              <Input name="customValue" defaultValue={v} placeholder="Value" />
              <Button type="button" variant="ghost" size="sm" onClick={() => setCustom(custom.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
          <Button type="button" variant="secondary" size="sm" onClick={() => setCustom([...custom, ["", ""]])}>+ Add field</Button>
        </div>
      </div>
      <SubmitButton>{c?.id ? "Save contact" : "Add contact"}</SubmitButton>
    </ActionForm>
  );
}
