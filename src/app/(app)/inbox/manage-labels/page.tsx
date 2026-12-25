// All labels in one list: how many conversations each has, name, colour, delete, and where it also exists.
import { Suspense } from "react";
import { Card, EmptyState, PageHeader, PanelSkeleton } from "@/components/ui";
import { requireTool } from "@/lib/auth";
import { mailReady } from "@/lib/webmail/ready";
import { labelTable, myLabels } from "@/lib/webmail/threads";
import { needsUpdate } from "../needs-update";
import { LabelTable, NewLabel } from "./label-table";

export const metadata = { title: "Manage labels" };

async function Body({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const user = await requireTool("outreach");
  if (!(await mailReady())) return needsUpdate("Labels", user.role === "admin");
  const [labels, rows, sp] = await Promise.all([myLabels(user.id), labelTable(user.id), searchParams]);
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-4 border-b border-[var(--pgx-line)] px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-900">{rows.length ? `${rows.length} label${rows.length > 1 ? "s" : ""}` : "Labels"}</h2>
        <NewLabel key={sp.new ?? ""} labels={labels} open={sp.new !== undefined} />
      </div>
      {rows.length ? <LabelTable labels={labels} rows={rows} /> : <EmptyState title="No labels yet" description="Make one here. The labels and folders of a connected mailbox appear here by themselves." />}
    </Card>
  );
}

export default function ManageLabelsPage({ searchParams }: PageProps<"/inbox/manage-labels">) {
  return (
    <>
      <PageHeader title="Manage labels" back={{ href: "/inbox", label: "Inbox" }} description="Your labels here and the ones of your connected mailboxes. A change to a Gmail label is made in Gmail too." />
      <Suspense fallback={<PanelSkeleton rows={6} />}><Body searchParams={searchParams as Promise<{ new?: string }>} /></Suspense>
    </>
  );
}
