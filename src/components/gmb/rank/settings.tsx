"use client";
// One website's settings: its name, tags and business, and the client's link with the report.
import { useState } from "react";
import { saveSettingsAction, shareAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { copyText } from "@/components/gmb/reviews/shared";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Card, Field, Input, Select, buttonClass } from "@/components/ui";
import type { Business } from "@/lib/gmb/rank/store";
import { LinkTools } from "@/components/share/link-tools";
import type { LinkInfo } from "@/lib/share-links/rules";
import { TagInput } from "./tags";
import { Toggle } from "./parts";

export function SiteSettings({ id, site, start, known, businesses }: { id: string; site: string; start: { name: string; tags: string[]; clientId: string }; known: string[]; businesses: Business[] }) {
  const [saved, setSaved] = useState(start), [now, setNow] = useState(start), [busy, setBusy] = useState(false), dirty = JSON.stringify(saved) !== JSON.stringify(now);
  const save = async () => {
    setBusy(true);
    const r = await saveSettingsAction(id, now).catch(() => null);
    setBusy(false);
    if (r?.ok) { setSaved(now); toast.success(r.message ?? "Saved."); } else toast.error(r?.error ?? "We couldn't reach the server. Try again.");
  };
  return (
    <Card title="Name, tags and business">
      <div className="grid gap-5 lg:grid-cols-3">
        <Field label="Name" hint="Needed to follow the same website twice"><Input value={now.name} maxLength={80} onChange={(e) => setNow({ ...now, name: e.target.value })} placeholder={site} /></Field>
        <div><p className="mb-1 text-sm font-medium text-slate-700">Tags</p><TagInput value={now.tags} onChange={(tags) => setNow((s) => ({ ...s, tags }))} known={known} label="Tags of this website" /><p className="mt-1 text-xs text-slate-500">To filter the list: a team member, a city, a plan</p></div>
        <Field label="Business" hint={businesses.length ? "Shows its map scans next to the website's positions" : "Add the business under GMB first, then link it here"}><Select value={now.clientId} onChange={(e) => setNow({ ...now, clientId: e.target.value })}><option value="">Not linked</option>{businesses.map((b) => <option key={b.id} value={b.id}>{b.name}{b.city && `, ${b.city}`}</option>)}</Select></Field>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4"><button type="button" onClick={save} disabled={!dirty || busy} className={buttonClass()}>{busy ? "Saving…" : "Save settings"}</button>{dirty && <button type="button" onClick={() => setNow(saved)} className={buttonClass("ghost")}>Undo changes</button>}<span role="status" className="text-sm text-slate-600">{dirty ? "Changes not saved yet" : "Everything is saved"}</span></div>
    </Card>
  );
}

export function ShareCard({ id, start }: { id: string; start: LinkInfo | null }) {
  const [link, setLink] = useState(start), [busy, setBusy] = useState(false), url = link?.url ?? "";
  const set = async (on: boolean) => {
    setBusy(true);
    const r = await shareAction(id, on).catch(() => null);
    setBusy(false);
    if (!r?.ok) { toast.error(r?.error ?? "We couldn't reach the server. Try again."); return; }
    setLink(r.link); toast.success(on ? "The client link is ready." : "The link is off. Nobody can open it any more.");
  };
  return (
    <Card>
      <div className="flex flex-wrap items-start gap-4"><span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700"><Icon name="share" size={18} /></span>
        <div className="min-w-0 flex-1 basis-64"><h2 className="text-[0.9375rem] font-semibold text-slate-900">Client link</h2><p className="mt-0.5 text-sm leading-6 text-slate-600">Anyone with this link sees the report of this website, always with the newest numbers, and can save it as PDF or Word. No sign-in, and search engines do not list it.</p></div>
        <Toggle on={!!link} onChange={(on) => void set(on)} disabled={busy} label="Client link" /></div>
      {url && <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4"><Input readOnly value={url} aria-label="Client link" onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 basis-64" /><button type="button" onClick={() => copyText(url, "Link copied.")} className={buttonClass("secondary")}><Icon name="copy" size={15} />Copy</button><a href={url} target="_blank" rel="noreferrer" className={buttonClass("secondary")}><Icon name="external" size={15} />Open</a></div>}
      {link && <LinkTools of={{ kind: "rank", id }} start={link} className="mt-4" />}
    </Card>
  );
}
