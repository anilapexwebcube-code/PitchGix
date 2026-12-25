import { Card, EmptyState } from "@/components/ui";

/** A folder that is in the menu while its tables are not in the database yet. */
export const needsUpdate = (name: string, admin: boolean) => (
  <Card padded={false}>
    <h2 className="border-b border-[var(--pgx-line)] px-5 py-3 text-sm font-semibold text-slate-900">{name}</h2>
    <EmptyState title="A database update is still missing" description={admin ? "Run the updates 0029, 0030 and 0031 on this database (npm run db:migrate). Drafts, stars, snooze, spam, trash, labels and all mail of the connected mailboxes work from then on." : "Your admin has to run a database update first. Your inbox and sent emails work as before."} />
  </Card>
);
