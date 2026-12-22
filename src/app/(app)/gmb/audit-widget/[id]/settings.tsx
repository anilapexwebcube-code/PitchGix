"use client";
// The widget's settings on the left, the form exactly as visitors see it on the right, and the code to paste.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, cx } from "@/components/ui";
import { GlowCard } from "@/components/premium";
import { Icon } from "@/components/icons";
import { Switch } from "@/components/gmb/grid/parts";
import { AuditWidgetForm } from "@/components/gmb/audit-widget-form";
import { toast } from "@/components/toast";
import { DEFAULT_TEXT, HEX, MAX_DAILY_LIMIT, embedCode } from "@/lib/gmb/widget/types";
import { saveWidget, type WidgetSettings } from "../actions";

type S = Required<Omit<WidgetSettings, "mailboxId">> & { mailboxId: string | null };

const area = "block w-full rounded-xl border border-[var(--pgx-card-border)] bg-surface px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-100";

export function WidgetSettingsForm({ id, origin, publicKey, mailboxes, initial }: {
  id: string; origin: string; publicKey: string; initial: S;
  mailboxes: { id: string; email: string; status: string }[];
}) {
  const router = useRouter();
  const [s, setS] = useState<S>(initial);
  const [sites, setSites] = useState(initial.allowedSites.join("\n"));
  const [busy, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const set = <K extends keyof S>(k: K, v: S[K]) => setS((x) => ({ ...x, [k]: v }));
  const code = embedCode(origin, publicKey);

  function save() {
    start(async () => {
      const r = await saveWidget(id, { ...s, allowedSites: sites.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean) });
      if (r.ok) { toast.success("Settings saved. The form on your website shows them now."); router.refresh(); }
      else toast.error(r.error);
    });
  }
  async function copy() {
    await navigator.clipboard.writeText(code).catch(() => null);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="space-y-5">
        <GlowCard className="space-y-4 p-5">
          <h2 className="font-semibold text-slate-900">The form</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" hint="Where it sits, e.g. Home page. Only you see it."><Input value={s.name} maxLength={60} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="Requests a day" hint={`Up to ${MAX_DAILY_LIMIT}. More wait until tomorrow.`}><Input type="number" min={1} max={MAX_DAILY_LIMIT} value={s.dailyLimit} onChange={(e) => set("dailyLimit", Math.max(1, Math.min(MAX_DAILY_LIMIT, Number(e.target.value) || 1)))} /></Field>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">When a request comes in</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {([["instant", "Show the short report at once", "The visitor sees the score and opens the report straight away."], ["review", "I review it first", "The visitor sees your thank-you message; you send the report from the request list."]] as const).map(([v, t, h]) => (
                <button key={v} type="button" aria-pressed={s.mode === v} onClick={() => set("mode", v)}
                  className={cx("rounded-xl border p-3 text-left transition-colors", s.mode === v ? "border-brand-500 bg-brand-50" : "border-[var(--pgx-card-border)] bg-surface hover:border-brand-400")}>
                  <span className={cx("block text-sm font-semibold", s.mode === v ? "text-brand-700" : "text-slate-800")}>{t}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{h}</span>
                </button>
              ))}
            </div>
          </div>
          <Field label="Email the report from" hint={mailboxes.length ? "The visitor gets the report link by email from this mailbox. Leave it off to show the report on screen only." : "Connect a mailbox on the Mailboxes page to email reports."}>
            <select value={s.mailboxId ?? ""} onChange={(e) => set("mailboxId", e.target.value || null)} className={cx(area, "h-10 py-0")}>
              <option value="">Don’t email (on screen only)</option>
              {mailboxes.map((m) => <option key={m.id} value={m.id}>{m.email}{m.status !== "active" ? ` (${m.status})` : ""}</option>)}
            </select>
          </Field>
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            <Switch checked={s.active} onChange={(v) => set("active", v)} label="Taking requests" hint="Off: visitors see a short note." />
            <Switch checked={s.askPhone} onChange={(v) => set("askPhone", v)} label="Ask for a phone number" hint="Optional for the visitor." />
          </div>
        </GlowCard>

        <GlowCard className="space-y-4 p-5">
          <h2 className="font-semibold text-slate-900">Your brand and words</h2>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Field label="Agency name" hint="Shown on the form and in the email."><Input value={s.brandName} maxLength={60} onChange={(e) => set("brandName", e.target.value)} placeholder="e.g. Apex Web Cube" /></Field>
            <Field label="Colour">
              <span className="flex items-center gap-2">
                <input type="color" value={HEX.test(s.brandColor) ? s.brandColor : "#006cd9"} onChange={(e) => set("brandColor", e.target.value)} aria-label="Pick the colour" className="h-9 w-11 cursor-pointer rounded-lg border border-[var(--pgx-card-border)] bg-surface p-1" />
                <Input value={s.brandColor} maxLength={7} onChange={(e) => set("brandColor", e.target.value)} className="w-24 font-mono" aria-label="Colour code" />
              </span>
            </Field>
          </div>
          <Field label="Logo address" hint="An https link to your logo picture (PNG, SVG or JPG)."><Input value={s.logoUrl} maxLength={500} onChange={(e) => set("logoUrl", e.target.value)} placeholder="https://youragency.com/logo.png" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Heading"><Input value={s.heading} maxLength={120} onChange={(e) => set("heading", e.target.value)} placeholder={DEFAULT_TEXT.heading} /></Field>
            <Field label="Button"><Input value={s.buttonText} maxLength={40} onChange={(e) => set("buttonText", e.target.value)} placeholder={DEFAULT_TEXT.buttonText} /></Field>
          </div>
          <Field label="Intro"><textarea rows={2} value={s.intro} maxLength={400} onChange={(e) => set("intro", e.target.value)} placeholder={DEFAULT_TEXT.intro} className={area} /></Field>
          <Field label="Thank-you message" hint="Shown when you review requests first, or when the report cannot be shown at once."><textarea rows={2} value={s.thanksText} maxLength={400} onChange={(e) => set("thanksText", e.target.value)} placeholder={DEFAULT_TEXT.thanksText} className={area} /></Field>
        </GlowCard>

        <GlowCard className="space-y-4 p-5">
          <h2 className="font-semibold text-slate-900">Where it may appear</h2>
          <Field label="Your websites" hint="One per line, e.g. https://youragency.com. Other websites cannot show the form. Leave empty to allow any website.">
            <textarea rows={3} value={sites} onChange={(e) => setSites(e.target.value)} placeholder={"https://youragency.com\nhttps://www.youragency.com"} className={cx(area, "font-mono")} />
          </Field>
        </GlowCard>

        <div className="flex justify-end"><Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save settings"}</Button></div>
      </div>

      <div className="space-y-5 xl:sticky xl:top-20 xl:self-start">
        <GlowCard className="p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Preview</h2>
            <a href={`/embed/audit/${publicKey}?preview=1`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">Open on its own <Icon name="external" size={13} /></a>
          </div>
          <div className="rounded-xl border border-dashed border-[var(--pgx-card-border)] bg-[#eef1f6] p-4">
            <AuditWidgetForm widgetKey={publicKey} preview look={{ ...s }} />
          </div>
          <p className="mt-2 text-xs text-slate-500">This is how visitors see it. Nothing is sent from the preview. Save to show your changes on your website.</p>
        </GlowCard>

        <GlowCard className="p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Code for your website</h2>
            <Button variant="secondary" size="sm" onClick={copy}><Icon name={copied ? "check" : "copy"} size={14} /> {copied ? "Copied" : "Copy code"}</Button>
          </div>
          <pre className="max-h-56 overflow-auto rounded-xl border border-[var(--pgx-card-border)] bg-surface-2 p-3 text-xs leading-5 text-slate-800"><code>{code}</code></pre>
          <p className="mt-2 text-xs text-slate-500">Paste it into any page, in an HTML or embed block (WordPress, Webflow, Wix, Shopify). The form sets its own height. The key in it only lets visitors send a request to this form.</p>
        </GlowCard>
      </div>
    </div>
  );
}
