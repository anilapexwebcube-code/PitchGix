// The team's controls on one issue: status, who works on it, a note.
import { ActionForm, SubmitButton } from "@/components/forms";
import { Input, Select } from "@/components/ui";
import { updateIssue } from "../../actions";

export function IssueForm({ issue, people }: {
  issue: { id: string; status: "open" | "done" | "skipped"; assigneeId: string | null; note: string };
  people: { id: string; name: string }[];
}) {
  return (
    <ActionForm action={updateIssue} className="mt-3 border-t border-line pt-3">
      <input type="hidden" name="id" value={issue.id} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[9rem_12rem_1fr_auto] sm:items-end">
        <label className="block text-xs text-slate-500">Status
          <Select name="status" defaultValue={issue.status} className="mt-1 h-8 text-xs">
            <option value="open">To do</option><option value="done">Done</option><option value="skipped">Not doing</option>
          </Select>
        </label>
        <label className="block text-xs text-slate-500">Who
          <Select name="assigneeId" defaultValue={issue.assigneeId ?? ""} className="mt-1 h-8 text-xs">
            <option value="">Nobody yet</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </label>
        <label className="block text-xs text-slate-500">Note
          <Input name="note" defaultValue={issue.note} maxLength={2000} className="mt-1 h-8 text-xs" placeholder="What was done, what is waiting on the client" />
        </label>
        <SubmitButton size="sm" variant="secondary">Save</SubmitButton>
      </div>
    </ActionForm>
  );
}
