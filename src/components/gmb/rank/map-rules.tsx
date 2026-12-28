"use client";
// Alerts for one scheduled map scan: three rules with a number each, and where to send them.
import { useState, type ReactNode } from "react";
import { saveMapAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon, type IconName } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Input, buttonClass, cx } from "@/components/ui";
import { MAP_RULES, type MapRuleId, type MapRules } from "@/lib/gmb/rank/rules";
import { BellOff, Toggle, ToggleRow } from "./parts";

const ICON: Record<MapRuleId, IconName> = { voiceDrop: "eye", top3Rise: "sortUp", rankWorse: "sortDown" };

export function MapRulesCard({ id, business, about, active, start, mailbox, bellOff, own, owner }: { id: string; business: string; about: string; active: boolean; start: MapRules; mailbox: string; /** the scan's owner turned rank alerts off in their profile */ bellOff: boolean; /** the viewer is that owner */ own: boolean; owner?: ReactNode }) {
  const [saved, setSaved] = useState(start), [now, setNow] = useState(start), [busy, setBusy] = useState(false);
  const count = MAP_RULES.filter((r) => saved[r.id].on).length, [open, setOpen] = useState(false);
  const dirty = JSON.stringify(saved) !== JSON.stringify(now);
  const save = async () => {
    setBusy(true);
    const r = await saveMapAction(id, now).catch(() => null);
    setBusy(false);
    if (r?.ok) { setSaved(now); toast.success(r.message ?? "Saved."); } else toast.error(r?.error ?? "We couldn't reach the server. Try again.");
  };
  return (
    <section aria-label={`Map alerts for ${business}`} className="rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full flex-wrap items-center gap-3 rounded-2xl px-5 py-4 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-brand-500">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700"><Icon name="pin" size={18} /></span>
        <span className="min-w-0 flex-1 basis-48"><span className="block font-semibold text-slate-900">{business}</span><span className="block text-sm text-slate-600">{about}</span>{owner && <span className="block text-xs text-slate-500">Added by {owner}</span>}</span>
        <span className="flex items-center gap-2">{!active && <Badge tone="amber" dot>Scan paused</Badge>}<Badge tone={count ? "green" : "gray"} dot>{count ? `${count} of 3 on` : "Off"}</Badge><Icon name="chevronDown" size={16} className={cx("text-slate-500 transition-transform", open && "rotate-180")} /></span>
      </button>
      {open && <div className="border-t border-line p-5">
        <div className="grid gap-3 lg:grid-cols-3">{MAP_RULES.map((r) => (
          <ToggleRow key={r.id} icon={ICON[r.id]} title={r.label} about={r.about} on={now[r.id].on} onChange={(on) => setNow((s) => ({ ...s, [r.id]: { ...s[r.id], on } }))}>
            {now[r.id].on && <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">{r.before}<Input type="number" min={r.min} max={r.max} value={now[r.id].by || ""} onChange={(e) => setNow((s) => ({ ...s, [r.id]: { ...s[r.id], by: Number(e.target.value) } }))} aria-label={`${r.before}, ${r.after}`} className="h-8 w-16" />{r.after}</label>}
          </ToggleRow>
        ))}</div>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-4">
          <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800"><Toggle label="In PitchGix" on={now.inApp} onChange={(inApp) => setNow((s) => ({ ...s, inApp }))} />In PitchGix</span>
          <span className="flex items-center gap-2.5 text-sm font-medium text-slate-800" title={mailbox ? `To ${mailbox}` : "Connect a mailbox first"}><Toggle label="Email" disabled={!mailbox && !now.email} on={now.email} onChange={(email) => setNow((s) => ({ ...s, email }))} />Email{!mailbox && <span className="font-normal text-slate-600">(needs a mailbox)</span>}</span>
          <span className="flex items-center gap-3 sm:ml-auto">{dirty && <span role="status" className="text-sm text-amber-800 dark:text-amber-300">Not saved yet</span>}<button type="button" onClick={save} disabled={!dirty || busy} className={buttonClass()}>{busy ? "Saving…" : "Save map alerts"}</button></span>
          {bellOff && <p className="flex w-full items-start gap-2 text-sm text-slate-600"><Icon name="bell" size={15} className="mt-0.5 shrink-0" /><span><BellOff own={own} /></span></p>}
        </div>
      </div>}
    </section>
  );
}
