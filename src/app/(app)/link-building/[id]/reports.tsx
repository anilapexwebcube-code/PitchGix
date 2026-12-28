"use client";
// Reports of a campaign, as CSV, PDF and Word: an admin generates, previews and publishes them; its user downloads the published ones.
import { useState } from "react";
import { useConfirm } from "@/components/confirm";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Button, Card, Table, Td, Th, buttonClass } from "@/components/ui";
import { linkCampaign, loadReport } from "../client";
import { useAct } from "../steps";
import { ReportDownloads } from "@/app/(app)/gmb/audit/report/[auditId]/print-button";

export type ReportItem = { id: string; name: string; links: number; /** ready to show */ created: string; published: string | null };
/** Lines of a report shown in the preview; the file has them all. */
const PREVIEW = 100;

export function Reports({ campaign, reports, admin, ready }: { campaign: string; reports: ReportItem[]; admin: boolean; /** are there links to report? */ ready: boolean }) {
  const { pending, act } = useAct(), ask = useConfirm();
  const [open, setOpen] = useState<{ id: string; rows: string[][] } | null>(null), [loading, setLoading] = useState("");
  const preview = async (id: string) => {
    if (open?.id === id) return setOpen(null);
    setLoading(id);
    const r = await loadReport(campaign, id);
    setLoading("");
    if ("error" in r) toast.error(r.error); else setOpen({ id, rows: r.rows });
  };
  const remove = async (r: ReportItem) => {
    if (await ask({ title: `Delete "${r.name}"?`, message: `${r.published ? "The user can no longer download it. " : ""}The links are not changed. This cannot be undone.`, confirmLabel: "Delete report", tone: "danger" })) act(() => linkCampaign.removeReport(campaign, r.id));
  };
  return (
    <Card title="Reports" description={admin ? "The links as they are now, as PDF, Word and CSV. The user gets them after you publish the report." : "Your links as PDF, Word and CSV, published by an admin."} padded={false}
      actions={admin && <Button size="sm" disabled={pending || !ready} title={ready ? undefined : "There are no links to report yet"} onClick={() => act(() => linkCampaign.generateReport(campaign))}>Generate Report</Button>}>
      {!reports.length ? <p className="px-5 py-4 text-sm text-slate-600">{admin ? "No report generated yet." : "No report is published yet."}</p> : (
        <ul className="divide-y divide-line">
          {reports.map((r) => (
            <li key={r.id} className="px-5 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0"><p className="font-medium text-slate-900">{r.name}</p><p className="text-xs text-slate-600">{r.links.toLocaleString("en")} link{r.links === 1 ? "" : "s"}, {admin ? `generated ${r.created}` : `published ${r.published}`}</p></div>
                <div className="flex flex-wrap items-center gap-1">
                  {admin && <Badge dot tone={r.published ? "green" : "gray"} title={r.published ? `Published ${r.published}` : undefined}>{r.published ? "Published" : "Not published"}</Badge>}
                  <Button size="sm" variant="ghost" disabled={!!loading} aria-expanded={open?.id === r.id} onClick={() => preview(r.id)}>{loading === r.id ? "Loading…" : open?.id === r.id ? "Close preview" : "Preview"}</Button>
                  <a href={`/api/link-campaigns/${campaign}/reports/${r.id}?download=1`} download className={buttonClass("ghost", "sm")}><Icon name="download" size={14} />CSV</a>
                  <ReportDownloads small query="" paths={{ pdf: `/api/link-campaigns/${campaign}/reports/${r.id}?download=pdf`, docx: `/api/link-campaigns/${campaign}/reports/${r.id}?download=docx` }} fallbackName={r.name} />
                  {admin && <Button size="sm" variant={r.published ? "ghost" : "secondary"} disabled={pending} onClick={() => act(() => linkCampaign.publishReport(campaign, r.id, !r.published))}>{r.published ? "Unpublish" : "Publish"}</Button>}
                  {admin && <Button size="sm" variant="ghost" className="text-red-600" disabled={pending} onClick={() => remove(r)}>Delete</Button>}
                </div>
              </div>
              {open?.id === r.id && (
                <div className="mt-3 max-h-96 overflow-auto rounded-xl border border-line" role="region" aria-label={`Preview of ${r.name}`} tabIndex={0}>
                  <Table>
                    <thead><tr>{open.rows[0].map((h) => <Th key={h}>{h}</Th>)}</tr></thead>
                    <tbody>{open.rows.slice(1, PREVIEW + 1).map((x, i) => <tr key={i}>{x.map((v, j) => <Td key={j}><span className="block max-w-60 truncate" title={v}>{v}</span></Td>)}</tr>)}</tbody>
                  </Table>
                  {open.rows.length > PREVIEW + 1 && <p className="px-4 py-3 text-xs text-slate-600">The first {PREVIEW} links are shown. The file has all {(open.rows.length - 1).toLocaleString("en")}.</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
