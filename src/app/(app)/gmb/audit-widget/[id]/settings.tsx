"use client";
// A form's settings on the left, the form as visitors see it on the right, then its link and code.
// With no id this makes a new form ("Create and get code").
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, cx } from "@/components/ui";
import { GlowCard } from "@/components/premium";
import { Icon } from "@/components/icons";
import { Switch } from "@/components/gmb/grid/parts";
import { AuditWidgetForm } from "@/components/gmb/audit-widget-form";
import { toast } from "@/components/toast";
import { HEX, MAX_AUTO_DAILY, MAX_DAILY_LIMIT, MODES, REUSE_DAYS, costText, embedCode, formLink, safeColor } from "@/lib/gmb/widget/types";
import { saveWidget, type WidgetSettings } from "../actions";

type S = Required<Omit<WidgetSettings, "mailboxId">> & { mailboxId: string | null };

const area = "block w-full rounded-xl border border-[var(--pgx-card-border)] bg-surface px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-100";
const clamp = (v: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));

export function WidgetSettingsForm({ id, origin, publicKey, mailboxes, initial }: {
  id: string | null; origin: string; publicKey: string | null; initial: S;
  mailboxes: { id: string; email: string; status: string }[];
}) {
  const router = useRouter();
  const [s, setS] = useState<S>(initial);
  const [sites, setSites] = useState(initial.allowedSites.join("\n"));
  const [busy, start] = useTransition();
  const [copied, setCopied] = useState("");
  const set = <K extends keyof S>(k: K, v: S[K]) => setS((x) => ({ ...x, [k]: v }));
  const cost = costText(s.approvalMode, s.dailyLimit, s.autoDailyMax);

  function save() {
    start(async () => {
      const r = await saveWidget(id, { ...s, allowedSites: sites.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean) });
      if (!r.ok) { toast.error(r.error); return; }
      if (!id) { toast.success("Form made. Copy its code below and paste it on your website."); router.push(`/gmb/audit-widget/${r.id}#code`); return; }
      toast.success("Settings saved. The form on your website uses them now.");
      router.refresh();
    });
  }
  async function copy(what: string, text: string) {
    await navigator.clipboard.writeText(text).catch(() => null);
    setCopied(what);
    setTimeout(() => setCopied(""), 2000);
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="min-w-0 space-y-5">
        <GlowCard className="space-y-4 p-5">
          <h2 className="font-semibold text-slate-900">Name and limits</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Name" hint="Where it sits. Only you see it."><Input value={s.name} maxLength={60} onChange={(e) => set("name", e.target.value)} placeholder="Home page" /></Field>
            <Field label="Requests a day" hint={`1 to ${MAX_DAILY_LIMIT}. More wait for you.`}><Input type="number" min={1} max={MAX_DAILY_LIMIT} value={s.dailyLimit} onChange={(e) => set("dailyLimit", clamp(e.target.value, 1, MAX_DAILY_LIMIT))} /></Field>
            <Field label="Automatic audits a day" hint={`0 to ${MAX_AUTO_DAILY}. Only for “Run automatically”.`}>
              <Input type="number" min={0} max={MAX_AUTO_DAILY} value={s.autoDailyMax} disabled={s.approvalMode !== "auto"} onChange={(e) => set("autoDailyMax", clamp(e.target.value, 0, MAX_AUTO_DAILY))} />
            </Field>
          </div>
          <div className="grid gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs leading-5 text-slate-600 sm:grid-cols-3">
            <p><b className="block text-slate-800">Each audit</b>{cost.perAudit}</p>
            <p><b className="block text-slate-800">Each day</b>{cost.perDay}</p>
            <p><b className="block text-slate-800">The same business again</b>Within {REUSE_DAYS} days it gets the report already made, at no cost.</p>
          </div>
        </GlowCard>

        <GlowCard className="space-y-4 p-5">
          <h2 className="font-semibold text-slate-900">What happens with each request</h2>
          <div className="grid gap-2 lg:grid-cols-3">
            {MODES.map((m) => (
              <button key={m.id} type="button" aria-pressed={s.approvalMode === m.id} onClick={() => set("approvalMode", m.id)}
                className={cx("rounded-xl border p-3 text-left transition-colors", s.approvalMode === m.id ? "border-brand-500 bg-brand-50" : "border-[var(--pgx-card-border)] bg-surface hover:border-brand-400")}>
                <span className={cx("block text-sm font-semibold", s.approvalMode === m.id ? "text-brand-700" : "text-slate-800")}>{m.label}</span>
                <span className="mt-0.5 block text-xs leading-5 text-slate-500">{m.text}</span>
              </button>
            ))}
          </div>
          <Field label="Send emails from" hint={mailboxes.length ? "The visitor’s “we have your request” email and the report go out from this mailbox, under your agency name." : "Connect a mailbox on the Mailboxes page first: the report is emailed, never shown on screen."}>
            <select value={s.mailboxId ?? ""} onChange={(e) => set("mailboxId", e.target.value || null)} className={cx(area, "h-10 py-0")}>
              <option value="">Pick a mailbox</option>
              {mailboxes.map((m) => <option key={m.id} value={m.id}>{m.email}{m.status !== "active" ? ` (${m.status})` : ""}</option>)}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Switch checked={s.autoSendReport} onChange={(v) => set("autoSendReport", v)} label="Send the report on its own" hint="Off: you press Send the report." />
            <Switch checked={s.notifyOwner} onChange={(v) => set("notifyOwner", v)} label="Email me each request" hint="The bell tells you too, unless you turned audit requests off in your profile." />
            <Switch checked={s.active} onChange={(v) => set("active", v)} label="Form is on" hint="Off: visitors see a short note." />
          </div>
        </GlowCard>

        <GlowCard className="space-y-4 p-5">
          <h2 className="font-semibold text-slate-900">Look</h2>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Field label="Agency name" hint="On the form and in the emails."><Input value={s.brandName} maxLength={60} onChange={(e) => set("brandName", e.target.value)} placeholder="e.g. Apex Web Cube" /></Field>
            <Field label="Colour">
              <span className="flex items-center gap-2">
                <input type="color" value={safeColor(s.brandColor)} onChange={(e) => set("brandColor", e.target.value)} aria-label="Pick the colour" className="h-9 w-11 cursor-pointer rounded-lg border border-[var(--pgx-card-border)] bg-surface p-1" />
                <Input value={s.brandColor} maxLength={7} onChange={(e) => set("brandColor", e.target.value)} className={cx("w-24 font-mono", !HEX.test(s.brandColor) && "border-red-400")} aria-label="Colour code" />
              </span>
            </Field>
          </div>
          <Field label="Logo address" hint="An https link to your logo (PNG, SVG or JPG)."><Input value={s.logoUrl} maxLength={500} onChange={(e) => set("logoUrl", e.target.value)} placeholder="https://youragency.com/logo.png" /></Field>
          <Field label="Your websites" hint="One per line. Only these websites can show the form. Leave empty to allow any website.">
            <textarea rows={2} value={sites} onChange={(e) => setSites(e.target.value)} placeholder={"https://youragency.com\nhttps://www.youragency.com"} className={cx(area, "font-mono")} />
          </Field>
        </GlowCard>

        <div className="flex justify-end"><Button onClick={save} disabled={busy}>{busy ? "Saving…" : id ? "Save settings" : "Create and get code"}</Button></div>
      </div>

      <div className="min-w-0 space-y-5 xl:sticky xl:top-20 xl:self-start">
        <GlowCard className="p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Preview</h2>
            {publicKey && <a href={`/embed/audit/${publicKey}?preview=1`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">Open on its own <Icon name="external" size={13} /></a>}
          </div>
          <div className="rounded-xl border border-dashed border-[var(--pgx-card-border)] bg-[#eef1f6] p-4">
            <AuditWidgetForm widgetKey={publicKey ?? "preview"} preview look={{ brandName: s.brandName, brandColor: s.brandColor, logoUrl: s.logoUrl, mode: s.approvalMode }} />
          </div>
          <p className="mt-2 text-xs text-slate-500">Sample data: click Continue to see each step. Nothing is sent from the preview.</p>
        </GlowCard>

        <GlowCard id="code" className="scroll-mt-24 space-y-4 p-5">
          <h2 className="font-semibold text-slate-900">Link and code</h2>
          {!publicKey ? <p className="text-sm text-slate-600">Press “Create and get code” to get the link and the code for your website.</p> : (
            <>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-slate-700">Link to the form</p>
                  <Button variant="secondary" size="sm" onClick={() => copy("link", formLink(origin, publicKey))}><Icon name={copied === "link" ? "check" : "copy"} size={14} /> {copied === "link" ? "Copied" : "Copy link"}</Button>
                </div>
                <p className="truncate rounded-xl border border-[var(--pgx-card-border)] bg-surface-2 px-3 py-2 font-mono text-xs text-slate-800">{formLink(origin, publicKey)}</p>
                <p className="mt-1 text-xs text-slate-500">Share it in an email, a post or a message.</p>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-slate-700">Code for your website</p>
                  <Button variant="secondary" size="sm" onClick={() => copy("code", embedCode(origin, publicKey))}><Icon name={copied === "code" ? "check" : "copy"} size={14} /> {copied === "code" ? "Copied" : "Copy code"}</Button>
                </div>
                <pre className="max-h-56 overflow-auto rounded-xl border border-[var(--pgx-card-border)] bg-surface-2 p-3 text-xs leading-5 text-slate-800"><code>{embedCode(origin, publicKey)}</code></pre>
                <p className="mt-1 text-xs text-slate-500">Paste it in an HTML or embed block (WordPress, Webflow, Wix, Shopify). The form sets its own height.</p>
              </div>
            </>
          )}
        </GlowCard>
      </div>
    </div>
  );
}
