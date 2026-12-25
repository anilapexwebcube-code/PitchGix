"use client";
// Where the user's rank alerts go: one switch for all emails, and Slack channels, each with its own websites and alerts.
import { useState } from "react";
import Link from "next/link";
import { emailAction, saveSlackAction, slackDo } from "@/app/(app)/gmb/rank-alerts/actions";
import { Dialog } from "@/components/gmb/reviews/shared";
import { Icon } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Card, EmptyState, Field, Input, buttonClass } from "@/components/ui";
import { RULES } from "@/lib/gmb/rank/rules";
import type { SlackChannel } from "@/lib/gmb/rank/store";
import { Search, Seg, Toggle, words } from "./parts";

type Site = { id: string; name: string };
const lost = "We couldn't reach the server. Try again.";

export function EmailSwitch({ start, mailbox }: { start: boolean; mailbox: string }) {
  const [on, setOn] = useState(start), [busy, setBusy] = useState(false);
  const set = async (next: boolean) => { setBusy(true); setOn(next); const r = await emailAction(next).catch(() => null); setBusy(false); if (r?.ok) toast.success(r.message ?? "Saved."); else { setOn(!next); toast.error(r?.error ?? lost); } };
  return (
    <Card><div className="flex flex-wrap items-start gap-4"><span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-700"><Icon name="mailboxes" size={18} /></span>
      <div className="min-w-0 flex-1 basis-64"><h2 className="text-[0.9375rem] font-semibold text-slate-900">Rank alert emails</h2><p className="mt-0.5 text-sm leading-6 text-slate-600">{mailbox ? <>For all your websites and map scans, to <b className="break-all font-medium text-slate-800">{mailbox}</b>. Off here means off everywhere, whatever a website&apos;s own rules say.</> : <>PitchGix sends them from your own mailbox. <Link href="/mailboxes" className="font-semibold text-brand-700 hover:underline">Connect one</Link> first.</>}</p></div>
      <Toggle on={on} onChange={(x) => void set(x)} disabled={busy} label="Rank alert emails" /></div></Card>
  );
}

