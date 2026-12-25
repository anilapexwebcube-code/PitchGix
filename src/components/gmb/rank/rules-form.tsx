"use client";
// What to tell about a website and where. Changes are saved together, with one button.
import { useState } from "react";
import Link from "next/link";
import { saveRulesAction, testSlack } from "@/app/(app)/gmb/rank-alerts/actions";
import { Icon, type IconName } from "@/components/icons";
import { toast } from "@/components/toast";
import { Card, Field, Input, Select, buttonClass, cx } from "@/components/ui";
import { MOVES, RULES, type Channels, type RuleId, type RuleSet } from "@/lib/gmb/rank/rules";
import { ToggleRow } from "./parts";

const ICON: Record<RuleId, IconName> = { cross: "layers", move: "sortBoth", wrongPage: "target", split: "copy", vanished: "eyeOff", fresh: "sparkle" };
type State = { rules: RuleSet; threshold: number; channels: Channels; hook: string };

export function RulesForm({ id, start, mailbox, slackSaved }: { id: string; start: Omit<State, "hook">; mailbox: string; slackSaved: boolean }) {
  const [saved, setSaved] = useState<State>({ ...start, hook: "" }), [now, setNow] = useState<State>({ ...start, hook: "" });
  const [hasHook, setHasHook] = useState(slackSaved), [change, setChange] = useState(!slackSaved), [busy, setBusy] = useState("");
  const dirty = JSON.stringify(saved) !== JSON.stringify(now), c = now.channels, none = !c.inApp && !c.email && !c.slack;
  const channel = (k: keyof Channels) => (on: boolean) => setNow((s) => ({ ...s, channels: { ...s.channels, [k]: on } }));
  const save = async () => {
    setBusy("save");
    const r = await saveRulesAction(id, now).catch(() => null);
    setBusy("");
    if (!r?.ok) { toast.error(r?.error ?? "We couldn't reach the server. Try again."); return; }
    if (now.hook) { setHasHook(true); setChange(false); }
    const next = { ...now, hook: "" };
    setSaved(next); setNow(next); toast.success(r.message ?? "Saved.");
  };
  const test = async () => { setBusy("test"); const r = await testSlack(id).catch(() => null); setBusy(""); if (r?.ok) toast.success(r.message ?? "Sent."); else toast.error(r?.error ?? "We couldn't reach the server. Try again."); };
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
          <ToggleRow icon="bell" title="In PitchGix" about="Under the bell at the top, on every page" on={c.inApp} onChange={channel("inApp")} />
          <ToggleRow icon="mailboxes" title="Email" on={c.email} onChange={channel("email")} disabled={!mailbox && !c.email} about={mailbox ? <>One a day at most, to <span className="break-all font-medium text-slate-800">{mailbox}</span></> : <>Sent from your own mailbox. <Link href="/mailboxes" className="font-semibold text-brand-700 hover:underline">Connect one</Link> first.</>} />
          <ToggleRow icon="send" title="Slack" about="One message a day at most, in a channel you pick" on={c.slack} onChange={channel("slack")}>
            {c.slack && (change || !hasHook ? (
              <Field label="Webhook address" hint={<>In Slack: Apps, Incoming Webhooks, Add to channel. <a href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">How to make one</a></>}><Input value={now.hook} onChange={(e) => setNow((s) => ({ ...s, hook: e.target.value }))} placeholder="https://hooks.slack.com/services/…" autoComplete="off" spellCheck={false} /></Field>
            ) : <span className="flex flex-wrap items-center gap-2 text-sm text-slate-700"><span className="flex items-center gap-1.5"><Icon name="check" size={15} className="text-emerald-600" />Webhook saved</span><button type="button" onClick={test} disabled={!!busy} className={buttonClass("secondary", "sm")}>{busy === "test" ? "Sending…" : "Send a test"}</button><button type="button" onClick={() => setChange(true)} className={buttonClass("ghost", "sm")}>Change</button></span>)}
          </ToggleRow>
        </div>
      </fieldset>
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <button type="button" onClick={save} disabled={!dirty || !!busy} className={buttonClass()}>{busy === "save" ? "Saving…" : "Save rules"}</button>
        {dirty && <button type="button" onClick={() => setNow(saved)} className={buttonClass("ghost")}>Undo changes</button>}
        <span role="status" className={cx("text-sm", dirty || none ? "text-amber-800 dark:text-amber-300" : "text-slate-600")}>{none ? "No message goes out. Alerts are still kept in the list." : dirty ? "Changes not saved yet" : "Everything is saved"}</span>
      </div>
    </Card>
  );
}
