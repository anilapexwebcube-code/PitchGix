import { Suspense } from "react";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, t } from "@/db";
import { requireTool } from "@/lib/auth";
import { assignable, loadAudit, pendingSteps, previousAudit, stepsFor } from "@/lib/gmb/audits";
import { reportBy } from "@/lib/report-brand/store";
import { linkInfo } from "@/lib/share-links/store";
import { LinkTools } from "@/components/share/link-tools";
import { AuditReport } from "@/components/gmb/audit-report";
import { InlineAction } from "@/components/forms";
import { Badge, Card, Input, PageHeader, PanelSkeleton } from "@/components/ui";
import { deleteAudit, retryStep, setSharing } from "../../actions";
import { AuditRunner } from "./runner";
import { IssueForm } from "./issue-form";
import { ReportDownloads } from "./print-button";
import { OwnerNote } from "@/components/owner";

export const metadata = { title: "Audit report" };
// each automatic check runs in its own request (Server Action) of up to a minute
export const maxDuration = 60;

const STEP_LABEL = { listing: "Google listing", rank: "Rank at the address", grid: "Map visibility", website: "Website", ai: "AI crawlers", speed_mobile: "Mobile speed", speed_desktop: "Desktop speed" } as const;

async function Body({ params }: { params: Promise<{ auditId: string }> }) {
  const u = await requireTool("gmb_audit");
  const { auditId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(auditId)) notFound();
  // only an audit of the user's own client (an admin: any)
  const row = await loadAudit(auditId, u);
  if (!row) notFound();
  const { audit: a, client } = row;
  const header = (
    <PageHeader title={`${client.name}: ${a.kind === "first" ? "first audit" : "follow-up audit"}`}
      back={{ href: `/gmb/audit/${client.id}`, label: client.name }} by={<OwnerNote viewer={u} by={[["Client added by", client.createdBy], ["Audit run by", a.createdBy]]} />}
      description={`Started ${a.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}${a.keywords.length ? ` · Search terms: ${a.keywords.join(", ")}` : ""}`}
      actions={a.status === "done" ? <ReportDownloads query={`audit=${a.id}`} /> : undefined} />
  );

  if (a.status !== "done") {
    return <>{header}<AuditRunner auditId={a.id} pending={pendingSteps(a)} steps={stepsFor(a)} /></>;
  }

  const [previous, issues, canAssign, by] = await Promise.all([
    previousAudit(a),
    db.select().from(t.gmbIssues).where(eq(t.gmbIssues.auditId, a.id)),
    assignable(u, client.createdBy),
    reportBy(client.createdBy),
  ]);
  // the people who can open this audit, plus whoever an issue is already given to (so it still shows)
  const shown = [...new Set([...canAssign, ...issues.flatMap((i) => (i.assigneeId ? [i.assigneeId] : []))])];
  const people = await db.select({ id: t.users.id, name: t.users.name }).from(t.users)
    .where(and(inArray(t.users.id, shown), eq(t.users.active, true))).orderBy(asc(t.users.name));
  const issueNodes = Object.fromEntries(issues.map((i) => [i.checkKey, <IssueForm key={`${i.id}-${i.updatedAt.getTime()}`} issue={i} people={people} />]));
  const failedSteps = stepsFor(a).filter((s) => a.results[s] && !a.results[s]!.ok);
  const link = await linkInfo("audit", a.shareToken, client.name, client.createdBy);
  const open = issues.filter((i) => i.status === "open").length;

  return (
    <>
      {header}
      <div className="space-y-5">
        <Card title="Client report" description="A read-only page for the client, without the team's fix steps, notes or names." className="print:hidden"
          actions={link ? <Badge tone="green" dot>Shared</Badge> : <Badge tone="gray" dot>Not shared</Badge>}>
          {link ? (
            <>
            <div className="flex flex-wrap items-center gap-2">
              <Input readOnly value={link.url} className="min-w-0 flex-1 font-mono text-xs" aria-label="Client report link" />
              <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-700 hover:underline">Open</a>
              <InlineAction action={setSharing} fields={{ id: a.id, on: "0" }} label="Turn off link" variant="danger"
                confirm={{ title: "Turn off the client link?", message: "The link stops working. Creating a new one later gives a different address.", confirmLabel: "Turn off", tone: "danger" }} />
            </div>
            <LinkTools of={{ kind: "audit", id: a.id }} start={link} className="mt-4" />
            </>
          ) : (
            <InlineAction action={setSharing} fields={{ id: a.id, on: "1" }} label="Create client link" variant="primary" />
          )}
        </Card>

        {(failedSteps.length > 0 || issues.length > 0) && (
          <Card className="print:hidden">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
              {issues.length > 0 && <p><b className="text-slate-900">{open}</b> of {issues.length} issues still to do</p>}
              {failedSteps.map((s) => (
                <span key={s} className="flex items-center gap-2">
                  <span className="text-slate-600">{STEP_LABEL[s]} could not be measured.</span>
                  <InlineAction action={retryStep} fields={{ id: a.id, step: s }} label="Try again" pendingText="Starting…" />
                </span>
              ))}
            </div>
          </Card>
        )}

        <AuditReport audit={a} client={client} previous={previous} team issues={issueNodes} by={by} />

        <div className="flex justify-end print:hidden">
          <InlineAction action={deleteAudit} fields={{ id: a.id }} label="Delete this audit" variant="danger"
            confirm={{ title: "Delete this audit?", message: "Its issues, notes and client link are deleted too. This cannot be undone.", confirmLabel: "Delete audit", tone: "danger" }} />
        </div>
      </div>
    </>
  );
}

export default function Page({ params }: PageProps<"/gmb/audit/report/[auditId]">) {
  return <Suspense fallback={<PanelSkeleton rows={12} />}><Body params={params} /></Suspense>;
}