function Editor({ c, sites, onClose }: { c: SlackChannel | null; sites: Site[]; onClose: () => void }) {
  const [name, setName] = useState(c?.name ?? ""), [hook, setHook] = useState(""), [all, setAll] = useState(!c || c.trackers === null), [mine, setMine] = useState<string[]>(c?.trackers ?? []), [q, setQ] = useState("");
  const [rules, setRules] = useState<string[]>(c?.rules ?? RULES.map((r) => r.id)), [maps, setMaps] = useState(c?.maps ?? true), [weekly, setWeekly] = useState(c?.weekly ?? true), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const flip = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const save = async () => {
    setBusy(true); setError("");
    const r = await saveSlackAction(c?.id ?? "", { name, hook, trackers: all ? null : mine, rules, maps, weekly }).catch(() => null);
    setBusy(false);
    if (r?.ok) { toast.success(r.message ?? "Saved."); onClose(); } else setError(r?.error ?? lost);
  };
  const box = (on: boolean, change: () => void, title: string, key: string) => <label key={key} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--pgx-card-border)] px-3 py-2 text-sm text-slate-900 hover:bg-slate-50"><input type="checkbox" checked={on} onChange={change} />{title}</label>;
  return (
    <Dialog wide title={c ? "Edit the Slack channel" : "Add a Slack channel"} onClose={onClose}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"><Field label="Name" hint="For you, such as seo-team"><Input autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Webhook address" hint={<>In Slack: Apps, Incoming Webhooks, Add to channel. <a href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">How to make one</a></>}><Input value={hook} onChange={(e) => setHook(e.target.value)} placeholder={c ? "Saved. Paste a new one to change it" : "https://hooks.slack.com/services/…"} autoComplete="off" spellCheck={false} /></Field></div>
        <fieldset><legend className="mb-2 text-sm font-semibold text-slate-900">Websites</legend><Seg label="Websites" value={all ? "all" : "some"} onChange={(v) => setAll(v === "all")} options={[["all", "All, also new ones"], ["some", "Only these"]] as const} />
          {!all && (sites.length ? <div className="mt-3 space-y-2">{sites.length > 8 && <Search value={q} onChange={setQ} label="Find a website" className="max-w-72" />}<div className="grid max-h-52 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{sites.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase())).map((s) => box(mine.includes(s.id), () => setMine(flip(mine, s.id)), s.name, s.id))}</div></div> : <p className="mt-2 text-sm text-slate-600">You follow no website yet.</p>)}</fieldset>
        <fieldset><legend className="mb-2 text-sm font-semibold text-slate-900">What it gets</legend><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{RULES.map((r) => box(rules.includes(r.id), () => setRules(flip(rules, r.id)), r.label, r.id))}{box(maps, () => setMaps(!maps), "Map scan alerts", "maps")}{box(weekly, () => setWeekly(!weekly), "The weekly summary", "weekly")}</div><p className="mt-2 text-xs text-slate-600">Only alerts that are on in a website&apos;s own rules are sent.</p></fieldset>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-line pt-4"><button type="button" onClick={onClose} className={buttonClass("secondary")}>Cancel</button><button disabled={busy} className={buttonClass()}>{busy ? "Saving…" : c ? "Save channel" : "Add channel"}</button></div>
      </form>
    </Dialog>
  );
}

export function SlackChannels({ list, sites }: { list: SlackChannel[]; sites: Site[] }) {
  const [open, setOpen] = useState<SlackChannel | "new" | null>(null), [busy, setBusy] = useState(""), [sure, setSure] = useState<SlackChannel | null>(null);
  const go = async (id: string, what: Parameters<typeof slackDo>[1]) => { setBusy(id + what); const r = await slackDo(id, what).catch(() => null); setBusy(""); setSure(null); if (r?.ok) toast.success(r.message ?? "Done."); else toast.error(r?.error ?? lost); };
  const about = (c: SlackChannel) => [c.trackers ? words(c.trackers.filter((x) => sites.some((s) => s.id === x)).length, "website") : "All websites", c.rules.length === RULES.length ? "every alert" : words(c.rules.length, "kind of alert", "kinds of alert"), c.maps && "map scans", c.weekly && "weekly summary"].filter(Boolean).join(", ");
  return (
    <Card padded={false} title="Slack channels" description="Up to 10. Each gets one message a day at most for a website." actions={<button type="button" onClick={() => setOpen("new")} className={buttonClass("primary", "sm")}><Icon name="plus" size={14} />Add a channel</button>}>
      {list.length ? <ul className="divide-y divide-line">{list.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4"><span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-slate-600"><Icon name="send" size={16} /></span>
          <div className="min-w-0 flex-1 basis-56"><p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">{c.name}{c.paused ? <Badge tone="amber" dot>Paused</Badge> : c.error ? <Badge tone="red" dot>Not arriving</Badge> : <Badge tone="green" dot>On</Badge>}</p><p className="text-sm text-slate-600">{about(c)}</p>{c.error && <p className="mt-0.5 text-sm text-red-700">{c.error}</p>}</div>
          <span className="flex flex-wrap gap-2"><button type="button" disabled={!!busy} onClick={() => go(c.id, "test")} className={buttonClass("secondary", "sm")}>{busy === c.id + "test" ? "Sending…" : "Send a test"}</button><button type="button" onClick={() => setOpen(c)} className={buttonClass("secondary", "sm")}>Edit</button><button type="button" disabled={!!busy} onClick={() => go(c.id, c.paused ? "resume" : "pause")} className={buttonClass("secondary", "sm")}>{c.paused ? "Resume" : "Pause"}</button><button type="button" onClick={() => setSure(c)} className={buttonClass("ghost", "sm")}>Delete</button></span></li>
      ))}</ul> : <EmptyState title="No Slack channel yet" description="Send each client's alerts to the channel of the people who work on it." action={<button type="button" onClick={() => setOpen("new")} className={buttonClass()}><Icon name="plus" size={16} />Add a channel</button>} />}
      {open && <Editor c={open === "new" ? null : open} sites={sites} onClose={() => setOpen(null)} />}
      {sure && <Dialog title={`Delete ${sure.name}?`} description="Alerts stop going to this channel. Nothing changes in Slack." onClose={() => setSure(null)}><div className="flex justify-end gap-2"><button type="button" onClick={() => setSure(null)} className={buttonClass("secondary")}>Cancel</button><button type="button" disabled={!!busy} onClick={() => go(sure.id, "delete")} className={buttonClass("danger")}>Delete channel</button></div></Dialog>}
    </Card>
  );
}
