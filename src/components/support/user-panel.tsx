"use client";
// Support, as every user sees it: their own tickets, and the popup that opens a new one.
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Editor } from "@tiptap/react";
import { Dialog } from "@/components/gmb/reviews/shared";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Button, Field, Input, PageHeader, Select, buttonClass } from "@/components/ui";
import { DescriptionEditor } from "./description-editor";
import { FILE_HINT, FileButton, PickedFiles } from "./files";
import { trimmed, wordsOf } from "./rich-text";
import { BODY_MAX, ISSUE_LABEL, ISSUE_TYPES, PRIORITIES, PRIORITY_LABEL, SUBJECT_MAX, type Attachment, type IssueType, type Person, type Priority, type Ticket } from "@/lib/support/tickets";
import { sendTicket, useLiveTickets } from "./store";
import { StatusCards, StatusTabs, TicketDetails, TicketList, TicketSearch, matches, type StatusFilter } from "./tickets";

export function NewTicketDialog({ me, onClose, onCreated, description = "Describe the problem for our team." }: { me: Person; onClose: () => void; onCreated: (id: number) => void; description?: string }) {
  const subject = useRef<HTMLInputElement>(null), issue = useRef<HTMLSelectElement>(null), editor = useRef<Editor>(null);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [errors, setErrors] = useState<{ subject?: string; issue?: string; message?: string }>({});
  // an opening dialog puts the focus on its close button; the first field is more useful
  useEffect(() => { subject.current?.focus(); }, []);

  const [sending, setSending] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const f = new FormData(e.currentTarget), text = (k: string) => String(f.get(k) ?? "").trim();
    const body = trimmed(editor.current?.getJSON() ?? {}), words = wordsOf(body).trim();
    const wrong = { subject: text("subject") ? undefined : "Write a short subject.", issue: text("issue") ? undefined : "Choose an issue type.", message: !words ? "Describe what you need help with." : words.length > BODY_MAX ? `Keep the description under ${BODY_MAX.toLocaleString("en")} characters. It has ${words.length.toLocaleString("en")}.` : undefined };
    setErrors(wrong);
    if (wrong.subject) return subject.current?.focus();
    if (wrong.issue) return issue.current?.focus();
    if (wrong.message) { editor.current?.commands.focus(); return; }
    setSending(true);
    const r = await sendTicket({ subject: text("subject"), body, priority: text("priority") as Priority, issue: text("issue") as IssueType, files });
    setSending(false);
    // the form stays open with everything in it, to try again
    if (r.ok) onCreated(r.id); else toast.error(r.error, "Ticket not created");
  };
  const problem = (id: string, text?: string) => text && <p id={id} className="mt-1 text-xs font-medium text-red-700">{text}</p>;

  return (
    <Dialog title="New support ticket" description={description} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {/* only shown: the server takes both from the signed-in account */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Name"><Input value={me.name} title={me.name} readOnly disabled /></Field>
          <Field label="Email"><Input type="email" value={me.email} title={me.email} readOnly disabled /></Field>
        </div>
        <div>
          <Field label="Subject"><Input ref={subject} name="subject" onInput={() => setErrors((x) => ({ ...x, subject: undefined }))} maxLength={SUBJECT_MAX} placeholder="A short summary" aria-invalid={!!errors.subject} aria-describedby={errors.subject ? "ticket-subject-error" : undefined} /></Field>
          {problem("ticket-subject-error", errors.subject)}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Priority">
            <Select name="priority" defaultValue="medium">{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</Select>
          </Field>
          <div>
            <Field label="Issue type">
              <Select ref={issue} name="issue" defaultValue="" onChange={() => setErrors((x) => ({ ...x, issue: undefined }))} aria-invalid={!!errors.issue} aria-describedby={errors.issue ? "ticket-issue-error" : undefined}>
                <option value="" disabled>Choose an issue type</option>
                {ISSUE_TYPES.map((x) => <option key={x} value={x}>{ISSUE_LABEL[x]}</option>)}
              </Select>
            </Field>
            {problem("ticket-issue-error", errors.issue)}
          </div>
        </div>
        <div>
          <p id="ticket-description" className="mb-1 text-sm font-medium text-slate-700">Description</p>
          <DescriptionEditor ref={editor} labelledBy="ticket-description" errorId={errors.message ? "ticket-message-error" : undefined} onInput={() => setErrors((x) => ({ ...x, message: undefined }))} placeholder="What happened, what you expected, and the steps that lead to it" />
          {problem("ticket-message-error", errors.message)}
        </div>
        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">Attachments <span className="font-normal text-slate-500">(optional)</span></p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <FileButton files={files} onChange={setFiles} className={buttonClass("secondary")}><Icon name="paperclip" size={15} />Choose files</FileButton>
            <span className="text-xs text-slate-500">{FILE_HINT}</span>
          </div>
          <PickedFiles files={files} onChange={setFiles} className="mt-2.5" />
        </div>
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={sending}>{sending ? "Creating…" : "Create ticket"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function UserSupport({ me, tickets: mine }: { me: Person; tickets: Ticket[] }) {
  useLiveTickets();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  // the numbers on the cards follow the search
  const found = mine.filter((t) => matches(t, q.trim(), "customer", me));
  const list = found.filter((t) => status === "all" || t.status === status);
  const opened = mine.find((t) => t.id === openId);

  /** No filter may hide the new ticket from the list. */
  const created = (id: number) => {
    setCreating(false);
    setStatus("all"); setQ("");
    toast.success(`Ticket #${id} was added to your list.`, "Ticket created");
  };
  const newTicket = <Button type="button" onClick={() => setCreating(true)}><Icon name="plus" size={15} strokeWidth={2.4} />New ticket</Button>;

  return (
    <>
      <PageHeader title="Support" description="Create a ticket for our team and follow its status here." actions={newTicket} />
      <StatusCards tickets={found} value={status} onChange={setStatus} />
      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
        <StatusTabs value={status} onChange={setStatus} />
        <div className="flex min-w-0 flex-1 basis-60 sm:max-w-xs"><TicketSearch value={q} onChange={setQ} placeholder="Subject or ticket ID" /></div>
      </div>
      <TicketList list={list} side="customer" me={me} onOpen={setOpenId}
        empty={{ title: "No tickets here", description: "Try another search or status, or create a new ticket.", action: newTicket }} />
      {opened && <TicketDetails t={opened} side="customer" me={me} onClose={() => setOpenId(null)} />}
      {creating && <NewTicketDialog me={me} onClose={() => setCreating(false)} onCreated={created} />}
    </>
  );
}
