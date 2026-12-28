"use client";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Preview } from "@/components/look/preview";
import { useDarkMode } from "@/components/premium";
import { toast } from "@/components/toast";
import { Badge, Button, Card, Input, cx } from "@/components/ui";
import { ACCENTS, AUTO_SIDE, BASES, DEFAULT_THEMES, FONTS, RADII, SIDEBARS, SPACINGS, STYLES, TEXT_SIZES, accentHex, colourVars, flat, isAccent, isHex, isSideColour, lch, type Look } from "@/lib/look/theme";
import { saveThemes } from "./actions";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** One setting: its name, and its choices side by side on a track. */
/** The side menu's own colours, and the variable that shows each one's present colour. */
const SIDE = [["sideBg", "Background", "--pgx-side-bg"], ["sideText", "Text and icons", "--pgx-side-muted"], ["sideOn", "Selected item", "--pgx-side-on"]] as const;

function Choice<K extends string>({ label, value, options, onPick, cols = 3 }: { label: string; value: K | ""; options: [K, ReactNode][]; onPick: (k: K) => void; cols?: 2 | 3 }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-xs font-semibold text-slate-600">{label}</p>
      <div className={cx("pgx-seg grid w-full [&>button]:min-w-0 [&>button]:px-1.5", cols === 2 ? "grid-cols-2" : "grid-cols-3")}>
        {options.map(([k, text]) => (
          <button key={k} type="button" aria-pressed={k === value} onClick={() => onPick(k)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

/** The admin's controls for the three themes, beside a page drawn in the theme being changed. Nothing changes for anyone until Save. */
export function Designer({ saved, name }: { saved: { themes: Look[]; fallback: number; choose: boolean }; name: string }) {
  const [draft, setDraft] = useState(saved), [at, setAt] = useState(saved.fallback), [busy, start] = useTransition();
  // after a save (or another admin's), start again from what is stored now
  const [from, setFrom] = useState(saved);
  if (JSON.stringify(from) !== JSON.stringify(saved)) { setFrom(saved); setDraft(saved); }
  const appDark = useDarkMode(), [mode, setMode] = useState<"light" | "dark" | null>(null);
  const look = draft.themes[at], dark = mode ? mode === "dark" : appDark;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (p: Partial<Look>) => setDraft({ ...draft, themes: draft.themes.map((t, i) => (i === at ? { ...t, ...p } : t)) });
  const own = !Object.hasOwn(ACCENTS, look.accent), badColour = !isAccent(look.accent), badName = !look.name.trim();
  const ready = draft.themes.every((t) => t.name.trim() && isAccent(t.accent) && SIDE.every(([k]) => isSideColour(t[k])));
  const customSide = SIDE.some(([k]) => look[k]);
  const shown = badColour ? { ...look, accent: "blue" } : look, btn = colourVars(shown, false);

  // leaving with unsaved changes asks first
  useEffect(() => {
    if (!changed) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [changed]);

  const save = () => start(async () => {
    const r = await saveThemes(draft).catch(() => null);
    if (r?.ok) toast.success(r.message ?? "Saved."); else toast.error(r?.error ?? "The themes could not be saved. Check your connection and try again.");
  });

  return (
    <Card title="Design the themes" description="Change the three themes people see. The preview shows each choice; nothing changes for anyone until you save."
      actions={<>
        {changed && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setDraft(saved)}>Undo changes</Button>}
        <Button type="button" size="sm" disabled={!changed || !ready || busy} onClick={save}>{busy ? "Saving…" : "Save themes"}</Button>
      </>}>
      <div role="group" aria-label="Theme to change" className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {draft.themes.map((t, i) => (
          <button key={i} type="button" aria-pressed={i === at} onClick={() => setAt(i)}
            className={cx("flex h-12 items-center gap-2.5 rounded-xl border px-3 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500", i === at ? "border-brand-600 bg-[var(--pgx-selected)] text-slate-900" : "border-[var(--pgx-card-border)] bg-surface text-slate-700 hover:border-brand-500")}>
            <span className="size-5 shrink-0 rounded-full border border-slate-900/15" style={{ background: accentHex(t.accent) }} />
            <span className="min-w-0 flex-1 truncate">{t.name || "No name"}</span>
            {i === draft.fallback && <Badge tone="green">Default</Badge>}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-slate-900">Preview</p>
            <div role="group" aria-label="Preview in" className="pgx-seg">
              {(["light", "dark"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={dark === (m === "dark")} onClick={() => setMode(m)}><Icon name={m === "dark" ? "moon" : "sun"} size={14} />{cap(m)}</button>
              ))}
            </div>
          </div>
          <Preview look={shown} dark={dark} name={name} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button type="button" aria-pressed={at === draft.fallback} disabled={at === draft.fallback} onClick={() => setDraft({ ...draft, fallback: at })}
              className={cx("flex items-center gap-3 rounded-xl border p-3 text-left", at === draft.fallback ? "border-brand-600 bg-[var(--pgx-selected)]" : "border-[var(--pgx-card-border)] bg-surface hover:border-brand-500")}>
              <span className={cx("grid size-5 shrink-0 place-items-center rounded-full", at === draft.fallback ? "bg-btn text-btn-fg" : "border border-slate-400")}>{at === draft.fallback && <Icon name="check" size={12} strokeWidth={3} />}</span>
              <span><span className="block text-sm font-medium text-slate-900">Default theme</span><span className="block text-xs text-slate-600">Everyone starts with it. Also on sign-in, and on client reports whose sender has no report colour.</span></span>
            </button>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--pgx-card-border)] bg-surface p-3">
              <input type="checkbox" checked={draft.choose} onChange={(e) => setDraft({ ...draft, choose: e.target.checked })} />
              <span><span className="block text-sm font-medium text-slate-900">People may pick a theme</span><span className="block text-xs text-slate-600">Off: everyone gets the default theme.</span></span>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Choice label="Font" value={look.font} options={(Object.entries(FONTS) as [Look["font"], { label: string; css: string }][]).map(([k, f]) => [k, <span key="f" style={{ fontFamily: f.css }}>{f.label}</span>])} onPick={(font) => set({ font })} />
            <div className="space-y-4">
              <Choice label="Text size" value={look.text} options={(Object.entries(TEXT_SIZES) as [Look["text"], { label: string }][]).map(([k, x]) => [k, x.label])} onPick={(text) => set({ text })} />
              <Choice label="Spacing" value={look.spacing} options={(Object.entries(SPACINGS) as [Look["spacing"], { label: string }][]).map(([k, x]) => [k, x.label])} onPick={(spacing) => set({ spacing })} />
            </div>
          </div>
        </div>
        <div className="space-y-5">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Theme name</span>
            <Input value={look.name} maxLength={24} aria-invalid={badName} onChange={(e) => set({ name: e.target.value })} />
            {badName && <span className="mt-1 block text-xs text-red-700">Give the theme a name.</span>}
          </label>
          <Choice label="Style" cols={2} value={look.style} options={Object.entries(STYLES) as [Look["style"], string][]} onPick={(style) => set({ style })} />
          <div role="group" aria-label="Accent colour">
            <p className="mb-1.5 flex justify-between text-xs font-semibold text-slate-600"><span>Accent</span><span className="font-medium">{own ? "Your own" : ACCENTS[look.accent as keyof typeof ACCENTS].label}</span></p>
            <div className="grid grid-cols-7 gap-1.5">
              {Object.entries(ACCENTS).map(([k, a]) => (
                <button key={k} type="button" title={a.label} aria-label={a.label} aria-pressed={k === look.accent} onClick={() => set({ accent: k })}
                  className={cx("grid h-9 place-items-center rounded-lg border border-slate-900/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500", k === look.accent && "ring-2 ring-slate-900 ring-offset-2 ring-offset-surface")} style={{ background: a.hex, color: k === "mint" || k === "orange" ? "#1a1a1a" : "#fff" }}>
                  {k === look.accent && <Icon name="check" size={15} strokeWidth={3} />}
                </button>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input type="color" aria-label="Pick your own colour" value={accentHex(look.accent)} onChange={(e) => set({ accent: e.target.value })} className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-surface p-1" />
              <Input aria-label="Your own colour as a code" aria-invalid={badColour} placeholder="#1a73e8" maxLength={7} value={own ? look.accent : accentHex(look.accent)} onChange={(e) => set({ accent: e.target.value })} className="w-28 font-mono" />
              <span className="ml-auto inline-flex h-8 items-center rounded-[var(--pgx-r-ctl)] px-3 text-xs font-semibold" style={{ background: btn["--pgx-btn"], color: btn["--pgx-btn-fg"] }}>Button</span>
            </div>
            <p className={cx("mt-1.5 text-xs", badColour ? "text-red-700" : "text-slate-500")}>{badColour ? "Type a colour like #1a73e8." : isHex(look.accent) || !own ? "Shades are made so that text stays easy to read." : ""}</p>
          </div>
          <Choice label="Grey tint" value={look.base} options={(Object.entries(BASES) as [Look["base"], (typeof BASES)[Look["base"]]][]).map(([k, b]) => [k, <><span key="d" className="size-2.5 rounded-full" style={{ background: lch(0.55, Math.max(b.hi, 0.02) * 1.6, b.h) }} />{b.label}</>])} onPick={(base) => set({ base })} />
          <Choice label="Corners" value={look.radius} options={Object.keys(RADII).map((k) => [k as Look["radius"], cap(k)])} onPick={(radius) => set({ radius })} />
          <div className="space-y-2.5">
            <Choice label="Side menu" value={look.sideBg ? "" : look.sidebar} options={Object.entries(SIDEBARS) as [Look["sidebar"], string][]} onPick={(sidebar) => set({ sidebar, ...AUTO_SIDE })} />
            <div role="group" aria-label="Side menu colours" className="space-y-2 rounded-xl border border-[var(--pgx-card-border)] p-3">
              {SIDE.map(([k, label, v]) => {
                const auto = flat(btn[v], btn["--pgx-side-bg"]), bad = !isSideColour(look[k]);
                return (
                  <div key={k}>
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 text-[0.8125rem] font-medium text-slate-700">{label}</span>
                      <input type="color" aria-label={`${label}: pick a colour`} value={isHex(look[k]) ? look[k] : auto} onChange={(e) => set({ [k]: e.target.value })} className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-surface p-1" />
                      <Input aria-label={`${label}: colour code`} aria-invalid={bad} placeholder="Auto" maxLength={7} value={look[k]} onChange={(e) => set({ [k]: e.target.value.trim() })} className="w-24 font-mono" />
                      <button type="button" disabled={!look[k]} onClick={() => set({ [k]: "" })} aria-label={`${label}: back to automatic`} title="Back to automatic"
                        className="grid size-9 shrink-0 place-items-center rounded-lg border border-[var(--pgx-card-border)] text-slate-600 hover:border-slate-400 hover:text-slate-900 disabled:opacity-35"><Icon name="refresh" size={15} /></button>
                    </div>
                    {bad && <p className="mt-1 text-xs text-red-700">Type a colour like #1a73e8.</p>}
                  </div>
                );
              })}
              <p className="text-xs text-slate-500">{customSide ? "Text that would be hard to read is adjusted. In dark mode a light colour becomes its dark shade." : "Auto takes the colours from Light, Dark or Accent."}</p>
            </div>
          </div>
          <Button type="button" variant="secondary" className="w-full" onClick={() => set(DEFAULT_THEMES[at])}><Icon name="refresh" size={15} />Back to the original {DEFAULT_THEMES[at].name}</Button>
        </div>
      </div>
    </Card>
  );
}
