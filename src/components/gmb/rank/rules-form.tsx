"use client";
// What to tell about a website and where. Changes are saved together, with one button.
import { useState } from "react";
import Link from "next/link";
import { saveRulesAction } from "@/app/(app)/gmb/rank-alerts/actions";
import { type IconName } from "@/components/icons";
import { toast } from "@/components/toast";
import { Badge, Card, Select, buttonClass, cx } from "@/components/ui";
import { MOVES, RULES, type Channels, type RuleId, type RuleSet } from "@/lib/gmb/rank/rules";
import { BellOff, ToggleRow } from "./parts";

const ICON: Record<RuleId, IconName> = { cross: "layers", move: "sortBoth", wrongPage: "target", split: "copy", vanished: "eyeOff", fresh: "sparkle" };
type State = { rules: RuleSet; threshold: number; channels: Channels; weekly: boolean };

export function RulesForm({ id, start, mailbox, emailOff, bellOff, slack, own }: { id: string; start: State; mailbox: string; /** the owner switched every rank email off */ emailOff: boolean; /** the owner turned rank alerts off in their profile */ bellOff: boolean; /** the channels this website goes to */ slack: string[]; /** the viewer owns the website, so also its channels */ own: boolean }) {
  const [saved, setSaved] = useState(start), [now, setNow] = useState(start), [busy, setBusy] = useState("");
  const dirty = JSON.stringify(saved) !== JSON.stringify(now), c = now.channels, none = (!c.inApp || bellOff) && !c.email && !slack.length;
  const channel = (k: keyof Channels) => (on: boolean) => setNow((s) => ({ ...s, channels: { ...s.channels, [k]: on } }));
  const save = async () => {
    setBusy("save");
    const r = await saveRulesAction(id, now).catch(() => null);
    setBusy("");
    if (!r?.ok) { toast.error(r?.error ?? "We couldn't reach the server. Try again."); return; }
    setSaved(now); toast.success(r.message ?? "Saved.");
  };
  return (
    <Card title="Alert rules" description="A change becomes an alert after it has held for two days.">
      <fieldset><legend className="mb-2 text-sm font-semibold text-slate-900">Tell me when a keyword</legend>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{RULES.map((r) => (
          <ToggleRow key={r.id} icon={ICON[r.id]} title={r.label} about={r.about} on={now.rules[r.id]} onChange={(on) => setNow((s) => ({ ...s, rules: { ...s.rules, [r.id]: on } }))}>
            {r.id === "move" && now.rules.move && <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">At least <Select value={now.threshold} onChange={(e) => setNow((s) => ({ ...s, threshold: Number(e.target.value) }))} aria-label="Number of places" className="h-8 w-20">{MOVES.map((n) => <option key={n} value={n}>{n}</option>)}</Select> {now.threshold === 1 ? "place" : "places"}</label>}
          </ToggleRow>
        ))}</div>
      </fieldset>
      <fieldset className="mt-6"><legend className="mb-2 text-sm font-semibold text-slate-900">Send it to</legend>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <ToggleRow icon="bell" title="In PitchGix" about={bellOff ? <BellOff own={own} /> : "Under the bell at the top, on every page"} on={c.inApp} onChange={channel("inApp")} />
          <ToggleRow icon="mailboxes" title="Email" on={c.email} onChange={channel("email")} disabled={!mailbox && !c.email} about={emailOff ? <>Every rank email is switched off under <Link href="/gmb/rank-alerts?tab=send" className="font-semibold text-brand-700 hover:underline">Email and Slack</Link>.</> : mailbox ? <>One a day at most, to <span className="break-all font-medium text-slate-800">{mailbox}</span></> : <>Sent from your own mailbox. <Link href="/mailboxes" className="font-semibold text-brand-700 hover:underline">Connect one</Link> first.</>} />
          <div className={cx("rounded-xl border p-4", slack.length ? "border-brand-500 bg-brand-50/60" : "border-[var(--pgx-card-border)]")}>
            <p className="text-sm font-semibold text-slate-900">Slack</p><p className="mt-0.5 text-sm leading-5 text-slate-600">{slack.length ? "Goes to these channels:" : "No channel gets this website yet."}</p>
            {slack.length > 0 && <p className="mt-2 flex flex-wrap gap-1.5">{slack.map((x) => <Badge key={x} tone="blue">{x}</Badge>)}</p>}
            {own && <Link href="/gmb/rank-alerts?tab=send" className={cx(buttonClass("secondary", "sm"), "mt-3")}>{slack.length ? "Change channels" : "Add a channel"}</Link>}
          </div>
        </div>
      </fieldset>
      <fieldset className="mt-6"><legend className="mb-2 text-sm font-semibold text-slate-900">Once a week</legend>
        <ToggleRow icon="calendar" title="Weekly summary" about="Every Monday morning, to the same places: the average position, how many keywords moved, and the biggest gains and drops. It comes also when nothing moved." on={now.weekly} onChange={(weekly) => setNow((s) => ({ ...s, weekly }))} />
      </fieldset>
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <button type="button" onClick={save} disabled={!dirty || !!busy} className={buttonClass()}>{busy === "save" ? "Saving…" : "Save rules"}</button>
        {dirty && <button type="button" onClick={() => setNow(saved)} className={buttonClass("ghost")}>Undo changes</button>}
        <span role="status" className={cx("text-sm", dirty || none ? "text-amber-800 dark:text-amber-300" : "text-slate-600")}>{none ? "No message goes out. Alerts are still kept in the list." : dirty ? "Changes not saved yet" : "Everything is saved"}</span>
      </div>
    </Card>
  );
}
