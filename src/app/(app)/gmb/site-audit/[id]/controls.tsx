"use client";
// The report's small interactive pieces: ignore a finding with a reason, copy the client link, edit the settings.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ignoreFinding, saveSettings } from "../actions";
import type { SiteSettings } from "@/lib/site-audit/types";

export function IgnoreButton({ run, code, hash, url, sitewide }: { run: string; code: string; hash?: string; url?: string; sitewide?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative shrink-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className={sitewide ? "mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--pgx-card-border)] px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-brand-300" : "rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"}
        title={sitewide ? undefined : "Ignore on this page"}>
        <Icon name="eyeOff" size={14} />{sitewide && "Ignore this check on the whole site"}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-80 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 text-left shadow-xl">
          <p className="text-sm font-semibold text-slate-900">Ignore this finding?</p>
          <p className="mt-1 text-xs text-slate-500">{sitewide ? "On every page of this site." : "On this page only."} It stays hidden on future crawls until someone stops ignoring it. The check still runs.</p>
          <ActionForm action={ignoreFinding} onSuccess={() => setOpen(false)} className="mt-3 space-y-2">
            <input type="hidden" name="run" value={run} /><input type="hidden" name="code" value={code} />
            {hash && <input type="hidden" name="hash" value={hash} />}{url && <input type="hidden" name="url" value={url} />}
            <Textarea name="note" rows={2} maxLength={300} placeholder="Why? One line is enough." aria-label="Reason" className="text-sm" />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>Keep showing it</Button>
              <SubmitButton size="sm" pendingText="Ignoring…">Ignore</SubmitButton>
            </div>
          </ActionForm>
        </div>
      )}
    </span>
  );
}

export function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Input readOnly value={url} aria-label="Client report link" className="min-w-0 flex-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
      <Button type="button" size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(url).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}>{done ? "Copied" : "Copy"}</Button>
      <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-700 hover:underline">Open</a>
    </span>
  );
}

export function SettingsForm({ id, settings, domain }: { id: string; settings: SiteSettings; domain: string }) {
  const router = useRouter();
  const [s, setS] = useState({ businessName: settings.businessName, city: settings.city, region: settings.region, maxPages: String(settings.maxPages) });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, go] = useTransition();
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      go(async () => {
        const r = await saveSettings(id, { businessName: s.businessName, city: s.city, region: s.region, maxPages: Number(s.maxPages) || 500 });
        setMsg(r.ok ? { ok: true, text: "Saved. Applies from the next crawl." } : { ok: false, text: r.error });
        if (r.ok) router.refresh();
      });
    }}>
      <Field label="Business name" hint="Names the client report."><Input value={s.businessName} maxLength={120} onChange={(e) => setS({ ...s, businessName: e.target.value })} placeholder="Acme Plumbing" /></Field>
      <Field label="Page limit" hint="Most business sites are 20 to 200 pages. Link checks are complete only when the whole site fits."><Input type="number" min={20} max={2000} value={s.maxPages} onChange={(e) => setS({ ...s, maxPages: e.target.value })} /></Field>
      <Field label="City" hint="Main service area."><Input value={s.city} maxLength={80} onChange={(e) => setS({ ...s, city: e.target.value })} placeholder="Jaipur" /></Field>
      <Field label="State" hint="Optional."><Input value={s.region} maxLength={80} onChange={(e) => setS({ ...s, region: e.target.value })} placeholder="Rajasthan" /></Field>
      <p className="text-sm text-slate-500 sm:col-span-2">We crawl {domain} as PitchGixBot, following robots.txt the way Googlebot would, a few requests a second at most.</p>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button disabled={busy}>{busy ? "Saving…" : "Save settings"}</Button>
        {msg && <p role="status" className={msg.ok ? "text-sm text-emerald-700" : "text-sm text-red-700"}>{msg.text}</p>}
      </div>
    </form>
  );
}
