import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { CURRENCIES, STAGES } from "@/lib/deal-stages";
import { createDeal, updateDeal } from "./actions";

type DealValues = {
  id?: string; website?: string; stage?: string; currency?: string; quotedPrice?: string | null; finalPrice?: string | null;
  client?: string; targetUrl?: string; publishedUrl?: string; notes?: string;
};

/** Create / edit form. `compact` is the narrow version shown next to a conversation. */
export function DealForm({ deal, compact, contactId, stay }: { deal?: DealValues; compact?: boolean; contactId?: string; stay?: boolean }) {
  const d = deal ?? {};
  const grid = compact ? "grid gap-3" : "grid grid-cols-1 gap-4 sm:grid-cols-2";
  const wide = compact ? "" : "sm:col-span-2"; // a span in the one-column layout would add a second column
  return (
    <ActionForm action={d.id ? updateDeal : createDeal} className="space-y-4">
      {d.id && <input type="hidden" name="id" value={d.id} />}
      {contactId && <input type="hidden" name="contactId" value={contactId} />}
      {stay && <input type="hidden" name="stay" value="1" />}
      {/* keyed by the saved values: after a save the fields remount with them (a select keeps its old value otherwise) */}
      <div key={JSON.stringify(d)} className={grid}>
        <Field label="Website"><Input name="website" required defaultValue={d.website ?? ""} placeholder="example.com" /></Field>
        <Field label="Stage">
          <Select name="stage" defaultValue={d.stage ?? "contacted"}>
            {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </Select>
        </Field>
        <div className={compact ? "grid grid-cols-2 gap-2" : "grid grid-cols-[1fr_1fr_6.5rem] gap-2 sm:col-span-2"}>
          <Field label="Quoted price"><Input name="quotedPrice" inputMode="decimal" defaultValue={d.quotedPrice ?? ""} placeholder="150" /></Field>
          <Field label="Final price"><Input name="finalPrice" inputMode="decimal" defaultValue={d.finalPrice ?? ""} placeholder="120" /></Field>
          <Field label="Currency" className={compact ? "col-span-2" : undefined}>
            <Select name="currency" defaultValue={d.currency ?? "USD"}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select>
          </Field>
        </div>
        <Field label="Client" hint="Who the post / link is for"><Input name="client" defaultValue={d.client ?? ""} /></Field>
        <Field label="Target URL" hint="The page the link points to"><Input name="targetUrl" type="url" defaultValue={d.targetUrl ?? ""} placeholder="https://" /></Field>
        <Field label="Published URL" hint="Live post, once published"><Input name="publishedUrl" type="url" defaultValue={d.publishedUrl ?? ""} placeholder="https://" /></Field>
        {!d.id && !contactId && <Field label="Contact email" hint="Optional - links an existing contact"><Input name="contactEmail" type="email" /></Field>}
        <Field label="Notes" className={wide}><Textarea name="notes" rows={compact ? 3 : 4} defaultValue={d.notes ?? ""} /></Field>
      </div>
      <SubmitButton size={compact ? "sm" : "md"}>{d.id ? "Save deal" : "Create deal"}</SubmitButton>
    </ActionForm>
  );
}
