# Support tickets: what exists and how it is stored

Written on 28 Dec 2026, before the database was added. The screens were built first, with sample tickets in the browser's
memory (`src/components/support/`). The database follows those screens: no table or column is there for a feature that is not.

## What the screens do

| Part | User (`/support`) | Admin (`/support/all`) |
|---|---|---|
| Who sees what | Their own tickets | Every user's tickets, with the customer's name and email |
| New ticket | Their name and email (shown, not editable), subject, priority, issue type, description, files | The same form; the ticket is the admin's own |
| Status | Read only | Can be set to any of the four, in the list and in the details |
| Priority, issue type, text, files | Read only after the ticket is created | The same: read only |
| Number cards | All, open, in progress, resolved, closed. They follow the search | They follow the search and the priority |
| Filters | Status tabs, search (number, subject, description, issue type) | The same, plus priority; the search also finds the customer |
| Order | Newest first. A change of status does not move a ticket | The same |

An admin who opens `/support` sees only their own tickets there. Support is open to every signed-in user: it is not one
of the tools of a team. **Not there, so not stored:** replies or comments, assigning a ticket to someone, internal notes,
a history of changes, editing or deleting a ticket.

## What a ticket holds

| Field | Rule in the form |
|---|---|
| Number | Shown as #1048, given in order |
| Subject | Needed, up to 120 characters |
| Description | Needed, up to 5,000 characters. A small document (paragraphs, two kinds of list, bold, italic, links) kept as data, never as HTML |
| Priority | low, medium (chosen at the start), high, urgent |
| Issue type | Needed: campaigns, delivery, mailboxes, contacts, inbox, gmb, links, reports, account, feature, other |
| Status | open (every new ticket), in_progress, resolved, closed |
| Files | Up to 5, 5 MB each: png, jpg, jpeg, gif, webp, pdf, txt, csv, doc, docx, xls, xlsx |
| Created, updated | Updated changes with the status |

## Tables (migrations 0035 and 0036)

**`support_tickets`**: `id` (the number), `user_id` → `users`, `user_name`, `user_email`, `subject`, `body` (jsonb), `status`, `priority`, `issue`,
`created_at`, `updated_at`. Checks allow only the values above. Indexes: `(user_id, created_at)` for a user's list,
`(created_at)` for the admins' list.

**`support_files`**: `id`, `user_id` → `users`, `ticket_id` → `support_tickets`, `name`, `mime`, `size`, `received`, `data`,
`created_at`. Index: `ticket_id`. The content is in the database, like the files of the inbox and of Link Building.
`ticket_id` is empty while the form is still being sent.

`user_name` and `user_email` come from the signed-in account on the server, never from the form. They say who opened the
ticket at that moment. The screens show the name and email the account has today, so an answer goes to the right address.

Users, sign-in and roles are the existing `users` table and `src/lib/auth.ts`. Deleting a user deletes their tickets, and
deleting a ticket deletes its files. Both tables have Row Level Security on, like every other table.

## Who may do what

Checked on the server for every request, whatever the browser sends (`src/lib/support/store.ts`):

| | User | Admin |
|---|---|---|
| Read tickets and open files | Own | Everyone's |
| Create a ticket | Yes, always under their own name | Yes, under their own name |
| Change the status | No | Every ticket |

## How it works

- The pages read the tickets on the server and give them to the panels. Creating a ticket and setting a status are server
  actions (`src/app/(app)/support/actions.ts`).
- Files go up before the ticket, in parts of 3 MB, because the hosting takes requests of up to about 4.5 MB. The ticket and
  its files are then joined in one transaction: a ticket never exists with some of its files missing. Files that never got a
  ticket are removed after a day, when the next file is uploaded.
- The file type comes from the file's ending, not from what the browser says. Only pictures open in the browser, the
  rest is a download.
- The bell tells every active admin about a new ticket, and a user when the status of their ticket changes. Nobody is told
  about what they did themselves. No email or Slack message is sent.
- An open page asks for changes every 30 seconds and when it is looked at again. Other tabs of the same browser are told
  at once.
- Search, filters and numbers work in the browser on the whole list, as before. With many thousands of tickets the
  admins' list should be paged on the server.
