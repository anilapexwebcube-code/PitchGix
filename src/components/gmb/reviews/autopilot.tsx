"use client";
// The autopilot's settings: which reviews it answers on its own, in which tone, and what waits for a person.
import { useState, type ReactNode } from "react";
import { Badge, Button, Card, Field, Input, Notice, Select, cx } from "@/components/ui";
import { REPLY_TONES, type AutoReply } from "@/lib/gmb/reviews/types";
import { saveAutopilotAction } from "@/app/(app)/gmb/reviews/actions";
import { useRun } from "./shared";

function Choice({ on, onClick, children, disabled }: { on: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return <button type="button" aria-pressed={on} onClick={onClick} disabled={disabled} className={cx("rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-50", on ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-300 bg-surface text-slate-700 hover:border-slate-400")}>{children}</button>;
}
function Tick({ on, set, label, hint, disabled }: { on: boolean; set: (v: boolean) => void; label: string; hint: string; disabled?: boolean }) {
  return (
    <label className={cx("flex items-start gap-3", disabled ? "opacity-60" : "cursor-pointer")}>
      <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} className="mt-0.5" />
      <span><span className="block text-sm font-medium text-slate-800">{label}</span><span className="block text-xs leading-5 text-slate-500">{hint}</span></span>
    </label>
  );
}

export function Autopilot({ clientId, connected, aiOn, saved, mailboxId, mailboxes, ownerIsYou }: {
  clientId: string; connected: boolean; aiOn: boolean; saved: AutoReply; mailboxId: string | null; mailboxes: { id: string; email: string }[]; ownerIsYou: boolean;
}) {
  const [a, setA] = useState(saved);
  const [box, setBox] = useState(mailboxId ?? mailboxes[0]?.id ?? "");
  const { busy, run } = useRun();
  const set = (v: Partial<AutoReply>) => setA((x) => ({ ...x, ...v }));
  const save = (v: AutoReply) => run("save", () => saveAutopilotAction(clientId, { ...v, mailboxId: v.emailApproval && box ? box : null }), v.enabled ? "Autopilot saved. It answers reviews that come in from now on." : "Autopilot is off.");

  return (
    <Card title={<span className="flex items-center gap-2">Autopilot <Badge tone={saved.enabled ? "green" : "gray"} dot={saved.enabled}>{saved.enabled ? "On" : "Off"}</Badge></span>}
      description={connected ? "Answers new reviews within about half an hour of reading them." : "Writes a reply for each new review and keeps it ready for you."}
      actions={<Button type="button" size="sm" variant={a.enabled ? "secondary" : "primary"} disabled={!!busy || (!aiOn && !a.enabled)} onClick={async () => { if (!a.enabled) set({ enabled: true }); else if (!saved.enabled || (await save({ ...a, enabled: false }))) set({ enabled: false }); }}>{a.enabled ? (saved.enabled ? "Switch off" : "Not now") : "Set it up"}</Button>}>
      {!aiOn && <Notice tone="amber">The AI writer is off: an admin has to add an OpenAI key in Settings first.</Notice>}
      {!a.enabled ? (
        <p className="text-sm leading-relaxed text-slate-600">
          {connected ? "You choose from how many stars a reply may go out on its own. Reviews about money, injuries, legal threats and the like always wait for you."
            : "Until this business's Google profile is connected, nothing is posted. Each time you read the reviews, the new ones get a reply that waits here for you to copy."}
        </p>
      ) : (
        <div className="space-y-5">
          {connected ? (
            <Field label="Reply on its own from" hint="Reviews at or above this rating are answered on their own. Reviews already on the page today are never touched.">
              <Select value={a.floor} onChange={(e) => set({ floor: Number(e.target.value) })} className="w-full">
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n === 5 ? "5 stars only" : n === 1 ? "Every rating" : `${n} stars and up`}</option>)}
              </Select>
            </Field>
          ) : <Notice>This business is not connected to Google, so every reply waits for you to copy it.</Notice>}
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Tone</p>
            <div className="flex flex-wrap gap-2">{REPLY_TONES.map((x) => <Choice key={x.key} on={a.tone === x.key} onClick={() => set({ tone: x.key })}>{x.label}</Choice>)}</div>
            <p className="mt-1.5 text-xs text-slate-500">{REPLY_TONES.find((x) => x.key === a.tone)?.hint}</p>
            {a.tone === "custom" && <Input value={a.toneNote} maxLength={300} onChange={(e) => set({ toneNote: e.target.value })} aria-label="Your tone" placeholder="For example: short, a little cheeky, always thanks people by name" className="mt-2 w-full" />}
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Language</p>
            <div className="flex flex-wrap gap-2"><Choice on={a.language === "auto"} onClick={() => set({ language: "auto" })}>Same as the review</Choice><Choice on={a.language === "en"} onClick={() => set({ language: "en" })}>Always English</Choice></div>
          </div>
          {connected && (
            <div className="space-y-3.5 rounded-xl border border-line p-4">
              <Tick on={a.approveBelow} set={(v) => set({ approveBelow: v })} label="Keep lower ratings for my OK" hint={a.floor === 1 ? "With “Every rating” there are none; only risky ones wait." : `Replies to reviews under ${a.floor} stars wait under “Waiting for you”. Untick to post them too.`} />
              <Tick on={a.emailApproval} disabled={!a.approveBelow || !mailboxes.length} set={(v) => set({ emailApproval: v })} label="Email me the replies that wait"
                hint={mailboxes.length ? `${ownerIsYou ? "You get" : "The person who added this business gets"} the review with three replies to choose from. A button opens a page where the reply can be changed and posted. Links work for 7 days.` : "Connect a mailbox in PitchGix first: the emails go out from it."} />
              {a.approveBelow && a.emailApproval && !!mailboxes.length && (
                <div className="grid gap-3 pl-7">
                  <Field label="How often"><Select value={a.emailMode} onChange={(e) => set({ emailMode: e.target.value as AutoReply["emailMode"] })} className="w-full"><option value="each">One email per review</option><option value="daily">Once a day, about 8 am</option></Select></Field>
                  <Field label="Send from"><Select value={box} onChange={(e) => setBox(e.target.value)} className="w-full">{mailboxes.map((m) => <option key={m.id} value={m.id}>{m.email}</option>)}</Select></Field>
                </div>
              )}
            </div>
          )}
          <Button type="button" disabled={!!busy || !aiOn} onClick={() => save(a)}>{busy ? "Saving…" : saved.enabled ? "Save changes" : "Switch the autopilot on"}</Button>
        </div>
      )}
    </Card>
  );
}
