"use client";
// The report domain: client links open at report.agency.com once its DNS record is right.
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm";
import { copyText } from "@/components/gmb/reviews/shared";
import { Icon } from "@/components/icons";
import { Badge, Button, Card, Input, cx } from "@/components/ui";
import { reportHost, type ReportDomain } from "@/lib/share-links/rules";
import { addReportDomain, checkReportDomain, removeReportDomain } from "./brand-actions";
import { act } from "./brand-parts";

const STATE = {
  dns: { tone: "amber", label: "Waiting for the record" }, https: { tone: "blue", label: "Certificate on its way" }, live: { tone: "green", label: "Live" },
} as const;

/** The DNS record to add. Click a value to copy it. */
export function RecordTable({ host, target }: { host: string; target: string | null }) {
  const rows: [string, string, boolean][] = [["Type", "CNAME", true], ["Name / Host", host.split(".")[0], true], ["Value / Target", target ?? "Shown once PitchGix runs online", !!target], ["TTL", "Automatic, or 300", false]];
  return (
    <dl className="overflow-hidden rounded-xl border border-[var(--pgx-card-border)] text-sm">
      {rows.map(([k, v, copy]) => (
        <div key={k} className="grid grid-cols-[7.5rem_1fr] items-center gap-3 border-b border-line px-4 py-2 last:border-0"><dt className="text-slate-600">{k}</dt>
          <dd className="min-w-0">{copy ? <button type="button" title="Copy" onClick={() => void copyText(v, `${k} copied.`)} className="inline-flex max-w-full items-center gap-2 rounded-md text-left font-mono text-[0.8125rem] font-medium text-slate-900 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500"><span className="break-all">{v}</span><Icon name="copy" size={13} className="shrink-0" /></button> : <span className="text-slate-700">{v}</span>}</dd></div>
      ))}
    </dl>
  );
}

export function DomainCard({ domain, target, guide }: { domain: ReportDomain | null; /** null: PitchGix only runs on this computer */ target: string | null; guide: () => void }) {
  const [typed, setTyped] = useState(""), [busy, go] = useTransition(), ask = useConfirm(), host = domain?.host ?? reportHost(typed);
  const s = domain && STATE[domain.state];
  return (
    <Card title="Report domain" description="Client links open on your own domain, with nothing of ours in the address."
      actions={<Button type="button" size="sm" variant="secondary" onClick={guide}><Icon name="templates" size={14} />Read the setup guide</Button>}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          {!domain ? (
            <form onSubmit={(e) => { e.preventDefault(); go(async () => { if (await act(() => addReportDomain(typed))) setTyped(""); }); }}>
              <label htmlFor="report-domain" className="mb-1 block text-sm font-medium text-slate-700">Your domain</label>
              <div className="flex gap-2"><Input id="report-domain" value={typed} maxLength={200} placeholder="youragency.com" inputMode="url" autoCapitalize="none" spellCheck={false} onChange={(e) => setTyped(e.target.value)} className="min-w-0 flex-1" /><Button disabled={!host || busy}>{busy ? "Adding…" : "Add domain"}</Button></div>
              <p className="mt-1 text-xs text-slate-500">{typed && !host ? "Type just the domain, like youragency.com." : host ? <>Your reports will open at <b className="font-medium text-slate-800">{host}</b>.</> : "Just the domain is enough. https://, www. and anything after the name are left out."}</p>
            </form>
          ) : (
            <div className="rounded-xl border border-[var(--pgx-card-border)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 break-all font-semibold text-slate-900">{domain.host}</p><Badge dot tone={s!.tone}>{s!.label}</Badge></div>
              <p className={cx("mt-2 text-sm leading-6", domain.state === "dns" && domain.checkedAt ? "text-red-700" : "text-slate-600")}>{domain.note || (domain.state === "live" ? "Every client link uses this domain, also the ones you share again. Links you already sent keep working." : "Add the record at your DNS provider, then press Check DNS.")}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" disabled={busy} onClick={() => go(async () => { await act(checkReportDomain); })}><Icon name="refresh" size={14} />{busy ? "Checking…" : domain.state === "live" ? "Check again" : "Check DNS"}</Button>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={async () => { if (await ask({ title: `Remove ${domain.host}?`, message: "Links that were sent with this domain stop opening. The same reports still open on the PitchGix address.", confirmLabel: "Remove domain", tone: "danger" })) go(async () => { await act(removeReportDomain); }); }}>Remove</Button>
              </div>
            </div>
          )}
          <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-600"><Icon name="globe" size={14} className="mt-0.5 shrink-0" /><span>Only the report. address is used, so your main website is not touched. Until the domain is live, links stay on the PitchGix address and still carry your branding.</span></p>
          {!target && <p className="mt-2 flex items-start gap-2 text-xs leading-5 text-slate-600"><Icon name="alert" size={14} className="mt-0.5 shrink-0" /><span>PitchGix runs on this computer only right now. You can add the domain, but it can go live only once PitchGix is online.</span></p>}
        </div>
        <div className="min-w-0"><p className="mb-1 text-sm font-medium text-slate-700">The record to add at your DNS provider</p><RecordTable host={host ?? "report.youragency.com"} target={target} /></div>
      </div>
    </Card>
  );
}
