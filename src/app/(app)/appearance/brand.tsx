"use client";
import { useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { toast } from "@/components/toast";
import { Button, Card, Field, Input } from "@/components/ui";
import type { ActionResult } from "@/components/forms";
import { LABEL_MAX, RENAMABLE, type Labels } from "@/lib/menu";
import { removeLogo, saveBrand, uploadLogo } from "./actions";

/** The platform's name and logo, and the names in the side menu. An empty box means the usual name. */
export function Brand({ saved, logo }: { saved: { appName: string; labels: Labels }; logo: string | null }) {
  const [draft, setDraft] = useState(saved), [busy, start] = useTransition();
  // after a save (or another admin's), start again from what is stored now
  const [from, setFrom] = useState(saved);
  if (JSON.stringify(from) !== JSON.stringify(saved)) { setFrom(saved); setDraft(saved); }
  const file = useRef<HTMLInputElement>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const run = (fn: () => Promise<ActionResult>) => start(async () => {
    const r = await fn().catch(() => null);
    if (r?.ok) toast.success(r.message ?? "Saved."); else toast.error(r?.error ?? "That could not be saved. Check your connection and try again.");
  });
  const name = (key: string, v: string) => { const labels = { ...draft.labels }; if (v) labels[key] = v; else delete labels[key]; setDraft({ ...draft, labels }); };
  return (
    <Card title="Name, logo and menu" description="What the platform and its menu are called. Tools work the same under a new name, and links do not change."
      actions={<>
        {changed && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setDraft(saved)}>Undo changes</Button>}
        <Button type="button" size="sm" disabled={!changed || !draft.appName.trim() || busy} onClick={() => run(() => saveBrand(draft))}>{busy ? "Saving…" : "Save names"}</Button>
      </>}>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Field label="Platform name" hint="In the side menu, on the sign-in page and in browser tabs."><Input value={draft.appName} maxLength={60} onChange={(e) => setDraft({ ...draft, appName: e.target.value })} /></Field>
        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">Logo</p>
          <div className="flex items-center gap-3">
            <LogoMark logo={logo} className="size-9" />
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (f.size > 800_000) return toast.error("The picture is over 800 KB. Pick a smaller one.");
              const d = new FormData(); d.set("logo", f); run(() => uploadLogo(d));
            }} />
            <Button type="button" variant="secondary" disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={15} />Upload a logo</Button>
            {logo && <Button type="button" variant="danger" disabled={busy} onClick={() => run(removeLogo)}>Remove</Button>}
          </div>
          <p className="mt-1 text-xs text-slate-500">PNG, JPG or WebP, square looks best, up to 800 KB.</p>
        </div>
      </div>
      <div className="mt-6 space-y-3">
        {RENAMABLE.map((g) => {
          const n = g.items.filter((x) => draft.labels[x.key]).length;
          return (
            <details key={g.title} className="group rounded-xl border border-[var(--pgx-card-border)]">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-slate-900 [&::-webkit-details-marker]:hidden">
                <span className="flex-1">{g.title}</span>
                <span className="text-xs font-normal text-slate-600">{n ? `${n} renamed` : `${g.items.length} names`}</span>
                <Icon name="chevronRight" size={15} className="transition-transform group-open:rotate-90" />
              </summary>
              <div className="grid grid-cols-1 gap-x-5 gap-y-3 border-t border-line p-4 sm:grid-cols-2 xl:grid-cols-3">
                {g.items.map((x) => (
                  <label key={x.key} className="block">
                    <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">{x.icon && <Icon name={x.icon} size={14} />}{x.label}</span>
                    <Input value={draft.labels[x.key] ?? ""} placeholder={x.label} maxLength={LABEL_MAX} onChange={(e) => name(x.key, e.target.value)} />
                  </label>
                ))}
              </div>
            </details>
          );
        })}
        {Object.keys(draft.labels).length > 0 && <Button type="button" variant="secondary" size="sm" onClick={() => setDraft({ ...draft, labels: {} })}><Icon name="refresh" size={14} />Use all the usual names</Button>}
      </div>
    </Card>
  );
}
